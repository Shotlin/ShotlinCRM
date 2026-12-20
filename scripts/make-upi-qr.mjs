// Draws the Shotlin UPI card (shotlin.in look: pure white, ink, cobalt): a fixed QR with no amount.
import { readFile } from 'node:fs/promises';
import QRCode from 'qrcode';
import sharp from 'sharp';

const upi = process.argv[2] ?? 'shotlin@ybl';
const link = `upi://pay?pa=${upi}&pn=Shotlin&cu=INR`;
const ink = '#0e0d0c';
const blue = '#3048ff';
const qr = QRCode.create(link, { errorCorrectionLevel: 'H' });
const size = qr.modules.size;
const cell = 660 / size;
const at = (x, y) => [210 + x * cell, 330 + y * cell];
const finder = (x, y) => (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);
let dots = '';
for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
  if (!qr.modules.get(y, x) || finder(x, y)) continue;
  const [px, py] = at(x, y);
  dots += `<rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${cell.toFixed(2)}" height="${cell.toFixed(2)}" rx="${(cell * 0.3).toFixed(2)}"/>`;
}
let eyes = '';
for (const [x, y] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
  const [px, py] = at(x, y);
  eyes += `<rect x="${px + cell / 2}" y="${py + cell / 2}" width="${cell * 6}" height="${cell * 6}" rx="${cell * 1.6}" fill="none" stroke="${ink}" stroke-width="${cell}"/>`
    + `<rect x="${px + cell * 2}" y="${py + cell * 2}" width="${cell * 3}" height="${cell * 3}" rx="${cell * 0.8}" fill="${blue}"/>`;
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" font-family="Helvetica, Arial, sans-serif">
<rect width="1080" height="1350" fill="#ffffff"/>
<rect x="152" y="272" width="796" height="796" rx="44" fill="${ink}"/>
<rect x="140" y="260" width="796" height="796" rx="44" fill="#ffffff" stroke="${ink}" stroke-width="4"/>
<g fill="${ink}">${dots}</g>${eyes}
<rect x="476" y="596" width="128" height="128" rx="30" fill="#ffffff"/>
<rect x="290" y="1108" width="500" height="92" rx="46" fill="${blue}" stroke="${ink}" stroke-width="3"/>
<text x="540" y="1168" text-anchor="middle" font-size="40" font-weight="700" fill="#ffffff">${upi}</text>
<text x="540" y="1258" text-anchor="middle" font-size="32" fill="${ink}">Scan with PhonePe, Google Pay, Paytm or BHIM</text>
<text x="540" y="1305" text-anchor="middle" font-size="28" fill="#6b6966">Pay ke baad screenshot yahin bhejiye</text>
</svg>`;
const word = await sharp(await readFile('public/signing/shotlin.png')).resize({ width: 520 }).png().toBuffer();
const wordHeight = (await sharp(word).metadata()).height;
const bolt = await sharp(await readFile('public/signing/bolt.png')).resize(100, 100, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } }).png().toBuffer();
await sharp(Buffer.from(svg))
  .composite([{ input: bolt, left: 490, top: 610 }, { input: word, left: 280, top: Math.max(20, Math.round(130 - wordHeight / 2)) }])
  .flatten({ background: '#ffffff' }).png().toFile('public/payment/shotlin-upi-qr.png');
console.log('saved; link:', link);
