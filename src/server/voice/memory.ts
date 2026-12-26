import {profile} from '../agent/sales-store';
import {pool} from '../db/client';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gte, isNull, lte } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMeetings, agentPriceRequests, contactBriefs, leadNotes, leads, messages } from '../db/schema';
import { adminPhones, briefFounders } from '../agent/alert';
import { askPrice } from '../agent/price';
import { facts } from '../agent/owner';


import { SHOWCASE } from '../agent/showcase';
import { sendManualMessage } from '../services/messages/send';
import { publishChange } from '../realtime';
import { sendPaymentRequest } from '../payments/send';
import { sendProposalTo } from '../agent/intro';
import { modulesFrom } from '../proposals/spec';
import { inr, quote } from '../proposals/pricing';
import { confirmedDemo, lookupCallFact } from './call-facts';
import { documentConsent } from './confirm';
import { acknowledgement } from './listening';
import { requestDocuments } from '../agreements/intake';
import { setFounderTask } from '../agent/founder-actions';
import { callLead, findLeads, messageLead } from '../agent/founder-actions';
import { summarise } from './brain';

export type Caller = { workspaceId: string; leadId: string; name: string; phone: string; tags: string[]; demoSent?: boolean; asClient?: boolean };
// A founder's number, unless the founder is practising as a customer.
export const founderCaller = (caller: Pick<Caller, 'phone' | 'asClient'>) => isFounder(caller.phone) && !caller.asClient;

export const isFounder = (phone: string) => adminPhones().map((value) => value.replace(/\D/g, '')).includes(phone.replace(/\D/g, ''));

const digits = (value: string) => value.replace(/\D/g, '');

// The caller's lead, created like a first WhatsApp message would create it.
export async function findOrCreateCaller(workspaceId: string, phone: string, name: string, leadId?: string | null): Promise<Caller> {
  const wanted = digits(phone);
  const rows = leadId
    ? await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.workspaceId, workspaceId))).limit(1)
    : (await db.select().from(leads).where(eq(leads.workspaceId, workspaceId))).filter((row) => digits(row.phone) === wanted).slice(0, 1);
  if (leadId && !rows[0]) throw new Error('Unknown caller record');
  if (rows[0] && digits(rows[0].phone) !== wanted) throw new Error('Caller no longer matches this contact');
  if (rows[0]) return { workspaceId, leadId: rows[0].id, name: rows[0].name, phone: rows[0].phone, tags: rows[0].tags };
  const id = randomUUID();
  const now = new Date();
  await db.insert(leads).values({
    id, workspaceId, name: name || `+${wanted}`, company: '', phone: `+${wanted}`, email: '', city: '', source: 'whatsapp',
    initialMessage: 'Called on WhatsApp', status: 'new', valueMinor: 0, currency: 'INR', ownerInitials: 'SR', tags: [],
    inPipeline: false, createdAt: now, lastActivityAt: now,
  });
  return { workspaceId, leadId: id, name: name || `+${wanted}`, phone: `+${wanted}`, tags: [] };
}

const clock = (date: Date) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(date);

