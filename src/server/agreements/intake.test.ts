// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { agreementIntake } from './intake';

const m = vi.hoisted(() => ({
  handover: vi.fn(), scan: vi.fn(), select: vi.fn(), save: vi.fn(), send: vi.fn(), issue: vi.fn(), extract: vi.fn(), lock: vi.fn(),
}));
vi.mock('../db/client', () => ({ db: {
  update: () => ({set: () => ({where: m.handover})}),
  select: () => ({ from: () => ({ where: () => ({ limit: m.select, orderBy: () => ({ limit: m.select }) }) }) }),
  insert: () => ({ values: (note: unknown) => ({ onConflictDoUpdate: () => m.save(note) }) }),
} }));
vi.mock('../costing/meter',()=>({track:vi.fn(),apiUsage:vi.fn()}));
vi.mock('../realtime', () => ({ getPublisher: () => ({ set: m.lock }) }));
vi.mock('./document-ocr', async () => ({
  ...await import('./document-ocr'), readRegistration: m.scan,
}));
vi.mock('../storage', () => ({ getPrivateMedia: async () => Buffer.from('fixture') }));
vi.mock('../services/messages/send', () => ({ sendManualMessage: m.send }));
vi.mock('../proposals/send', () => ({ latestProposal: async () => ({
  doc: { id: 'p', createdAt: new Date(0) }, spec: { modules: ['grocery'], vendor: 'single', custom: [] },
}) }));
vi.mock('./send', async () => ({ ...await import('./blocks'), makeAgreement: m.issue }));
vi.mock('@anthropic-ai/sdk', () => ({ default: class { messages = { create: m.extract }; } }));

const lead = { id: 'client', phone: '+910000000001', tags: [] } as unknown as Parameters<typeof agreementIntake>[1];
const row = (id: string, body: string, direction = 'inbound', key: string | null = null, kind = 'text') =>
  ({ id, body, direction, state: 'delivered', sentAt: new Date(), kind, key });
const fields = { business: 'Example Mart', signatory: 'Test Person', address: 'Main Road, Kadi, Gujarat 382715',
  plan: 'monthly', gstin: '', conflict: false, businessDocument: true };
beforeEach(() => {
  vi.resetAllMocks();
  m.scan.mockResolvedValue({pages:[[{text:'Business registration',score:1}]],ms:50});
  m.lock.mockResolvedValue('OK');
  m.issue.mockResolvedValue({ message: 'Signing link' });
  m.extract.mockResolvedValue({ content: [{ type: 'text', text: JSON.stringify(fields) }] });
});

it('extracts private PDF fields, waits for the correct customer preview, then issues once', async () => {
  const input = row('doc', '[document]', 'inbound', null, 'document');
  const ask = row('first', 'Agreement certificate', 'outbound', 'agent:agreement:ask:test');
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce([{ sizeBytes: 100, mimeType: 'application/pdf' }]).mockResolvedValueOnce([{ id: input.id }]);
  await agreementIntake('w', lead, [input, ask], null);
  expect(m.issue).not.toHaveBeenCalled();
  const sent = m.send.mock.calls[0][0];
  expect(sent.body).toContain('382715');
  const preview = row('out', sent.body, 'outbound', sent.clientIdempotencyKey);
  expect(await agreementIntake('w', lead, [row('x', 'not confirmed'), preview], null)).toBe(false);
  const note = m.save.mock.calls[0][0];
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce([note]).mockResolvedValueOnce([{ id: 'yes' }]);
  await agreementIntake('w', lead, [row('yes', 'CONFIRM'), preview], null);
  expect(m.issue).toHaveBeenCalledExactlyOnceWith('w', lead, expect.objectContaining({ ...fields, vendor: 'single' }));
  expect(m.send.mock.calls.at(-1)?.[0].body).toBe('Signing link');
});

it('ignores unrelated attachments and refuses stale confirmations', async () => {
  expect(await agreementIntake('w', lead, [row('file', '[image]', 'inbound', null, 'image')], null)).toBe(false);
  expect(m.extract).not.toHaveBeenCalled();
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce([{ body: JSON.stringify({ fields, proposal: 'old', phone: lead.phone, prompt: 'agent:agreement:preview:doc' }) }]);
  await agreementIntake('w', lead, [row('yes', 'CONFIRM'), row('prev', 'Preview', 'outbound', 'agent:agreement:preview:doc')], null);
  expect(m.issue).not.toHaveBeenCalled();
});

it('requests only the GSTIN when the language model gives a number unsupported by the scan', async () => {
  const input = row('doc', '[document]', 'inbound', null, 'document');
  const ask = row('first', 'Agreement certificate', 'outbound', 'agent:agreement:ask:test');
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce([{ sizeBytes: 100, mimeType: 'application/pdf' }]).mockResolvedValueOnce([{ id: input.id }]);
  m.extract.mockResolvedValueOnce({ content: [{ type:'text', text: JSON.stringify({ ...fields, gstin: '27ABCDE1234F1Z0' }) }] });
  await agreementIntake('w', lead, [input, ask], null);
  expect(m.send).toHaveBeenCalledOnce();
  expect(m.send.mock.calls[0][0].clientIdempotencyKey).toMatch(/^agent:agreement:number:p:/);
  expect(m.issue).not.toHaveBeenCalled();
  expect(m.save).not.toHaveBeenCalled();
});

const uploaded = (checksum: string) => [{ checksum, sizeBytes: 100, mimeType:'image/webp' }];
const ask = row('ask','Agreement details','outbound','agent:agreement:ask:one');
const photo = (id: string) => row(id, '[image]', 'inbound', null, 'image');

