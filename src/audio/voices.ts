/**
 * The engine voices as one table of numbers for EngineCore. idle and
 * redline come from the car (src/core/cars.ts), so pitch is right per car.
 */
import { CARS } from '../core/cars.ts';
import type { CarId, EngineVoiceId } from '../core/cars.ts';
import type { EngineVoiceParams } from './engine-core.ts';

export type VoiceTable = Omit<EngineVoiceParams, 'idleRpm' | 'redlineRpm'>;

const even = (n: number): number[] => Array.from({ length: n }, (_, k) => k / n);
const alternate = (n: number): number[] => Array.from({ length: n }, (_, k) => k & 1);
/** Cross-plane V8 (1-8-4-3-6-5-7-2): each bank fires unevenly, which is the burble. */
const CROSS_PLANE = [0, 1, 1, 0, 1, 0, 0, 1];
/** A flat twelve sends every third firing across: neither bank is even, so the note has a growl under it. */
const CROSS_TWELVE = [0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1];
/** A slightly odd-fire V6: 110 and 130 degree gaps, a gruff edge on the rasp. */
const ODD_V6 = [0, 0.917, 2, 2.917, 4, 4.917].map((x) => x / 6);

const NONE = { turbo: 0, spool: 0.5, whistleLo: 0, whistleHi: 0, bov: 0, bovHz: 1500, bovFlutter: 0, bovDecay: 0.2, blower: 0, blowerRatio: 0, gearWhine: 0, gearWhineHz: 0, electric: 0, mguRatio: 0, harvestHz: 0, antiLag: 0, motor: 0, motorGear: 0, inverter: 0 };

