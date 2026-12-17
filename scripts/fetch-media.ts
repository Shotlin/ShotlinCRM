// Copies one stored file to a local path: fetch-media.ts <object key> <target>
import { writeFile } from 'node:fs/promises';
import { getPrivateMedia } from '../src/server/storage';

(async () => {
  const [key, target] = process.argv.slice(2);
  const buffer = await getPrivateMedia(key);
  await writeFile(target, buffer);
  console.log('saved', buffer.length);
  process.exit(0);
})();
