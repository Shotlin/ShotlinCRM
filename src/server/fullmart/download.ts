import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { and, eq } from 'drizzle-orm';
import { db } from '@/server/db/client';
import { activityEvents } from '@/server/db/schema';

const run = promisify(execFile);
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const archiveScript = `
import pathlib, shutil, sys, zipfile
source, directory = sys.argv[1:]
folder = pathlib.Path(directory)
archive = folder / 'handoff.zip'
shutil.copyfile(source, archive)
with zipfile.ZipFile(archive, 'a', zipfile.ZIP_DEFLATED) as out:
    for file in folder.iterdir():
        if file != archive:
            out.write(file, 'handoff/' + file.name)
`;

export async function fullmartDownload(workspaceId: string, clientId: string, estimate: string, file: string) {
  if (file !== 'pdf' && file !== 'zip') return new Response(null, { status: 404, headers });
  const eventId = 'fullmart-' + createHash('sha256').update(JSON.stringify([workspaceId, estimate])).digest('hex');
  const [entry] = await db.select({ metadata: activityEvents.metadata }).from(activityEvents).where(and(
    eq(activityEvents.id, eventId), eq(activityEvents.workspaceId, workspaceId),
    eq(activityEvents.entityId, clientId), eq(activityEvents.entityType, 'client'),
    eq(activityEvents.action, 'fullmart.estimate'),
  )).limit(1);
  if (!entry) return new Response(null, { status: 404, headers });

  const { pdfDocument, requirements, name, phone, company, address, plan, total, createdAt, demo, apk } = entry.metadata;
  const pdf = typeof pdfDocument === 'string' ? Buffer.from(pdfDocument, 'base64') : null;
  const attachment = (body: Buffer, type: string, filename: string) => new Response(new Uint8Array(body), { headers: {
    ...headers, 'Content-Type': type, 'Content-Disposition': `attachment; filename="${filename}"`,
  } });
  if (file === 'pdf') return pdf
    ? attachment(pdf, 'application/pdf', estimate + '.pdf')
    : new Response(null, { status: 404, headers });

  const source = process.env.FULLMART_SOURCE_BUNDLE;
  if (!source || !requirements || typeof requirements !== 'object' || !('config' in requirements)) {
    return new Response(null, { status: 404, headers });
  }
  const folder = await mkdtemp(join(tmpdir(), 'fullmart-handoff-'));
  try {
    const { config, ...scope } = requirements;
    const metadata = { estimate, submittedAt: createdAt, contact: { name, phone, company, address },
      pricing: { currency: 'INR', plan, total }, links: { demo, apk }, requirements: scope };
    const markdown = [
      `# FullMart handoff · ${estimate}`, '', `Business: ${company || 'FullMart'}`,
      `Submitted: ${createdAt}`, `Plan: ${plan === 'monthly' ? 'Managed monthly' : 'One-time purchase'}`,
      `Selected price: INR ${total}`, '', '## Scope',
      ...('lines' in scope && Array.isArray(scope.lines)
        ? scope.lines.map((line) => `- ${line.name} (${line.id}) · INR ${line.monthly}/month · INR ${line.purchase} once`)
        : []),
      '', '## Custom requests', ...('ideas' in scope && Array.isArray(scope.ideas) ? scope.ideas.map((idea) => `- ${idea}`) : []),
      '', '## Files', '- requirements.json contains the contact, design choices and itemized pricing.',
      '- configuration.json is the saved simulator configuration, including the brand logo and palette.',
      '- The ZIP root contains the Flutter simulator source and assets.',
    ].join('\n') + '\n';
    await Promise.all([
      writeFile(join(folder, 'README.md'), markdown),
      writeFile(join(folder, 'requirements.json'), JSON.stringify(metadata, null, 2) + '\n'),
      writeFile(join(folder, 'configuration.json'), JSON.stringify(config, null, 2) + '\n'),
      ...(pdf ? [writeFile(join(folder, 'estimate.pdf'), pdf)] : []),
    ]);
    await run('/usr/bin/python3', ['-c', archiveScript, source, folder], { timeout: 20_000 });
    return attachment(await readFile(join(folder, 'handoff.zip')), 'application/zip', estimate + '-handoff.zip');
  } catch {
    return new Response('Technical handoff is temporarily unavailable.', { status: 503, headers });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