it('keeps the first certificate across four uploads and ignores a duplicate', async () => {
  m.select.mockResolvedValueOnce([]);
  for (const hash of ['third','copy','copy','first']) m.select.mockResolvedValueOnce(uploaded(hash));
  m.select.mockResolvedValueOnce([{id:'4'}]);
  await agreementIntake('w',lead,[photo('4'),photo('3'),photo('2'),photo('1'),ask],null);
  expect(m.scan.mock.calls.map(c => c[2])).toEqual(['4','3','1']);
  expect(m.send).toHaveBeenCalledOnce();
  expect(m.send.mock.calls[0][0].body).toContain('CONFIRM');
  expect(m.issue).not.toHaveBeenCalled();
});

it('does not repeat an unclear image reply after failed scans with intervening messages',async()=>{
  const prior = row('old','Review','outbound','agent:agreement:review:one');
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce(uploaded('photo')).mockResolvedValueOnce([{id:'new'}]);
  m.scan.mockRejectedValueOnce(new Error('timeout'));
  await agreementIntake('w',lead,[photo('new'),row('mid','Okay','outbound'),prior,ask],null);
  expect(m.handover).toHaveBeenCalledOnce();
  expect(m.send).not.toHaveBeenCalled();
  expect(m.issue).not.toHaveBeenCalled();
});

it('does not repeat a number request or request a clearer photo',async()=>{
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce(uploaded('photo')).mockResolvedValueOnce([{id:'new'}]);
  m.scan.mockResolvedValueOnce({pages:[[{text:'GSTIN',score:0.4}]],ms:45});
  await agreementIntake('w',lead,[photo('new'),row('old','GSTIN','outbound','agent:agreement:number:one'),ask],null);
  expect(m.handover).toHaveBeenCalledOnce();
  expect(m.send).not.toHaveBeenCalled();
  expect(m.issue).not.toHaveBeenCalled();
});

it('keeps a bare name in the context of the signer question',async()=>{
  const prior = row('prev','name of the person who signs','outbound','agent:agreement:missing:first');
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce(uploaded('old')).mockResolvedValueOnce([{id:'reply'}]);
  await agreementIntake('w',lead,[row('reply','Test Person'),prior,photo('doc'),ask],null);
  expect(m.extract.mock.calls[0][0].messages[0].content[0].text).toContain('Answer to signer question: Test Person');
  expect(m.send.mock.calls[0][0].body).toContain('Signer — Test Person');
});

it('recovers the GST document beyond the last 14 chat messages', async () => {
  const turns = [row('new','Monthly'),...Array.from({length:13},(_,i)=>row('t'+i,'Details'))];
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce([...turns,photo('certificate'),ask])
    .mockResolvedValueOnce(uploaded('cert')).mockResolvedValueOnce([{id:'new'}]);
  await agreementIntake('w', lead, turns, 'prepare the agreement');
  expect(m.scan.mock.calls[0][2]).toBe('certificate');
  expect(m.send.mock.calls[0][0].body).toContain('CONFIRM');
});

it('holds stale output if another document arrives during recognition',async()=>{
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce(uploaded('one')).mockResolvedValueOnce([{id:'newer'}]);
  await agreementIntake('w',lead,[photo('initial'),ask],null);
  expect(m.send).not.toHaveBeenCalled();
  expect(m.save).not.toHaveBeenCalled();
});

it('does not suggest sending files again when only the plan is missing',async()=>{
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce([{id:'one'}]);
  m.extract.mockResolvedValueOnce({content:[{type:'text',text:JSON.stringify({...fields,plan:'unknown'})}]});
  await agreementIntake('w',lead,[row('one','Registered address'),ask],null);
  expect(m.send.mock.calls[0][0].body).toContain('monthly or one-time plan');
  expect(m.send.mock.calls[0][0].body).not.toMatch(/photo|PDF|certificate/i);
});

it('uses only sanitized OCR lines for B2C and keeps personal numbers out of previews', async () => {
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce(uploaded('personal')).mockResolvedValueOnce([{id:'id'}]);
  m.scan.mockResolvedValueOnce({pages:[[]],personal:['Test Person',fields.address]});
  m.extract.mockResolvedValueOnce({content:[{type:'text',text:JSON.stringify({...fields,business:'Test Person', businessDocument:false})}]});
  await agreementIntake('w',lead,[photo('id'),row('msg','no GST, 1234 5678 9012'),ask],null);
  const blocks = m.extract.mock.calls[0][0].messages[0].content;
  expect(blocks).toHaveLength(1);
  expect(blocks[0].text).not.toContain('1234');
  expect(m.send.mock.calls[0][0].body).toContain('Individual (B2C)');
  expect(JSON.parse(m.save.mock.calls[0][0].body).fields).toMatchObject({party:'individual',gstin:''});
  expect(m.issue).not.toHaveBeenCalled();
});

it('retains the registered business when both GST and a signer ID arrive',async()=>{
  m.select.mockResolvedValueOnce([]).mockResolvedValueOnce(uploaded('id')).mockResolvedValueOnce(uploaded('gst')).mockResolvedValueOnce([{id:'id'}]);
  m.scan.mockResolvedValueOnce({pages:[[]],personal:['Other Person']}).mockResolvedValueOnce({pages:[[{text:'GSTIN 27ABCDE1234F1Z0',score:.99}]]});
  await agreementIntake('w',lead,[photo('id'),photo('gst'),ask],null);
  const blocks = m.extract.mock.calls[0][0].messages[0].content;
  expect(blocks).toHaveLength(2);
  expect(JSON.stringify(blocks)).not.toContain('Other Person');
  expect(m.send.mock.calls[0][0].body).toContain('Business (B2B) · GSTIN — 27ABCDE1234F1Z0');
});
