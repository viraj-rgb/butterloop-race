import type { ModeId } from '../core/modes.ts';
import type { Difficulty } from '../core/types.ts';
import type { InputAction } from '../input/keymap.ts';

/** Every user-facing string the interface owns. Sentence case, plain, active. */

export type HintDevice = 'keyboard' | 'gamepad' | 'touch';

/** One tip per loading screen, chosen for the mode about to start. */
export const MODE_TIPS: Readonly<Record<ModeId, readonly string[]>> = {
  race: ['Tuck in behind a rival to catch the slipstream, then pull out to pass.', 'Brake in a straight line, then turn in.', 'A clean exit is worth more than a late brake.'],
  drift: ['Hold the slide to grow the multiplier. Straighten up and the chain banks.', 'Touch a wall mid-drift and the whole chain is lost.', 'Link corners without gripping up to keep one long chain.'],
  driftrace: ['Points decide this one, not position. Stay sideways.', 'A banked chain is safe. An open one can still be lost.', 'Rivals in your way end chains. Pick a clean line.'],
  monster: ['Every car you flatten fills the boost meter.', 'Land square on all four tyres to keep your speed.', 'The ramps are faster than the clay around them.'],
  rally: ['Lift before a blind crest; the road may turn in the air.', 'Dirt slides early. Turn in sooner and let the car rotate.', 'Big jumps cost time if you land crooked.'],
  grandprix: ['Go when all five red lights go out.', 'The formula car grips harder the faster it goes. Trust it.', 'Dirty air robs the front tyres in fast corners. Leave a gap, then use the tow on the straight.', 'Run wide on the exit kerb, never on the grass.'],
  trial: ['Your best lap is the reference. The live delta shows where you lose time.', 'Green means ahead of your best lap, red means behind.', 'A reset costs seconds. Drive at nine tenths.'],
  drag: ['Watch the last amber and go. Green is too late, red loses the run.', 'Hold the revs in the green band while you wait. Too few and it bogs, too many and it spins.', 'Shift when the needle is in the band. A perfect shift costs almost nothing.', 'The limiter is the slowest gear there is. Shift before it.'],
};

export const GENERAL_TIPS: readonly string[] = [
  'Drift through a corner to fill the boost meter.',
  'Lost? Reset puts the car back on the road.',
  'Try the bonnet camera for a closer feel of the road.',
  'Hold the right mouse button and move to look around the car.',
  'Steering assist helps on keys. Turn it off for full control.',
  'Records are kept on this device.',
];

/** How many cars there are, for the start of a sentence. */
export const CAR_COUNT = 'Twenty-three';

/** Short glyph labels for an action, per device. */
const GLYPHS: Record<HintDevice, Partial<Record<InputAction, string>>> = {
  keyboard: { confirm: 'Enter', back: 'Esc', pause: 'Esc', reset: 'R', camera: 'C', mute: 'M', left: '\u2190', right: '\u2192', up: '\u2191', down: '\u2193' },
  gamepad: { confirm: 'A', back: 'B', pause: 'Start', reset: 'View', camera: 'Y', left: '\u25C0', right: '\u25B6', up: '\u25B2', down: '\u25BC' },
  touch: {},
};

export const glyph = (d: HintDevice, a: InputAction): string => GLYPHS[d][a] ?? '';

export interface ControlRow { action: string; keyboard: string; gamepad: string; touch: string }

export const CONTROL_ROWS: readonly ControlRow[] = [
  { action: 'Steer', keyboard: 'Arrows or A and D', gamepad: 'Left stick or D-pad', touch: 'Left thumb, hold or slide' },
  { action: 'Accelerate', keyboard: 'Up or W', gamepad: 'Right trigger', touch: 'Right pedal' },
  { action: 'Brake and reverse', keyboard: 'Down or S', gamepad: 'Left trigger', touch: 'Brake pedal' },
  { action: 'Drift', keyboard: 'Space', gamepad: 'A', touch: 'Drift' },
  { action: 'Boost', keyboard: 'Shift', gamepad: 'X or RB', touch: 'Boost' },
  { action: 'Reset car', keyboard: 'R', gamepad: 'View', touch: 'Reset button' },
  { action: 'Camera', keyboard: 'C', gamepad: 'Y', touch: 'Camera button' },
  { action: 'Look around', keyboard: 'Hold right mouse button and move', gamepad: 'Right stick', touch: '' },
  { action: 'Pause', keyboard: 'Esc or P', gamepad: 'Start', touch: 'Pause button' },
  { action: 'Mute', keyboard: 'M', gamepad: '', touch: '' },
];

export const RACE_HINTS: Record<HintDevice, readonly [string, string][]> = {
  keyboard: [['W A S D', 'Drive'], ['Space', 'Drift'], ['Shift', 'Boost'], ['R', 'Reset'], ['C', 'Camera'], ['Right mouse', 'Look'], ['Esc', 'Pause']],
  gamepad: [['RT', 'Accelerate'], ['LT', 'Brake'], ['A', 'Drift'], ['X', 'Boost'], ['Y', 'Camera'], ['Right stick', 'Look'], ['Start', 'Pause']],
  touch: [],
};

export const PRESS_TO_START: Record<HintDevice, string> = {
  keyboard: 'Press any key',
  gamepad: 'Press A',
  touch: 'Tap to start',
};

export const RESET_HINT: Record<HintDevice, string> = {
  keyboard: 'Stuck? Press R to reset',
  gamepad: 'Stuck? Press View to reset',
  touch: 'Stuck? Tap reset, top right',
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', extreme: 'Extreme' };

export const RANK_LABEL: Record<'position' | 'score' | 'time', string> = {
  position: 'Ranked by finishing position',
  score: 'Ranked by drift points',
  time: 'Ranked by lap time',
};

export interface Credit { title: string; author: string; licence: string; url: string }

export const BUILT_IN_CREDITS: readonly Credit[] = [
  { title: 'Big Shoulders Display typeface', author: 'The Big Shoulders Project Authors', licence: 'SIL Open Font License 1.1', url: 'https://github.com/xotypeco/big_shoulders' },
  { title: 'Geist and Geist Mono typefaces', author: 'The Geist Project Authors', licence: 'SIL Open Font License 1.1', url: 'https://github.com/vercel/geist-font' },
  { title: 'three.js', author: 'three.js authors', licence: 'MIT', url: 'https://threejs.org' },
];