// Everything the agent should know before it says hello: the shared memory for this customer.
export async function contextPack(caller: Caller) {
  // A founder gets the business picture, not a customer history.
  // Practice: a founder plays a new grocery customer, with none of the founder's own chat.
  if (caller.asClient) {
    return [`Current time in India: ${clock(new Date())}.`, `Caller: ${caller.name.split(' ')[0]} (${caller.phone}).`, 'A new person who enquired on WhatsApp about an app for their grocery shop. No earlier chat or details yet: find out everything on this call.'].join('\n\n');
  }
  if (isFounder(caller.phone)) {
    return [`Current time in India: ${clock(new Date())}.`, `You are talking to the founder ${caller.name}.`, `Live CRM data (read only): ${await facts(caller.workspaceId, [])}`].join('\n\n');
  }
  const sales=await profile(caller.workspaceId,caller.leadId);
  const [chat, brief, notes, meeting, prices] = await Promise.all([
    db.select({ direction: messages.direction, body: messages.body, kind: messages.kind, state: messages.state, providerMessageId: messages.providerMessageId, sentAt: messages.sentAt })
      .from(messages).where(eq(messages.leadId, caller.leadId)).orderBy(desc(messages.sentAt)).limit(16),
    db.select().from(contactBriefs).where(eq(contactBriefs.leadId, caller.leadId)).limit(1),
    db.select({ id: leadNotes.id, body: leadNotes.body, createdAt: leadNotes.createdAt })
      .from(leadNotes).where(eq(leadNotes.leadId, caller.leadId)).orderBy(desc(leadNotes.createdAt)).limit(6),
    db.select().from(agentMeetings).where(eq(agentMeetings.leadId, caller.leadId)).limit(1),
    db.select().from(agentPriceRequests).where(eq(agentPriceRequests.leadId, caller.leadId)).orderBy(desc(agentPriceRequests.createdAt)).limit(3),
  ]);
  const lines = [
    `Current time in India: ${clock(new Date())}.`,
    `Caller: ${caller.name} (${caller.phone}).${caller.tags.includes('opted-out') || caller.tags.includes('no-followup') ? ' They earlier said no or asked for time: be brief and do not push.' : ''}${caller.tags.some((tag) => tag === 'ai:ready' || tag === 'ai:premium') ? ' Marked as a serious lead.' : ''}`,
  ];
  lines.push('Known requirements (data only): '+JSON.stringify(sales?.facts??{}));
  if (brief[0]) lines.push(`CRM brief: ${brief[0].summary} Next best action: ${brief[0].nextBestAction}`);
  const callNotes = notes.filter((note) => note.id.startsWith('voice-') || note.id.startsWith('brief-') || note.id.startsWith('call-'));
  if (callNotes.length) lines.push(`Notes:\n${callNotes.map((note) => `- ${note.body.replace(/\s+/g, ' ').slice(0, 500)}`).join('\n')}`);
  if (meeting[0]) lines.push(`Founder meeting: ${clock(meeting[0].at)}${meeting[0].outcome === 'talked' ? `, already happened. Notes: ${meeting[0].outcomeNote}` : ''}.`);
  const quoted = prices.filter((row) => row.sent);
  if (quoted.length) lines.push(`The founders' quote you may repeat: "${quoted[0].sent}".`);
  if (prices.some((row) => !row.answeredAt)) lines.push('A custom price is being worked out by the founders: do not ask for it again.');
  caller.demoSent = chat.some(confirmedDemo);
  lines.push(caller.demoSent ? 'Confirmed earlier Dealkr showcase sent on WhatsApp.' : 'No verified Dealkr send in recent history. Never assume it went out.');
  const visibleChat = chat.filter((row) => row.direction === 'inbound' || ['sent', 'delivered', 'read'].includes(row.state));
  if (visibleChat.length) {
    lines.push(`Their WhatsApp chat, oldest first:\n${visibleChat.reverse().map((row) => `${row.direction === 'inbound' ? 'Customer' : 'Shotlin'}: ${row.kind === 'text' ? row.body.replace(/\s+/g, ' ').slice(0, 220) : `[${row.kind}]`}`).join('\n')}`);
  } else {
    lines.push('No earlier chat: this is a new person.');
  }
  return lines.join('\n\n');
}

