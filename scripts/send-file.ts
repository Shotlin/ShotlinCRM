// Sends a file over WhatsApp to one number: send-file.ts <phone> <file> <caption>
import { readFile } from 'node:fs/promises';
import { pool } from '../src/server/db/client';
import { requireOpen } from '../src/server/services/messages/window-policy';
import { basename } from 'node:path';
import { cloudSendMedia } from '../src/server/integrations/whatsapp/send';

(async () => {
  const [phone, path, caption] = process.argv.slice(2);
  const found = await pool.query(
    "select workspace_id,id from leads where regexp_replace(phone,'[^0-9]','','g')=$1 limit 2",
    [phone.replace(/\D/g, '')],
  );
  if (found.rows.length !== 1) throw Error('Expected a single CRM contact');
  const preflight = () => requireOpen(found.rows[0].workspace_id, found.rows[0].id);
  await preflight();
  await cloudSendMedia(
    phone,
    {
      buffer: await readFile(path),
      mimeType: 'application/vnd.android.package-archive',
      filename: basename(path),
      kind: 'document',
      caption,
    },
    preflight,
  );
  console.log('sent');
  process.exit(0);
})().catch((error) => {
  console.error('ERROR', error.message);
  process.exit(1);
});
