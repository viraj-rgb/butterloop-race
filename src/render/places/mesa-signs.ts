import { CanvasTexture, MeshStandardMaterial, SRGBColorSpace } from 'three';
import { mulberry32 } from '../../core/math.ts';

/** Every painted word in the desert, on one sheet: 16 strips, eight times as wide as high. */
const ROWS = 16;
export const MESA_SIGN = { banner: 0, stage: 1, service: 2, fuel: 3, cafe: 4, danger: 5, sponsorA: 6, sponsorB: 7, sponsorC: 8, sponsorD: 9, metres: 10, saloon: 11, store: 12, hotel: 13, town: 14, railway: 15 } as const;
type Cell = [number, number, number, number];
export const signCell = (row: number): Cell => [0, 1 - (row + 1) / ROWS, 1, 1 - row / ROWS];
/** Distance numbers share a strip: 0 is 50, 1 is 100, 2 is 150, 3 an exclamation mark. */
export const metreCell = (i: number): Cell => { const [, v0, , v1] = signCell(MESA_SIGN.metres); return [i / 4, v0, (i + 1) / 4, v1]; };

export function signMaterial(): MeshStandardMaterial {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128 * ROWS; const g = c.getContext('2d')!, r = mulberry32(5);
  const write = (x: number, w: number, y: number, fg: string, text: string, font: string) => { g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(x, y + 66); g.scale(Math.min(1, w / g.measureText(text).width), 1); g.fillText(text, 0, 0); g.restore(); };
  const row = (i: number, bg: string, fg: string, text: string, size = 86, stripe?: string) => {
    const y = i * 128; g.fillStyle = bg; g.fillRect(0, y, 1024, 128);
    if (stripe) { g.fillStyle = stripe; g.fillRect(0, y + 8, 1024, 10); g.fillRect(0, y + 110, 1024, 10); }
    write(512, 940, y, fg, text, `italic 900 ${size}px "Arial Black", "Segoe UI", sans-serif`);
  };
  /** Letters painted on boards a century ago, scoured by sand. */
  const old = (i: number, bg: string, fg: string, text: string) => {
    const y = i * 128; for (let k = 0; k < 6; k++) { g.fillStyle = bg; g.globalAlpha = 1; g.fillRect(0, y + k * 21.4, 1024, 22); g.fillStyle = r() < 0.5 ? '#000' : '#fff'; g.globalAlpha = 0.04 + r() * 0.08; g.fillRect(0, y + k * 21.4, 1024, 22); g.globalAlpha = 0.5; g.fillStyle = '#2b1d12'; g.fillRect(0, y + k * 21.4, 1024, 2); }
    g.globalAlpha = 0.86; write(512, 930, y, fg, text, '700 92px "Rockwell", "Georgia", serif');
    for (let k = 0; k < 900; k++) { g.globalAlpha = 0.25 + r() * 0.5; g.fillStyle = bg; g.fillRect(r() * 1024, y + r() * 126, 4 + r() * 34 * r(), 1 + r() * 2); } g.globalAlpha = 1;
  };
  row(MESA_SIGN.banner, '#a3281c', '#fbf3e4', 'RED MESA RALLY', 92, '#f2b632'); row(MESA_SIGN.stage, '#f2efe6', '#1b1a17', 'SS3  ·  RED MESA  ·  30.8 KM'); row(MESA_SIGN.service, '#1d3f6e', '#f2efe6', 'SERVICE PARK');
  row(MESA_SIGN.danger, '#f2b632', '#111111', 'DANGER  ·  KEEP BACK'); row(MESA_SIGN.sponsorA, '#17252b', '#f3efe4', 'TANUKI TYRES'); row(MESA_SIGN.sponsorB, '#f7f1df', '#c65a11', 'YUZU FIZZ'); row(MESA_SIGN.sponsorC, '#d9a520', '#1b1a17', 'HOTARU LAMPS'); row(MESA_SIGN.sponsorD, '#a3281c', '#fbf3e4', 'KAMOME AIR');
  old(MESA_SIGN.fuel, '#cfc2a4', '#8a2a1c', 'FUEL · OIL · WATER'); old(MESA_SIGN.cafe, '#55705a', '#e9dfc4', 'MESA CAFE'); old(MESA_SIGN.saloon, '#8d7a60', '#3a1f16', 'THE LAST DROP'); old(MESA_SIGN.store, '#a8977a', '#23363d', 'GENERAL STORE'); old(MESA_SIGN.hotel, '#9a8468', '#5b1c14', 'HOTEL · ROOMS'); old(MESA_SIGN.town, '#b3a283', '#2b211a', 'DUSTY GULCH  ·  POP. 0'); old(MESA_SIGN.railway, '#4b3a2e', '#d3c4a2', 'RED MESA & WESTERN R.R.');
  ['50', '100', '150', '!'].forEach((t, i) => { const y = MESA_SIGN.metres * 128; g.fillStyle = i === 3 ? '#c42a1a' : '#f2c230'; g.fillRect(i * 256, y, 256, 128); g.fillStyle = '#141414'; g.fillRect(i * 256, y, 256, 8); g.fillRect(i * 256, y + 120, 256, 8); write(i * 256 + 128, 220, y, i === 3 ? '#fbf3e4' : '#141414', t, '900 112px "Arial Black", "Segoe UI", sans-serif'); });
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return new MeshStandardMaterial({ map: t, roughness: 0.7, side: 2 });
}