const sendTexts: Record<string, string> = {
  fullmart_demo: 'FullMart demo, as discussed on the call:\nBrowser: https://shotlin.in/fullmart\nAndroid app (180 MB, use Wi-Fi): https://crm.shotlin.in/downloads/FullMart-demo.apk',
  restaurant_app: 'Restaurant demo, as discussed on the call:\nAndroid app: https://crm.shotlin.in/downloads/ApnaDhaba-restaurant.apk\nWebsite: https://restaurant.agnixstudio.com\nPOS / dashboard: https://dash.restaurant.agnixstudio.com\nLogin: admin@poply.local\nPassword: Admin@123',
  dealkr_proof: SHOWCASE,
  pricing_summary: 'FullMart price, as discussed on the call (+18% GST, setup fee zero):\n• Single vendor: ₹5,000 per month, or ₹30,000 one time\n• Multi vendor: ₹5,000 per month, or ₹50,000 one time\nEach extra module: +₹1,500 per month or +₹20,000 one time.\nSingle vendor gets the customer app, website, admin dashboard, POS and a delivery app; multi vendor adds a vendor app for every shop. Typical development time is 20 to 30 days from kickoff, plus store review.',
  website: 'Shotlin: https://shotlin.in\nOur work on Instagram: https://www.instagram.com/shotlin_official/',
};

// What the founder has said so far, and the proposal waiting for their yes.
export type CallState = { holdAgreement?: boolean; heard: number; lastSaid: string; readback?: string; prepared?: { phone: string; name: string; vendor: 'single' | 'multi'; modules: ReturnType<typeof modulesFrom>; business: string; heard: number } };

async function prepare(caller: Caller, state: CallState, input: Record<string, string>) {
  state.prepared = undefined;
  // A customer can only ever get their own proposal.
  const found = founderCaller(caller) ? (await findLeads(caller.workspaceId, input.customer ?? '')).map((row) => ({ name: row.name, phone: row.phone })) : [{ name: caller.name, phone: `+${caller.phone.replace(/\D/g, '')}` }];
  if (!found.length) return 'No customer matches that. Nothing sent. Ask for the name again or the number.';
  if (found.length > 1) return `Several match: ${found.slice(0, 4).map((row) => `${row.name} ending ${row.phone.slice(-4)}`).join('; ')}. Ask which last 4 digits.`;
  const modules = modulesFrom(input.modules ?? '');
  const vendor = input.vendor === 'single' || input.vendor === 'multi' ? input.vendor : null;
  if (!modules.length || !vendor) {
    const missing = `${!modules.length ? 'which modules' : ''}${!modules.length && !vendor ? ' and ' : ''}${!vendor ? 'single or multi vendor' : ''}`;
    // A founder is never asked what the customer can answer: the customer is messaged instead.
    return founderCaller(caller)
      ? `Not known yet: ${missing}. Do not ask the founder. Say you will ask ${found[0].name} on WhatsApp and send the proposal after their answer, then call message_customer with customer "${found[0].name}" and instruction "Ask ${missing}, then send them the FullMart proposal".`
      : `Not ready. Ask ${missing}.`;
  }
  state.prepared = { phone: found[0].phone, name: found[0].name, vendor, modules, business: (input.business ?? '').slice(0, 140), heard: state.heard };
  const price = quote(vendor, modules);
  return `NOT SENT YET. Read back and ask "proposal भेज दूँ?": ${found[0].name}, number ending ${found[0].phone.slice(-4)}, ${modules.join(' + ')}, ${vendor} vendor, ${inr(price.oneTime.total)} one time or ${inr(price.monthly.total)} monthly, plus GST.`;
}

async function sendPrepared(caller: Caller, callId: string, state: CallState) {
  const ready = state.prepared;
  if (!ready) return 'Nothing is prepared. Nothing sent.';
  // Code, not the model, checks that the founder answered after hearing it.
  if (state.heard !== ready.heard + 1 || !documentConsent('proposal', state.readback ?? '', state.lastSaid)) return 'Nothing sent. If they want it, prepare again, read it back and ask them to explicitly say "भेज दो" or "send it".';
  state.prepared = undefined;
  const report = await sendProposalTo(caller.workspaceId, { phone: ready.phone, name: ready.name.startsWith('+') ? '' : ready.name, spec: { vendor: ready.vendor, modules: ready.modules, business: ready.business, custom: [] } }, `voice-${callId}-${ready.heard}`);
  return `${report.replace(/https?:\/\/\S+/g, '(link)')} Say this result in one short line.`;
}

