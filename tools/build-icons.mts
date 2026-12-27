// Site icons, the same three slashes as the menus. With a picture (tools/thumbs.mts og) it also makes the share picture. node tools/build-icons.mts [picture]
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';
const icon = (radius: number, width: number): string => {
  const k = width / 60, y = 50 - 20 * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="${radius}" fill="#c8261b"/><path transform="translate(${50 - width / 2} ${y}) scale(${k})" d="M14 0h12L12 40H0zM32 0h12L30 40H18zM50 0h10L46 40H36z" fill="#ede7db"/></svg>`;
};
writeFileSync('public/icon.svg', icon(18, 70));
await sharp(Buffer.from(icon(0, 62)), { density: 400 }).resize(180).png().toFile('public/icon-180.png');
await sharp(Buffer.from(icon(0, 58)), { density: 900 }).resize(512).png().toFile('public/icon-512.png');
const picture = process.argv[2];
if (picture) {
  const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><path d="M0 0H470L390 630H0z" fill="#ede7db"/><path d="M470 0h16L406 630h-16z" fill="#c8261b"/><path transform="translate(56 64) scale(1.5)" d="M14 0h12L12 40H0zM32 0h12L30 40H18zM50 0h10L46 40H36z" fill="#c8261b"/><g fill="#15130f" font-family="Big Shoulders, Bahnschrift, Impact, sans-serif" font-weight="800"><text x="54" y="336" font-size="92" letter-spacing="-1">DRAGON</text><text x="54" y="420" font-size="92" letter-spacing="-1">PASS</text></g><g fill="#15130f" font-family="Segoe UI, sans-serif" font-size="27" font-weight="600"><text x="56" y="484">23 cars. Six places.</text><text x="56" y="520">Eight ways to race.</text></g></svg>`);
  const scene = await sharp(picture).resize(1200, 630, { fit: 'cover' }).extract({ left: 0, top: 0, width: 800, height: 630 }).toBuffer();
  await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#ede7db' } }).composite([{ input: scene, left: 400, top: 0 }, { input: label }]).jpeg({ quality: 84, mozjpeg: true }).toFile('public/og.jpg');
}
