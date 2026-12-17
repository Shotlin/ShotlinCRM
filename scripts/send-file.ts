// Sends a file over WhatsApp to one number: send-file.ts <phone> <file> <caption>
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { cloudSendMedia } from '../src/server/integrations/whatsapp/send';

(async () => {
  const [phone, path, caption] = process.argv.slice(2);
  await cloudSendMedia(phone, { buffer: await readFile(path), mimeType: 'application/vnd.android.package-archive', filename: basename(path), kind: 'document', caption });
  console.log('sent');
  process.exit(0);
})().catch((error) => {
  console.error('ERROR', error.message);
  process.exit(1);
});
