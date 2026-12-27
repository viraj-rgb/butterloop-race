// Repairs for parts of the kit that come out of a loft inside out, and for cabins wider than the canopy over them.
import { cross, dot, Soup, sub } from './build-cars-mesh.mjs';

const point = (s, i) => s.pos.slice(i * 3, i * 3 + 3);

/** The separate pieces of a soup, as lists of triangle offsets. */
function pieces(s) {
  const up = Array.from({ length: s.count }, (_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < s.idx.length; t += 3) { up[root(s.idx[t])] = root(s.idx[t + 2]); up[root(s.idx[t + 1])] = root(s.idx[t + 2]); }
  const out = new Map(); for (let t = 0; t < s.idx.length; t += 3) { const k = root(s.idx[t]); if (!out.has(k)) out.set(k, []); out.get(k).push(t); }
  return [...out.values()];
}

/** Turns every closed piece so that it faces outwards. `turn` picks flat pieces, by the kind of their look, that are turned in any case. */
export function outward(s, turn = () => false) {
  const out = new Soup();
  for (const list of pieces(s)) {
    const inside = new Set(list.flatMap((t) => [s.idx[t], s.idx[t + 1], s.idx[t + 2]])), one = s.filter((a) => inside.has(a)), n = one.count;
    const mid = [0, 1, 2].map((k) => { let q = 0; for (let i = 0; i < n; i++) q += one.pos[i * 3 + k]; return q / n; });
    let volume = 0; for (let t = 0; t < one.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => sub(point(one, one.idx[t + k]), mid)); volume += dot(a, cross(b, c)); }
    out.append(volume < 0 || turn(one.kind(0)) ? one.flip() : one);
  }
  return out;
}

/** Pulls what stands out of the canopy `skin` in front of `z1` back under it. */
export function tuck(s, skin, z1, gap = 0.016) {
  return s.transform((p) => {
    if (p[2] > z1 || p[1] < 0.5) return p;
    const side = skin.at('side', p[2], p[1]), x = side ? Math.min(Math.abs(p[0]), side.p[0] - gap) : Math.abs(p[0]), over = skin.at('top', p[2], x);
    return [Math.sign(p[0]) * x, over ? Math.min(p[1], over.p[1] - gap) : p[1], p[2]];
  });
}

/** Closes the open tail of a canopy: `points` are the [x, y] of its right edge from the top down, at `z`. */
export function tailCap(s, points, z, L) {
  const vert = ([x, y]) => s.vert([x, y, z], [0, 0, 1], L.c, [L.kind / 8, L.r, L.m, 1]), low = Math.min(...points.map((p) => p[1]));
  const middle = vert([0, low]), ring = [...points.map(([x, y]) => [x, y]).reverse(), ...points.filter(([x]) => x > 0).map(([x, y]) => [-x, y])].map(vert);
  for (let i = 0; i + 1 < ring.length; i++) s.idx.push(middle, ring[i], ring[i + 1]);
  return s;
}