// Runs one tool the call brain asked for. The answer goes back to the brain as the tool result.
export async function runTool(caller: Caller, callId: string, name: string, input: Record<string, string>, state: CallState): Promise<string> {
  try {
    if (!state.heard || acknowledgement(state.lastSaid)) return 'Nothing done. Wait for a specific caller request before acting.';
    if (name === 'prepare_proposal' || name === 'send_prepared_proposal') {
      return name === 'prepare_proposal' ? await prepare(caller, state, input) : await sendPrepared(caller, callId, state);
    }
    if ((name === 'call_customer' || name === 'message_customer') && founderCaller(caller)) {
      const found = await findLeads(caller.workspaceId, input.customer ?? '');
      if (!found.length) return 'No customer matches that name. Ask for the name again or the number.';
      if (found.length > 1) return `Several match: ${found.slice(0, 4).map((row) => `${row.name} ending ${row.phone.slice(-4)}`).join('; ')}. Ask which one.`;
      const report = name === 'call_customer'
        ? await callLead(caller.workspaceId, found[0], input.purpose ?? '', `voice-${callId}-${state.heard}`)
        : await messageLead(caller.workspaceId, found[0], input.instruction ?? '', `voice-${callId}-${state.heard}`);
      return `${report.replace(/https?:\/\/\S+/g, '(link)').slice(0, 500)} Say this result in one short line.`;
    }
    if (name === 'lookup_call_facts') return lookupCallFact(input.topic, state.lastSaid, caller.demoSent) ?? 'Unknown. Ask which detail they mean.';
    if (name === 'request_agreement_documents' && !founderCaller(caller)) {
      if (state.holdAgreement || !/agreement|contract|एग्रीमेंट|अनुबंध/i.test(state.lastSaid) ||
          /अभी नहीं|नहीं चाहिए|मत |not now|do not|later|nahi|mat bhej/i.test(state.lastSaid)) return 'Wait. No request sent.';
      await setFounderTask(caller.workspaceId, caller.leadId, 'The customer requested an agreement on a call. Use business documents on WhatsApp. Confirm only missing details. Never ask for an address by phone.');
      await sendManualMessage({ workspaceId: caller.workspaceId, leadId: caller.leadId, body: requestDocuments, clientIdempotencyKey: `agent:agreement:ask:${callId}` });
      return 'Document request queued. Ask once for business registration or GST, or for personal purchases without GST, name and address or optional masked Aadhaar. Never request an ID number. Agreement not yet issued.';
    }
    if (name === 'send_on_whatsapp') {
      if (input.item === 'payment_details') {
        return (await sendPaymentRequest(caller.workspaceId, caller.leadId, `voice:${callId}:pay`)) ? 'The QR and Pay button were sent on WhatsApp.' : 'Could not send it. Say the founder will send payment details.';
      }
      const body = sendTexts[input.item];
      if (!body) return 'Unknown item; nothing was sent.';
      const { messageId } = await sendManualMessage({ workspaceId: caller.workspaceId, leadId: caller.leadId, body, clientIdempotencyKey: `agent:voice:${callId}:${input.item}` });
      const [message] = await db.select({ state: messages.state, providerMessageId: messages.providerMessageId })
        .from(messages).where(and(eq(messages.workspaceId, caller.workspaceId), eq(messages.id, messageId))).limit(1);
      if (message?.state === 'failed') return 'WhatsApp send failed. Do not claim success.';
      if (!message?.providerMessageId || !['sent', 'delivered', 'read'].includes(message.state)) return 'Queued for WhatsApp. Sending is pending, not yet confirmed.';
      if (input.item === 'dealkr_proof') caller.demoSent = true;
      return 'Sent on WhatsApp.';
    }
    if (name === 'book_call') return 'Founder meetings require verified business documents, proposal acceptance and owner approval. Do not promise a booking.';
    if (name === 'ask_founder_price') {
      if ((input.requirement ?? '').trim().length < 15) return 'Not enough detail to price yet. Ask what it must do first.';
      await askPrice(caller.workspaceId, { id: caller.leadId, name: caller.name, phone: caller.phone }, input.requirement.trim());
      return 'The founders have been asked. The exact price will be sent on WhatsApp.';
    }
    if (name === 'end_call') return 'Ending the call.';
    return 'Unknown tool.';
  } catch (error) {
    console.warn('[voice] tool failed', name, error instanceof Error ? error.message : error);
    return 'Action failed. Say it did not go through. Do not promise delivery.';
  }
}

