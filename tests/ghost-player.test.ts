import { beforeAll, describe, expect, it } from 'vitest';
import { decodeGhost, encodeGhost } from '../src/core/ghost-codec.ts';
import { FLAG_CUT, type Ghost } from '../src/core/ghost-format.ts';
import { GhostPlayer, newGhostPose } from '../src/core/ghost-player.ts';
import { drive, trackOf } from './ghost-helpers.ts';

const truth: { t: number; x: number; y: number; z: number; yaw: number; raw: number }[] = [], track = trackOf('dragon');
let ghost: Ghost, player: GhostPlayer;
beforeAll(() => {
  const r = drive('dragon', 'sports', { watch: (sim) => { const p = sim.state.player; if (p.lapTimes.length === 1 && p.lapTime > 0) truth.push({ t: p.lapTime, x: p.x, y: p.y, z: p.z, yaw: p.yaw, raw: p.progress - track.length }); } });
  ghost = decodeGhost(encodeGhost(r.meta, r.laps[1]!.micros, r.laps[1]!.trace)!)!; player = new GhostPlayer(ghost, track);
});

describe('playing a ghost', () => {
  it('follows the real car between samples too', () => {
    const p = newGhostPose(); let worst = 0, turn = 0; const off = truth[0]!; player.pose(off.t, p); const whole = Math.round((off.yaw - p.yaw) / (2 * Math.PI)) * 2 * Math.PI;
    for (const q of truth) { player.pose(q.t, p); worst = Math.max(worst, Math.hypot(q.x - p.x, q.z - p.z)); turn = Math.max(turn, Math.abs(q.yaw - whole - p.yaw)); }
    expect(worst).toBeLessThan(0.06); expect(turn).toBeLessThan(0.02);
  });
  it('moves smoothly: no step in speed at a sample', () => {
    const p = newGhostPose(); let last = 0, jerk = 0; const dt = 1 / 240; let x = 0, z = 0;
    for (let i = 0; i < 240 * 30; i++) { player.pose(10 + i * dt, p); const v = Math.hypot(p.x - x, p.z - z) / dt; if (i > 1) jerk = Math.max(jerk, Math.abs(v - last)); last = v; x = p.x; z = p.z; }
    expect(jerk).toBeLessThan(0.6);
  });
  it('knows when it passed each point of the road', () => {
    for (let i = 5; i < truth.length; i += 97) { const q = truth[i]!; if (q.raw > 0) expect(Math.abs(player.timeAt(q.raw) - q.t)).toBeLessThan(0.03); }
    expect(player.timeAt(-20)).toBeLessThan(0.05); expect(player.timeAt(1e9)).toBeCloseTo(player.duration, 1);
    expect(player.timeAt(500)).toBeLessThan(player.timeAt(900)); expect(player.timeAt(500)).toBeCloseTo(player.timeAt(500), 6);
  });
  it('holds still outside the lap and never gives a number that is not one', () => {
    const p = newGhostPose(); for (const t of [-5, 0, player.duration, 1e9, Number.NaN]) { player.pose(t, p); expect(Object.values(p).every((v) => typeof v === 'boolean' || Number.isFinite(v as number))).toBe(true); }
  });
  it('does not glide across a reset', () => {
    const r = drive('dragon', 'sports', { laps: 1, watch: (sim, i) => { if (i === 120 * 15) sim.requestReset(); } }), l = r.laps[0]!, g = decodeGhost(encodeGhost({ ...r.meta, cuts: l.cuts }, l.micros, l.trace)!)!, k = g.trace.flags.findIndex((f) => (f & FLAG_CUT) !== 0), pl = new GhostPlayer(g, track), p = newGhostPose();
    for (let f = 0; f <= 1; f += 0.1) { pl.pose((k - 1 + f) / 15, p); const a = Math.hypot(p.x - g.trace.x[k - 1]!, p.z - g.trace.z[k - 1]!), b = Math.hypot(p.x - g.trace.x[k]!, p.z - g.trace.z[k]!); expect(Math.min(a, b)).toBeLessThan(0.01); }
  });
});
