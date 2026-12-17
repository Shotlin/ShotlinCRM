import { randomUUID } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { db, pool } from '../src/server/db/client';
import { clients } from '../src/server/db/schema';
import { createDeal, dealInputSchema, attachDealFile, saveSignFields } from '../src/server/services/deals/store';
import { createShareLink } from '../src/server/services/share/store';

async function main() {
  const workspaceId = '675988c3-1967-4531-ac99-6186410e84c4';
  const clientId = `client-demo-${randomUUID()}`;
  await db.insert(clients).values({id: clientId, workspaceId, name: 'Demo Client', company: 'Example Business (Demo)', notes: 'Test only. No real client or contract.'});
  for (const label of ['verification', 'share']) {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    page.drawText('DEMO AGREEMENT - TEST ONLY', {x: 50, y: 770, size: 22, font: bold, color: rgb(.7, .1, .1)});
    ['Shotlin Digital Product Studio and Example Business (Demo)', 'This sample document is for testing the electronic signing experience.', 'It does not represent a real project, price or agreement.', 'Draw your signature below to test the signing workflow.', 'Client signature'].forEach((line, i) => page.drawText(line, {x: 50, y: 710 - i * 40, size: 13, font}));
    page.drawRectangle({x: 50, y: 390, width: 260, height: 110, borderWidth: 1, borderColor: rgb(.5,.5,.5)});
    const id = await createDeal(workspaceId, dealInputSchema.parse({clientId, kind: 'agreement', title: 'DEMO - Test signing agreement', reference: `DEMO-${label}-${Date.now()}`, baseRupees: 1, gstRatePct: 0, brief: 'Demo only', milestones: []}));
    await attachDealFile(workspaceId, id, Buffer.from(await pdf.save()), 'DEMO-test-only.pdf');
    await saveSignFields(workspaceId, id, [{id:'demo-client',role:'client',page:1,x:50/595,y:(842-500)/842,w:260/595,h:110/842}]);
    const link = await createShareLink(workspaceId, 'agreement', id, 'Demo - test only', 7);
    console.log(JSON.stringify({label, url:`https://crm.shotlin.in/s/${link.token}?demo-preview=1`,expires:link.expiresAt}));
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => pool.end());
