import sharp from 'sharp';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { MAP_IDS, type MapId } from '../src/core/modes.ts';
import { Track } from '../src/core/track.ts';

/** Draws a course and prints what matters about it: node tools/plot-track.mts <folder> [map ...] */
const [dir, ...only] = process.argv.slice(2);
if (!dir) throw new Error('Usage: node tools/plot-track.mts <folder> [map ...]');
const PALETTE = ['#4488ff', '#ee5533', '#cc00cc', '#888888', '#222222', '#ff9900', '#aa6622', '#ff77aa'];
for (const id of (only.length ? only : MAP_IDS) as MapId[]) {
  const t = new Track(TRACK_DEFS[id]), names = [...new Set(t.zone)];
  const xs = Array.from(t.px), zs = Array.from(t.pz), x0 = Math.min(...xs) - 60, z0 = Math.min(...zs) - 60;
  const scale = 1000 / Math.max(Math.max(...xs) + 60 - x0, Math.max(...zs) + 60 - z0);
  const X = (x: number) => (x - x0) * scale, Z = (z: number) => (z - z0) * scale;
  let svg = '';
  const edge = (side: -1 | 1) => Array.from({ length: t.count }, (_, i) => { const w = (side < 0 ? t.wallL : t.wallR)[i]! * side, p = t.pointAt(i * t.step, w); return `${X(p.x).toFixed(1)},${Z(p.z).toFixed(1)}`; }).join(' ');
  svg += `<polygon points="${edge(-1)}" fill="none" stroke="#999"/><polygon points="${edge(1)}" fill="none" stroke="#999"/>`;
  for (let i = 0; i < t.count; i += 2) svg += `<circle cx="${X(t.px[i]!)}" cy="${Z(t.pz[i]!)}" r="${Math.max(1.5, t.half[i]! * scale)}" fill="${PALETTE[names.indexOf(t.zone[i]!) % PALETTE.length]}"/>`;
  t.def.layout.forEach((p, i) => { svg += `<text x="${X(p.x) + 8}" y="${Z(p.z)}" font-size="13" fill="#000">${i}</text>`; });
  for (const f of t.features) { const p = t.pointAt(f.s + f.up); svg += `<circle cx="${X(p.x)}" cy="${Z(p.z)}" r="6" fill="#ff0"/>`; }
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><rect width="1000" height="1000" fill="#eef"/>${svg}</svg>`)).png().toFile(`${dir}/track-${id}.png`);
  let minR = Infinity, at = 0, grade = 0, close = Infinity, closeAt = '';
  for (let i = 0; i < t.count; i++) { const k = Math.abs(t.curvature[i]!); if (1 / k < minR) { minR = 1 / k; at = i * t.step; } grade = Math.max(grade, Math.abs(t.py[(i + 1) % t.count]! - t.py[i]!) / t.step); }
  // Closest approach between barriers of separate parts of the course.
  for (let i = 0; i < t.count; i += 4) for (let j = i + 60; j < t.count; j += 4) { if (t.count - (j - i) < 60) continue; const g = Math.hypot(t.px[i]! - t.px[j]!, t.pz[i]! - t.pz[j]!) - Math.max(t.wallL[i]!, t.wallR[i]!) - Math.max(t.wallL[j]!, t.wallR[j]!); if (g < close) { close = g; closeAt = `${i * t.step | 0}/${j * t.step | 0}`; } }
  process.stdout.write(`${id}: length ${t.length.toFixed(0)} m, tightest radius ${minR.toFixed(0)} m at ${at.toFixed(0)}, steepest ${(grade * 100).toFixed(1)}%, nearest neighbour ${close.toFixed(0)} m at ${closeAt}, samples ${t.count}, features ${t.features.map((f) => `${f.kind}@${f.s.toFixed(0)}`).join(' ')}, cars ${t.crushables.length}\n`);
}