export const VOICES: Readonly<Record<EngineVoiceId, VoiceTable>> = {
  /** High, howling, even-fire ten with long equal headers and a bright formant. */
  v10: {
    ...NONE,
    cylinders: 10, firing: even(10), banks: alternate(10),
    pulse: 0.1, rise: 0.22, sigma: 0.05, sigmaIdle: 0.14, jitter: 0.005, misfire: 0, spread: 0.1, lope: 0, lopeHz: 1,
    headerA: 0.78, headerB: 0.8, pipeA: 2.3, pipeB: 2.26, merge: 1, headerRefl: 0.42, pipeRefl: 0.42,
    mufLp: 1400, open: 0.18, ch1: 118, ch1Q: 1.6, ch1Gain: 0.9, ch2: 430, ch2Q: 2.2, ch2Gain: 0.55,
    f1: 950, f1Q: 2.2, f1Gain: 0.6, f2: 2600, f2Q: 3, f2Gain: 0.45,
    brightBase: 1050, brightLoad: 2600, brightRpm: 900, flow: 1,
    intake: 1, intakeHz: 240, intakeNoiseHz: 1250, drive: 1.6,
    crackle: 1, popGain: 1, popTone: 0.38, limitHz: 15, limitDepth: 0.12, shiftCut: 0.08, trim: 0.99,
  },
  /** Raspy inline four: narrow pulses, little muffler, spool whistle, blow-off chirp, pops. */
  turbo4: {
    ...NONE,
    cylinders: 4, firing: even(4), banks: alternate(4),
    pulse: 0.075, rise: 0.14, sigma: 0.06, sigmaIdle: 0.14, jitter: 0.004, misfire: 0, spread: 0.3, lope: 0, lopeHz: 1,
    headerA: 0.5, headerB: 0.56, pipeA: 1.7, pipeB: 1.6, merge: 1, headerRefl: 0.42, pipeRefl: 0.4,
    mufLp: 2400, open: 0.4, ch1: 160, ch1Q: 1.4, ch1Gain: 0.6, ch2: 620, ch2Q: 2.5, ch2Gain: 0.5,
    f1: 1550, f1Q: 3.5, f1Gain: 0.9, f2: 3300, f2Q: 3, f2Gain: 0.6,
    brightBase: 1500, brightLoad: 3200, brightRpm: 1200, flow: 1.25,
    intake: 1.2, intakeHz: 300, intakeNoiseHz: 1700, drive: 2.4,
    crackle: 1.3, popGain: 1, popTone: 0.45,
    turbo: 1, spool: 0.45, whistleLo: 2200, whistleHi: 5200, bov: 1, bovHz: 2100, bovFlutter: 0, bovDecay: 0.18,
    limitHz: 17, limitDepth: 0.1, shiftCut: 0.1, trim: 1.35,
  },
  /** Vintage cross-plane V8 on short open pipes: slow, lumpy, burbling. */
  v8: {
    ...NONE,
    cylinders: 8, firing: even(8), banks: CROSS_PLANE,
    pulse: 0.13, rise: 0.3, sigma: 0.2, sigmaIdle: 0.4, jitter: 0.012, misfire: 0.05, spread: 0.6, lope: 0.05, lopeHz: 1.6,
    headerA: 0.55, headerB: 0.85, pipeA: 1.2, pipeB: 1.75, merge: 0.1, headerRefl: 0.44, pipeRefl: 0.46,
    mufLp: 850, open: 0.55, ch1: 95, ch1Q: 1.3, ch1Gain: 1, ch2: 300, ch2Q: 1.8, ch2Gain: 0.6,
    f1: 380, f1Q: 1.5, f1Gain: 0.7, f2: 820, f2Q: 2, f2Gain: 0.35,
    brightBase: 650, brightLoad: 1600, brightRpm: 500, flow: 0.9,
    intake: 0.8, intakeHz: 180, intakeNoiseHz: 900, drive: 1.5,
    crackle: 1.1, popGain: 1.2, popTone: 0.28, limitHz: 11, limitDepth: 0.15, shiftCut: 0.1, trim: 0.72,
  },
  /** Group B style turbo V6: anti-lag bangs, wastegate chatter, straight-cut gear whine. */
  rallyTurbo: {
    ...NONE,
    cylinders: 6, firing: ODD_V6, banks: alternate(6),
    pulse: 0.085, rise: 0.17, sigma: 0.09, sigmaIdle: 0.2, jitter: 0.006, misfire: 0.01, spread: 0.35, lope: 0, lopeHz: 1,
    headerA: 0.48, headerB: 0.6, pipeA: 1.8, pipeB: 1.75, merge: 1, headerRefl: 0.42, pipeRefl: 0.42,
    mufLp: 1900, open: 0.3, ch1: 140, ch1Q: 1.5, ch1Gain: 0.7, ch2: 520, ch2Q: 2.2, ch2Gain: 0.55,
    f1: 1200, f1Q: 2.6, f1Gain: 0.7, f2: 2900, f2Q: 2.5, f2Gain: 0.5,
    brightBase: 1300, brightLoad: 2800, brightRpm: 900, flow: 1.15,
    intake: 1, intakeHz: 260, intakeNoiseHz: 1400, drive: 2,
    crackle: 1, popGain: 1.5, popTone: 0.3, antiLag: 1,
    turbo: 0.7, spool: 0.6, whistleLo: 1800, whistleHi: 4300, bov: 1.2, bovHz: 1500, bovFlutter: 24, bovDecay: 0.32,
    gearWhine: 1, gearWhineHz: 33,
    limitHz: 19, limitDepth: 0.05, shiftCut: 0.12, trim: 1.17,
  },
  /** Huge supercharged V8: long big-bore pipes, deep chambers, loose idle, blower whine. */
  bigV8: {
    ...NONE,
    cylinders: 8, firing: even(8), banks: CROSS_PLANE,
    pulse: 0.12, rise: 0.28, sigma: 0.16, sigmaIdle: 0.38, jitter: 0.009, misfire: 0.03, spread: 0.5, lope: 0.035, lopeHz: 1.1,
    headerA: 0.85, headerB: 1.2, pipeA: 3.0, pipeB: 2.4, merge: 0.3, headerRefl: 0.42, pipeRefl: 0.4,
    mufLp: 700, open: 0.35, ch1: 68, ch1Q: 1.3, ch1Gain: 1.2, ch2: 210, ch2Q: 1.7, ch2Gain: 0.8,
    f1: 160, f1Q: 1.2, f1Gain: 0.8, f2: 520, f2Q: 2, f2Gain: 0.4,
    brightBase: 600, brightLoad: 1500, brightRpm: 500, flow: 1,
    intake: 0.9, intakeHz: 150, intakeNoiseHz: 800, drive: 1.5,
    crackle: 0.9, popGain: 1.3, popTone: 0.22,
    blower: 1, blowerRatio: 9,
    limitHz: 10, limitDepth: 0.15, shiftCut: 0.15, trim: 0.76,
  },
  /** 13,500 rpm hybrid V6: one short pipe, turbo whine, electric harvest and deploy, seamless shifts. */
  hybridV6: {
    ...NONE,
    cylinders: 6, firing: even(6), banks: alternate(6),
    pulse: 0.11, rise: 0.2, sigma: 0.05, sigmaIdle: 0.1, jitter: 0.003, misfire: 0, spread: 0.15, lope: 0, lopeHz: 1,
    headerA: 0.42, headerB: 0.45, pipeA: 0.95, pipeB: 1.0, merge: 1, headerRefl: 0.4, pipeRefl: 0.4,
    mufLp: 2200, open: 0.3, ch1: 200, ch1Q: 1.2, ch1Gain: 0.5, ch2: 900, ch2Q: 2, ch2Gain: 0.5,
    f1: 1400, f1Q: 2.5, f1Gain: 0.5, f2: 3400, f2Q: 3, f2Gain: 0.4,
    brightBase: 1400, brightLoad: 2800, brightRpm: 1400, flow: 0.9,
    intake: 0.7, intakeHz: 420, intakeNoiseHz: 2000, drive: 1.5,
    crackle: 0.25, popGain: 0.6, popTone: 0.4,
    turbo: 0.8, spool: 0.25, whistleLo: 3500, whistleHi: 7800, bov: 0.25, bovHz: 2600, bovFlutter: 0, bovDecay: 0.12,
    electric: 1, mguRatio: 5.5, harvestHz: 26,
    limitHz: 28, limitDepth: 0.35, shiftCut: 0.8, trim: 1.135,
  },
  /** The Ryu's V10 with race headers and no silencers: harder, louder, and the straight-cut box sings along. */
  raceV10: {
    ...NONE,
    cylinders: 10, firing: even(10), banks: alternate(10),
    pulse: 0.085, rise: 0.15, sigma: 0.07, sigmaIdle: 0.22, jitter: 0.006, misfire: 0.02, spread: 0.3, lope: 0.02, lopeHz: 2.4,
    headerA: 0.62, headerB: 0.7, pipeA: 1.25, pipeB: 1.4, merge: 0.25, headerRefl: 0.44, pipeRefl: 0.44,
    mufLp: 2600, open: 0.65, ch1: 150, ch1Q: 1.3, ch1Gain: 0.6, ch2: 700, ch2Q: 2.4, ch2Gain: 0.7,
    f1: 1250, f1Q: 2.6, f1Gain: 0.8, f2: 2300, f2Q: 2.4, f2Gain: 0.55,
    brightBase: 1300, brightLoad: 2900, brightRpm: 900, flow: 1.1,
    intake: 0.9, intakeHz: 320, intakeNoiseHz: 1500, drive: 2.3,
    crackle: 1.7, popGain: 1.3, popTone: 0.36, gearWhine: 0.9, gearWhineHz: 27,
    limitHz: 21, limitDepth: 0.06, shiftCut: 0.1, trim: 0.97,
  },
  /** Straight six on three carburettors: smooth and round, more breath than bark. */
  six: {
    ...NONE,
    cylinders: 6, firing: even(6), banks: alternate(6),
    pulse: 0.15, rise: 0.34, sigma: 0.07, sigmaIdle: 0.2, jitter: 0.005, misfire: 0.01, spread: 0.2, lope: 0.015, lopeHz: 1.3,
    headerA: 0.72, headerB: 0.74, pipeA: 2.7, pipeB: 2.66, merge: 0.9, headerRefl: 0.4, pipeRefl: 0.44,
    mufLp: 1050, open: 0.22, ch1: 132, ch1Q: 1.7, ch1Gain: 1.05, ch2: 390, ch2Q: 2.4, ch2Gain: 0.6,
    f1: 620, f1Q: 2, f1Gain: 0.7, f2: 1500, f2Q: 2.6, f2Gain: 0.35,
    brightBase: 800, brightLoad: 1900, brightRpm: 700, flow: 0.8,
    intake: 1.6, intakeHz: 210, intakeNoiseHz: 1050, drive: 1.35,
    crackle: 0.8, popGain: 0.9, popTone: 0.3, limitHz: 12, limitDepth: 0.14, shiftCut: 0.1, trim: 0.96,
  },
  /** Small boosted four through a big quiet box: gruff low down, then lag, whistle and flutter. */
  hatchTurbo: {
    ...NONE,
    cylinders: 4, firing: even(4), banks: alternate(4),
    pulse: 0.11, rise: 0.24, sigma: 0.08, sigmaIdle: 0.2, jitter: 0.006, misfire: 0, spread: 0.45, lope: 0.01, lopeHz: 1.8,
    headerA: 0.36, headerB: 0.4, pipeA: 2.6, pipeB: 2.5, merge: 1, headerRefl: 0.4, pipeRefl: 0.42,
    mufLp: 1250, open: 0.2, ch1: 105, ch1Q: 1.5, ch1Gain: 0.95, ch2: 340, ch2Q: 2.2, ch2Gain: 0.7,
    f1: 760, f1Q: 2.6, f1Gain: 0.8, f2: 1900, f2Q: 2.4, f2Gain: 0.4,
    brightBase: 950, brightLoad: 2100, brightRpm: 800, flow: 1.3,
    intake: 0.9, intakeHz: 230, intakeNoiseHz: 1200, drive: 2,
    crackle: 0.9, popGain: 1.1, popTone: 0.3, antiLag: 0.25,
    turbo: 1.1, spool: 0.7, whistleLo: 1400, whistleHi: 3500, bov: 1.3, bovHz: 1250, bovFlutter: 17, bovDecay: 0.36,
    limitHz: 14, limitDepth: 0.08, shiftCut: 0.1, trim: 1.3,
  },
  /** Air-cooled flat four: both pistons of a side fire together, so it putters, and the fan whirrs over the top. */
  flat4: {
    ...NONE,
    cylinders: 4, firing: even(4), banks: [0, 0, 1, 1],
    pulse: 0.17, rise: 0.2, sigma: 0.16, sigmaIdle: 0.34, jitter: 0.012, misfire: 0.04, spread: 0.7, lope: 0.03, lopeHz: 2.1,
    headerA: 0.3, headerB: 0.62, pipeA: 0.55, pipeB: 0.8, merge: 0.05, headerRefl: 0.46, pipeRefl: 0.42,
    mufLp: 1500, open: 0.75, ch1: 175, ch1Q: 1.4, ch1Gain: 0.8, ch2: 520, ch2Q: 2.4, ch2Gain: 0.7,
    f1: 480, f1Q: 2, f1Gain: 0.8, f2: 1100, f2Q: 2.6, f2Gain: 0.55,
    brightBase: 1000, brightLoad: 1900, brightRpm: 600, flow: 1.1,
    intake: 0.6, intakeHz: 280, intakeNoiseHz: 1300, drive: 1.7,
    crackle: 1.4, popGain: 1.2, popTone: 0.34, blower: 0.3, blowerRatio: 19,
    limitHz: 10, limitDepth: 0.16, shiftCut: 0.1, trim: 0.85,
  },
  /** The biggest and laziest V8, unblown, out of two upright stacks: a slow heavy thud. */
  vanV8: {
    ...NONE,
    cylinders: 8, firing: even(8), banks: CROSS_PLANE,
    pulse: 0.16, rise: 0.4, sigma: 0.22, sigmaIdle: 0.46, jitter: 0.014, misfire: 0.06, spread: 0.75, lope: 0.06, lopeHz: 0.9,
    headerA: 1.05, headerB: 1.45, pipeA: 2.1, pipeB: 2.9, merge: 0, headerRefl: 0.44, pipeRefl: 0.46,
    mufLp: 560, open: 0.42, ch1: 54, ch1Q: 1.5, ch1Gain: 1.35, ch2: 150, ch2Q: 1.7, ch2Gain: 0.9,
    f1: 260, f1Q: 1.6, f1Gain: 0.7, f2: 690, f2Q: 2.4, f2Gain: 0.3,
    brightBase: 480, brightLoad: 1150, brightRpm: 350, flow: 1.1,
    intake: 1.2, intakeHz: 120, intakeNoiseHz: 620, drive: 1.35,
    crackle: 1.1, popGain: 1.4, popTone: 0.2, limitHz: 8, limitDepth: 0.16, shiftCut: 0.15, trim: 0.7,
  },
  /** 19,000 rpm V10: tiny even pulses down short tuned pipes, one long clean scream. */
  screamV10: {
    ...NONE,
    cylinders: 10, firing: even(10), banks: alternate(10),
    pulse: 0.09, rise: 0.2, sigma: 0.03, sigmaIdle: 0.12, jitter: 0.002, misfire: 0, spread: 0.12, lope: 0.01, lopeHz: 3,
    headerA: 0.3, headerB: 0.31, pipeA: 0.52, pipeB: 0.55, merge: 0.6, headerRefl: 0.46, pipeRefl: 0.44,
    mufLp: 4200, open: 0.9, ch1: 420, ch1Q: 1.2, ch1Gain: 0.3, ch2: 1500, ch2Q: 1.8, ch2Gain: 0.7,
    f1: 2100, f1Q: 2.2, f1Gain: 0.9, f2: 4200, f2Q: 2.4, f2Gain: 0.7,
    brightBase: 2200, brightLoad: 3600, brightRpm: 2600, flow: 0.7,
    intake: 0.5, intakeHz: 700, intakeNoiseHz: 2600, drive: 1.9,
    crackle: 0.7, popGain: 0.9, popTone: 0.55, gearWhine: 0.35, gearWhineHz: 41,
    limitHz: 32, limitDepth: 0.2, shiftCut: 0.4, trim: 0.86,
  },
  /** 18,000 rpm flat-plane V8: rougher and lower than the ten, a tearing edge instead of a pure note. */
  screamV8: {
    ...NONE,
    cylinders: 8, firing: even(8), banks: alternate(8),
    pulse: 0.075, rise: 0.12, sigma: 0.08, sigmaIdle: 0.18, jitter: 0.005, misfire: 0, spread: 0.45, lope: 0.01, lopeHz: 3.4,
    headerA: 0.36, headerB: 0.42, pipeA: 0.7, pipeB: 0.86, merge: 0.1, headerRefl: 0.46, pipeRefl: 0.44,
    mufLp: 3300, open: 0.8, ch1: 300, ch1Q: 1.3, ch1Gain: 0.45, ch2: 1050, ch2Q: 2.2, ch2Gain: 0.75,
    f1: 1450, f1Q: 2.4, f1Gain: 0.9, f2: 3000, f2Q: 2.6, f2Gain: 0.6,
    brightBase: 1700, brightLoad: 3300, brightRpm: 1700, flow: 0.9,
    intake: 0.6, intakeHz: 520, intakeNoiseHz: 2100, drive: 2.4,
    crackle: 1, popGain: 1, popTone: 0.5, gearWhine: 0.5, gearWhineHz: 37,
    limitHz: 30, limitDepth: 0.2, shiftCut: 0.5, trim: 1,
  },
  /** The next hybrid: lower and drier than the Hayate, the motor louder than the turbo. */
  groundV6: {
    ...NONE,
    cylinders: 6, firing: ODD_V6, banks: alternate(6),
    pulse: 0.14, rise: 0.26, sigma: 0.05, sigmaIdle: 0.1, jitter: 0.003, misfire: 0, spread: 0.25, lope: 0, lopeHz: 1,
    headerA: 0.55, headerB: 0.6, pipeA: 1.35, pipeB: 1.4, merge: 1, headerRefl: 0.42, pipeRefl: 0.42,
    mufLp: 1500, open: 0.25, ch1: 170, ch1Q: 1.3, ch1Gain: 0.75, ch2: 640, ch2Q: 2.2, ch2Gain: 0.7,
    f1: 980, f1Q: 2.4, f1Gain: 0.6, f2: 2300, f2Q: 3, f2Gain: 0.35,
    brightBase: 1100, brightLoad: 2300, brightRpm: 1000, flow: 0.9,
    intake: 0.6, intakeHz: 340, intakeNoiseHz: 1600, drive: 1.7,
    crackle: 0.35, popGain: 0.7, popTone: 0.36,
    turbo: 0.45, spool: 0.35, whistleLo: 2600, whistleHi: 5600, bov: 0.2, bovHz: 2200, bovFlutter: 0, bovDecay: 0.14,
    electric: 1.7, mguRatio: 3.6, harvestHz: 19,
    limitHz: 26, limitDepth: 0.35, shiftCut: 0.8, trim: 1.1,
  },
  /** Open-pipe V12 of the sixties: two sixes a hair apart, silk over tearing cloth, with the cam gears audible. */
  v12: {
    ...NONE,
    cylinders: 12, firing: even(12), banks: alternate(12),
    pulse: 0.1, rise: 0.24, sigma: 0.09, sigmaIdle: 0.3, jitter: 0.006, misfire: 0.02, spread: 0.32, lope: 0.025, lopeHz: 1.9,
    headerA: 0.5, headerB: 0.53, pipeA: 1.05, pipeB: 1.12, merge: 0, headerRefl: 0.46, pipeRefl: 0.48,
    mufLp: 2400, open: 0.85, ch1: 230, ch1Q: 1.4, ch1Gain: 0.6, ch2: 860, ch2Q: 2.4, ch2Gain: 0.7,
    f1: 1150, f1Q: 2.2, f1Gain: 0.75, f2: 1850, f2Q: 2.6, f2Gain: 0.6,
    brightBase: 1350, brightLoad: 2500, brightRpm: 1300, flow: 0.85,
    intake: 1.3, intakeHz: 380, intakeNoiseHz: 1800, drive: 1.7,
    crackle: 1.3, popGain: 1.1, popTone: 0.4, gearWhine: 0.45, gearWhineHz: 21,
    limitHz: 13, limitDepth: 0.12, shiftCut: 0.1, trim: 0.82,
  },
  /** Big twelve breathing through four turbos: velvet and thunder low down, a hard edge and a torrent of air on boost. */
  quadV12: {
    ...NONE,
    cylinders: 12, firing: even(12), banks: alternate(12),
    pulse: 0.13, rise: 0.3, sigma: 0.06, sigmaIdle: 0.16, jitter: 0.004, misfire: 0, spread: 0.24, lope: 0.01, lopeHz: 1.2,
    headerA: 0.62, headerB: 0.68, pipeA: 2.1, pipeB: 2.35, merge: 0.35, headerRefl: 0.42, pipeRefl: 0.46,
    mufLp: 1050, open: 0.2, ch1: 92, ch1Q: 1.2, ch1Gain: 1.3, ch2: 330, ch2Q: 1.7, ch2Gain: 0.9,
    f1: 620, f1Q: 1.9, f1Gain: 0.75, f2: 1750, f2Q: 2.4, f2Gain: 0.4,
    brightBase: 800, brightLoad: 2300, brightRpm: 700, flow: 1.3,
    intake: 1.1, intakeHz: 210, intakeNoiseHz: 1050, drive: 2,
    crackle: 0.9, popGain: 1.2, popTone: 0.26,
    turbo: 1.25, spool: 0.32, whistleLo: 1500, whistleHi: 4100, bov: 1.3, bovHz: 1150, bovFlutter: 0, bovDecay: 0.3,
    electric: 0.8, mguRatio: 2.3, harvestHz: 12,
    limitHz: 16, limitDepth: 0.14, shiftCut: 0.25, trim: 1,
  },
  /** Track-only twelve to 11,000 rpm through two short open pipes: a pure note that turns into a scream. */
  trackV12: {
    ...NONE,
    cylinders: 12, firing: even(12), banks: alternate(12),
    pulse: 0.075, rise: 0.16, sigma: 0.03, sigmaIdle: 0.14, jitter: 0.003, misfire: 0, spread: 0.1, lope: 0.01, lopeHz: 2.4,
    headerA: 0.4, headerB: 0.41, pipeA: 0.92, pipeB: 0.94, merge: 0.75, headerRefl: 0.5, pipeRefl: 0.5,
    mufLp: 2600, open: 1.1, ch1: 300, ch1Q: 1.4, ch1Gain: 0.9, ch2: 980, ch2Q: 1.8, ch2Gain: 0.4,
    f1: 2050, f1Q: 1.8, f1Gain: 1.6, f2: 4000, f2Q: 1.8, f2Gain: 1.6,
    brightBase: 2400, brightLoad: 5200, brightRpm: 2600, flow: 0.8,
    intake: 1.5, intakeHz: 560, intakeNoiseHz: 2300, drive: 1.8,
    crackle: 1, popGain: 1, popTone: 0.5, gearWhine: 0.7, gearWhineHz: 29,
    limitHz: 24, limitDepth: 0.15, shiftCut: 0.3, trim: 0.77,
  },
  /** Endurance hybrid: a low, tight V6 bark with turbos and motor over it, and straight-cut gears singing with speed. */
  protoV6: {
    ...NONE,
    cylinders: 6, firing: even(6), banks: alternate(6),
    pulse: 0.16, rise: 0.2, sigma: 0.06, sigmaIdle: 0.16, jitter: 0.004, misfire: 0, spread: 0.28, lope: 0, lopeHz: 1,
    headerA: 0.42, headerB: 0.42, pipeA: 0.9, pipeB: 0.92, merge: 0.9, headerRefl: 0.44, pipeRefl: 0.42,
    mufLp: 1900, open: 0.45, ch1: 210, ch1Q: 1.6, ch1Gain: 1, ch2: 480, ch2Q: 2, ch2Gain: 0.8,
    f1: 760, f1Q: 2.2, f1Gain: 0.7, f2: 1350, f2Q: 2.4, f2Gain: 0.5,
    brightBase: 1200, brightLoad: 2200, brightRpm: 800, flow: 1.1,
    intake: 0.5, intakeHz: 420, intakeNoiseHz: 1900, drive: 2.6,
    crackle: 1.2, popGain: 1.2, popTone: 0.42,
    turbo: 0.55, spool: 0.25, whistleLo: 3000, whistleHi: 6400, bov: 0.35, bovHz: 2700, bovFlutter: 0, bovDecay: 0.1,
    electric: 1.1, mguRatio: 5.1, harvestHz: 23, gearWhine: 1.7, gearWhineHz: 25,
    limitHz: 28, limitDepth: 0.2, shiftCut: 0.55, trim: 1,
  },
  /** No engine at all: motor orders, gear teeth, and an inverter that sings a scale on the way out of the pits. */
  motor: {
    ...NONE,
    cylinders: 12, firing: even(12), banks: alternate(12),
    pulse: 0.05, rise: 0.4, sigma: 0, sigmaIdle: 0, jitter: 0, misfire: 0, spread: 0, lope: 0, lopeHz: 1,
    headerA: 0.2, headerB: 0.2, pipeA: 0.3, pipeB: 0.3, merge: 1, headerRefl: 0.1, pipeRefl: 0.1,
    mufLp: 2000, open: 0, ch1: 200, ch1Q: 1, ch1Gain: 0, ch2: 600, ch2Q: 1, ch2Gain: 0,
    f1: 900, f1Q: 1, f1Gain: 0, f2: 2400, f2Q: 1, f2Gain: 0,
    brightBase: 2000, brightLoad: 1000, brightRpm: 500, flow: 0,
    intake: 0, intakeHz: 300, intakeNoiseHz: 1500, drive: 2.2,
    crackle: 0, popGain: 0, popTone: 0.4, motor: 1.6, motorGear: 15.7, inverter: 1.5,
    limitHz: 9, limitDepth: 0.6, shiftCut: 1, trim: 1.5,
  },
  /** Eighties flat-plane V8 with two big slow turbos: flat and muffled until they wake, then a whistle, a roar and a long sneeze. */
  lagV8: {
    ...NONE,
    cylinders: 8, firing: even(8), banks: alternate(8),
    pulse: 0.12, rise: 0.24, sigma: 0.09, sigmaIdle: 0.26, jitter: 0.007, misfire: 0.02, spread: 0.36, lope: 0.03, lopeHz: 1.7,
    headerA: 0.7, headerB: 0.74, pipeA: 1.45, pipeB: 1.5, merge: 0.6, headerRefl: 0.42, pipeRefl: 0.42,
    mufLp: 1100, open: 0.22, ch1: 140, ch1Q: 1.5, ch1Gain: 1, ch2: 390, ch2Q: 2.4, ch2Gain: 1,
    f1: 540, f1Q: 2.6, f1Gain: 0.9, f2: 1250, f2Q: 2.8, f2Gain: 0.55,
    brightBase: 780, brightLoad: 2500, brightRpm: 600, flow: 1.1,
    intake: 0.8, intakeHz: 230, intakeNoiseHz: 1150, drive: 2,
    crackle: 1.4, popGain: 1.3, popTone: 0.34,
    turbo: 1.5, spool: 1, whistleLo: 1100, whistleHi: 3300, bov: 1.7, bovHz: 1350, bovFlutter: 0, bovDecay: 0.42,
    limitHz: 12, limitDepth: 0.14, shiftCut: 0.08, trim: 1.05,
  },
  /** Air-cooled flat twelve on open megaphones: a hard, dry howl with a fan and a train of gears behind it. */
  flat12: {
    ...NONE,
    cylinders: 12, firing: even(12), banks: CROSS_TWELVE,
    pulse: 0.11, rise: 0.18, sigma: 0.11, sigmaIdle: 0.34, jitter: 0.007, misfire: 0.03, spread: 0.55, lope: 0.03, lopeHz: 2.1,
    headerA: 0.6, headerB: 0.82, pipeA: 1.3, pipeB: 1.62, merge: 0, headerRefl: 0.5, pipeRefl: 0.52,
    mufLp: 1700, open: 0.6, ch1: 175, ch1Q: 1.5, ch1Gain: 0.8, ch2: 560, ch2Q: 2.2, ch2Gain: 0.9,
    f1: 880, f1Q: 2.4, f1Gain: 0.8, f2: 1480, f2Q: 2.6, f2Gain: 0.8,
    brightBase: 1150, brightLoad: 1900, brightRpm: 900, flow: 1,
    intake: 1.4, intakeHz: 310, intakeNoiseHz: 1500, drive: 2.1,
    crackle: 1.4, popGain: 1.2, popTone: 0.36, blower: 0.7, blowerRatio: 17, gearWhine: 0.6, gearWhineHz: 17,
    limitHz: 12, limitDepth: 0.14, shiftCut: 0.08, trim: 0.86,
  },
  /** Straight six with one very large turbo: a hollow metallic howl, a rising scream, and flutter on every lift. */
  turboSix: {
    ...NONE,
    cylinders: 6, firing: even(6), banks: [0, 0, 0, 0, 0, 0],
    pulse: 0.115, rise: 0.18, sigma: 0.05, sigmaIdle: 0.18, jitter: 0.004, misfire: 0, spread: 0.2, lope: 0.015, lopeHz: 1.5,
    headerA: 0.52, headerB: 0.52, pipeA: 2.6, pipeB: 2.6, merge: 0, headerRefl: 0.44, pipeRefl: 0.5,
    mufLp: 1500, open: 0.35, ch1: 340, ch1Q: 1.6, ch1Gain: 1.1, ch2: 700, ch2Q: 3, ch2Gain: 0.3,
    f1: 1150, f1Q: 3.4, f1Gain: 1, f2: 2100, f2Q: 3, f2Gain: 0.6,
    brightBase: 1000, brightLoad: 2700, brightRpm: 900, flow: 1.2,
    intake: 1.2, intakeHz: 270, intakeNoiseHz: 1500, drive: 2.2,
    crackle: 1.6, popGain: 1.2, popTone: 0.4,
    turbo: 1.6, spool: 0.6, whistleLo: 1700, whistleHi: 4700, bov: 1.5, bovHz: 1750, bovFlutter: 21, bovDecay: 0.34,
    limitHz: 18, limitDepth: 0.1, shiftCut: 0.1, trim: 1.1,
  },
  /** Blown big block with a cam to match: it hunts and thumps at idle, and the blower howls over everything else. */
  blownV8: {
    ...NONE,
    cylinders: 8, firing: even(8), banks: CROSS_PLANE,
    pulse: 0.135, rise: 0.22, sigma: 0.24, sigmaIdle: 0.55, jitter: 0.014, misfire: 0.09, spread: 0.75, lope: 0.09, lopeHz: 2,
    headerA: 0.6, headerB: 0.66, pipeA: 0.95, pipeB: 1.25, merge: 0, headerRefl: 0.46, pipeRefl: 0.44,
    mufLp: 1000, open: 0.6, ch1: 80, ch1Q: 1.2, ch1Gain: 1.3, ch2: 245, ch2Q: 1.6, ch2Gain: 0.9,
    f1: 300, f1Q: 1.4, f1Gain: 0.8, f2: 1050, f2Q: 1.8, f2Gain: 0.5,
    brightBase: 750, brightLoad: 2100, brightRpm: 500, flow: 1.2,
    intake: 1.3, intakeHz: 170, intakeNoiseHz: 1000, drive: 2.1,
    crackle: 1.7, popGain: 1.5, popTone: 0.26, blower: 3.2, blowerRatio: 13.5,
    limitHz: 9, limitDepth: 0.12, shiftCut: 0.08, trim: 0.72,
  },
};

export const VOICE_IDS: readonly EngineVoiceId[] = Object.keys(VOICES) as EngineVoiceId[];

/** Full parameters for a car: its voice plus its own idle and redline. */
export function voiceFor(car: CarId): EngineVoiceParams {
  const def = CARS[car] ?? CARS.sports;
  return { ...VOICES[def.voice], idleRpm: def.idleRpm, redlineRpm: def.redlineRpm };
}

/** A plain copy that survives structured cloning into the worklet. */
export function voiceMessage(p: EngineVoiceParams): EngineVoiceParams {
  return { ...p, firing: [...p.firing], banks: [...p.banks] };
}

/** Firing frequency in Hz: rpm x cylinders / 120 (four-stroke). */
export function firingHz(rpm: number, cylinders: number): number {
  return rpm * cylinders / 120;
}
