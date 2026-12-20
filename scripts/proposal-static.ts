// Builds the fixed proposal pages: src/server/proposals/source/pages.html -> src/server/proposals/assets/static.pdf.
// Run on a machine with Chrome after editing pages.html: npx tsx scripts/proposal-static.ts
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const source = path.join(process.cwd(), 'src/server/proposals/source/pages.html');
const out = path.join(process.cwd(), 'src/server/proposals/assets/static.pdf');
const chrome = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((file) => existsSync(file));

(async () => {
  const browser = await chromium.launch({ executablePath: chrome });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`file://${source}`, { waitUntil: 'load' });
  await page.pdf({ path: out, width: '1280px', height: '720px', printBackground: true, preferCSSPageSize: true });
  await browser.close();
  console.log('written', out);
})();
