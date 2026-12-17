const { chromium } = require('playwright-core');
const fs = require('fs');
const { url } = JSON.parse(fs.readFileSync('/private/tmp/signing-demo-result', 'utf8').trim().split('\n')[0]);
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('canvas[data-page="1"]').waitFor({timeout:40000});
    await page.locator('.sign-action').click();
    await page.getByLabel('Full name', {exact:false}).first().fill('Demo Test');
    await page.locator('input[type=tel]').fill('0000000000');
    const box = await page.locator('canvas[aria-label="Signature pad"]').boundingBox();
    await page.mouse.move(box.x+20,box.y+30); await page.mouse.down(); await page.mouse.move(box.x+120,box.y+90,{steps:20}); await page.mouse.up();
    await page.locator('label').filter({hasText:'I have read'}).click();
    await page.getByText('Agree and sign').click();
    await page.getByText('Signature recorded').waitFor({timeout:30000});
    await page.screenshot({path:'/private/tmp/demo-completed.png'});
    const [download] = await Promise.all([page.waitForEvent('download'),page.getByText('Download signed PDF').click()]);
    const output = '/private/tmp/demo-signed.pdf'; await download.saveAs(output);
    console.log('signed PDF bytes',fs.statSync(output).size, 'WhatsApp button', await page.getByText('Share via WhatsApp').count());
  } finally { await browser.close(); }
})().catch(e=>{console.error(e.message.replace(/https?:\/\/\S+/g,'[private link]'));process.exitCode=1});