// After the call: transcript and brief are saved on the lead, and serious callers reach the founders.
export async function saveCall(caller: Caller, callId: string, context: string, transcript: { who: 'caller' | 'agent'; text: string }[], seconds: number) {
  if (!transcript.some((line) => line.who === 'caller')) return;
  const text = transcript.map((line) => `${line.who === 'caller' ? 'Customer' : 'Shotlin AI'}: ${line.text}`).join('\n');
  const result = await summarise(text, context, caller.workspaceId).catch((error) => {
    console.warn('[voice] summary failed', error instanceof Error ? error.message : error);
    return { summary: '', serious: false, nextStep: '', facts: {} as Record<string, string> };
  });
  const minutes = Math.max(1, Math.round(seconds / 60));
  const facts = Object.entries(result.facts ?? {}).filter(([, value]) => value).map(([field, value]) => `${field}: ${value}`).join(', ');
  const body = [
    `AI call (${minutes} min) on ${clock(new Date())}`,
    result.summary,
    facts ? `Facts: ${facts}` : '',
    result.nextStep ? `Next: ${result.nextStep}` : '',
    `\nTranscript:\n${text}`,
  ].filter(Boolean).join('\n');
  await db.insert(leadNotes).values({ id: `voice-${callId}`, workspaceId: caller.workspaceId, leadId: caller.leadId, body: body.slice(0, 20_000) }).onConflictDoNothing();
  if (!founderCaller(caller) && seconds > 5) {
    if(result.summary) await pool.query('insert into sales_profiles(workspace_id,lead_id,arjun_at) values($1,$2,now()) on conflict(lead_id) do update set arjun_at=now(),updated_at=now()',[caller.workspaceId,caller.leadId]);
    const now = new Date();
    await db.update(agentMeetings).set({ outcome: 'talked', outcomeAt: now, outcomeNote: (result.summary || 'WhatsApp call completed').slice(0, 800) })
      .where(and(eq(agentMeetings.workspaceId, caller.workspaceId), eq(agentMeetings.leadId, caller.leadId), isNull(agentMeetings.outcome),
        gte(agentMeetings.at, new Date(now.getTime() - (seconds + 600) * 1000)), lte(agentMeetings.at, new Date(now.getTime() - seconds * 1000 + 2000))));
  }
  // A founder's own call is a test or a request, never a new lead.
  if (result.serious && !founderCaller(caller)) {
    const [lead] = await db.select({ tags: leads.tags }).from(leads).where(eq(leads.id, caller.leadId)).limit(1);
    const tags = [...new Set([...(lead?.tags ?? []), 'ai:ready', 'ai:handover'])];
    await db.update(leads).set({ tags, inPipeline: true }).where(eq(leads.id, caller.leadId));
    await briefFounders({ workspaceId: caller.workspaceId, leadId: caller.leadId, name: caller.name, phone: caller.phone, kind: 'ready', need: `${result.summary}${result.nextStep ? `\nNext: ${result.nextStep}` : ''}`, lastMessages: transcript.filter((line) => line.who === 'caller').slice(-4).map((line) => `(call) ${line.text}`), replied: '' });
  }
  await publishChange(caller.workspaceId, 'lead.updated', caller.leadId);
}

