/**
 * The garage. Everything the picture, the sound and the interface need to know about a
 * car lives here; how it drives is in src/sim/specs*.ts. All names are invented.
 */

import { CAR_SHAPES, type CarShape } from './car-shapes.ts';

export type CarId =
  | 'sports' | 'drift' | 'vintage' | 'rally' | 'monster' | 'formula'
  | 'gt3' | 'coupe' | 'hatch' | 'buggy' | 'van' | 'fv10' | 'fv8' | 'fground' | 'f67'
  | 'hyper' | 'trackcar' | 'proto' | 'electric' | 'wedge' | 'longtail' | 'tuner' | 'muscle';
export type EngineVoiceId =
  | 'v10' | 'turbo4' | 'v8' | 'rallyTurbo' | 'bigV8' | 'hybridV6'
  | 'raceV10' | 'six' | 'hatchTurbo' | 'flat4' | 'vanV8' | 'screamV10' | 'screamV8' | 'groundV6' | 'v12'
  | 'quadV12' | 'protoV6' | 'motor' | 'lagV8' | 'flat12' | 'turboSix' | 'blownV8' | 'trackV12';
/** What a car is among others: it groups the garage and picks sensible rivals. */
export type CarClass = 'Hyper' | 'Sports' | 'Street' | 'Rally' | 'Monster' | 'Formula';
export const CAR_CLASSES: readonly CarClass[] = ['Sports', 'Hyper', 'Street', 'Rally', 'Monster', 'Formula'];

export type { CarShape } from './car-shapes.ts';

export interface CarStats { /** All 0..1, for the bars in the garage. */ readonly speed: number; readonly launch: number; readonly grip: number; readonly drift: number; readonly offroad: number }

export interface CarDef {
  readonly id: CarId; readonly class: CarClass; readonly name: string; readonly kind: string; readonly year: string;
  readonly blurb: string;
  readonly shape: CarShape; readonly stats: CarStats;
  readonly engine: string; readonly power: string; readonly weight: string; readonly drive: 'RWD' | 'AWD';
  readonly voice: EngineVoiceId;
  readonly idleRpm: number; readonly redlineRpm: number; readonly gears: number;
  /** m/s, on a long straight without boost. */
  readonly topSpeed: number;
  readonly colours: readonly CarColour[];
}
export interface CarColour { readonly name: string; readonly body: string; readonly accent: string; readonly metallic: number }

const c = (name: string, body: string, accent: string, metallic: number): CarColour => ({ name, body, accent, metallic });

/** Eight finishes per car, so a full grid of one model never repeats a colour. */
const SPORTS = [c('Ember', '#c8140a', '#111214', 0.75), c('Butter', '#f2a900', '#141414', 0.45), c('Snow', '#e9ecee', '#16181b', 0.3), c('Lake', '#0b4fc4', '#0e1116', 0.8), c('Moss', '#0d5c3a', '#13150f', 0.75), c('Ink', '#15171c', '#a7631c', 0.85), c('Violet', '#4a1a8c', '#111016', 0.85), c('Tangerine', '#ef4e0a', '#121212', 0.6)];
const DRIFT = [c('Panda', '#eef0ee', '#101113', 0.1), c('Midnight', '#0c1222', '#c9ccd2', 0.8), c('Signal', '#d31710', '#101010', 0.4), c('Lime', '#8cc51b', '#111111', 0.35), c('Peach', '#f08a6c', '#f4efe6', 0.2), c('Sky', '#5aa9d6', '#f2f2ee', 0.35), c('Grape', '#5b2a86', '#e6e1ee', 0.7), c('Mustard', '#d79a12', '#17130c', 0.2)];
const VINTAGE = [c('Bottle', '#123d2a', '#c9b98a', 0.55), c('Oxblood', '#5d0f12', '#d6c49a', 0.55), c('Cream', '#e6dcc0', '#3a1712', 0.1), c('Navy', '#12213f', '#cfc3a0', 0.55), c('Black', '#0e0e10', '#b08a3e', 0.4), c('Copper', '#8f4a22', '#1a1210', 0.8), c('Dove', '#8f979c', '#241d1a', 0.5), c('Plum', '#3d1430', '#d5c6a6', 0.6)];
const RALLY = [c('Works', '#f1f2ef', '#1539c4', 0.1), c('Hazard', '#f3b900', '#141414', 0.1), c('Alpine', '#1f63c9', '#f0f0ec', 0.45), c('Flare', '#dc2a12', '#f3f1ea', 0.15), c('Forest', '#1d5a39', '#f0d23a', 0.3), c('Asphalt', '#3a3f45', '#ff5a14', 0.5), c('Mint', '#8fd0b7', '#17211e', 0.1), c('Rose', '#c93265', '#f4f0ee', 0.3)];
const MONSTER = [c('Hellfire', '#c81e0c', '#f4a51c', 0.55), c('Toxic', '#6fc417', '#131a0d', 0.5), c('Thunder', '#143fd0', '#f2f4f8', 0.7), c('Bruiser', '#121316', '#d32313', 0.6), c('Ultra', '#5a1fb0', '#79f03c', 0.75), c('Dozer', '#f0a400', '#141414', 0.2), c('Bone', '#e8e3d6', '#a01810', 0.1), c('Lagoon', '#069a9a', '#0e1717', 0.65)];
const FORMULA = [c('Vermilion', '#d3170c', '#0e0f11', 0.35), c('Papaya', '#ff7a0a', '#0f2a4a', 0.2), c('Silver', '#b9c0c6', '#07110f', 0.9), c('Racing green', '#08493a', '#d9e64a', 0.5), c('Cobalt', '#0c2fbd', '#e9102a', 0.4), c('Bubble', '#f07ab4', '#10141c', 0.2), c('Ivory', '#eeeade', '#c5161c', 0.1), c('Carbon', '#15161a', '#ffcb1f', 0.5)];
const GT3 = [c('Shu', '#b51020', '#f2f2ee', 0.35), c('Glacier', '#dfe6ea', '#0f5fd0', 0.35), c('Wasp', '#f4c400', '#121316', 0.2), c('Harbour', '#0a3a78', '#ff7a1a', 0.55), c('Jade', '#0f8f6a', '#f3f1e8', 0.45), c('Night shift', '#17181c', '#e01f3a', 0.55), c('Sakura', '#ee8fb2', '#20232a', 0.25), c('Steel', '#8d969d', '#c8f03c', 0.85)];
const COUPE = [c('Persimmon', '#d9480f', '#1a1512', 0.35), c('Champagne', '#c9b48a', '#2a1d17', 0.7), c('Pine', '#1f4a36', '#d9cba5', 0.5), c('Pearl', '#ece8dd', '#5a1a16', 0.25), c('Ginza blue', '#1c4f8f', '#e6e0d0', 0.6), c('Burgundy', '#5a1020', '#cbb78c', 0.55), c('Olive', '#6b6a2f', '#1b1a14', 0.3), c('Gunmetal', '#3c4247', '#c9a24a', 0.75)];
const HATCH = [c('Kitsune', '#d2571a', '#f4f1e8', 0.25), c('Paper', '#f0efe9', '#c2201a', 0.15), c('Garnet', '#8e1220', '#141416', 0.55), c('Petrol', '#0f4a5a', '#e9d9a8', 0.6), c('Lemon', '#ecd21e', '#17181a', 0.15), c('Coal', '#1b1d20', '#d8a63a', 0.5), c('Lilac', '#a68fc9', '#22202a', 0.35), c('Meadow', '#3f8a3a', '#f0efe6', 0.35)];
const BUGGY = [c('Dune', '#d8a24a', '#1b1b1d', 0.2), c('Cactus', '#4f8f3e', '#f2e6c4', 0.2), c('Coral', '#ee5a43', '#f6efe0', 0.15), c('Turquoise', '#1aa6a6', '#2a1c12', 0.25), c('Chalk', '#ece6d8', '#d2401a', 0.1), c('Scorpion', '#1a1a1c', '#f2c21a', 0.35), c('Sunset', '#f0761c', '#3a1150', 0.25), c('Midday', '#2c6fd0', '#f4f0e4', 0.35)];
const VAN = [c('Daruma', '#c4141c', '#f2e2b8', 0.3), c('Bamboo', '#6f9a34', '#f2efe0', 0.25), c('Festival', '#1c3fa8', '#f2b81e', 0.45), c('Rice', '#efeadd', '#b3141c', 0.1), c('Tanuki', '#6a4426', '#ecd6a4', 0.35), c('Lacquer', '#121215', '#c9a13c', 0.55), c('Mochi', '#f2a7c0', '#3a1a24', 0.15), c('Bath house', '#0f7f86', '#f4ead0', 0.35)];
const FV10 = [c('Thunder', '#f2c400', '#0c1a4a', 0.25), c('Crimson', '#c30f1c', '#f2f2f0', 0.35), c('Mercury', '#aeb7be', '#101216', 0.9), c('Ocean', '#0a2f8f', '#f0f2f4', 0.45), c('Lagoon', '#009a8a', '#101416', 0.35), c('Ivory', '#f0ede4', '#0f6fd0', 0.1), c('Tangerine', '#f26a0c', '#111214', 0.2), c('Obsidian', '#141519', '#d6b25a', 0.5)];
const FV8 = [c('Frost', '#e8eef1', '#0a56c4', 0.2), c('Rosso', '#d0141a', '#f4f4f2', 0.3), c('Sparrow', '#7a4a22', '#f2e4c4', 0.45), c('Marlin', '#0b2350', '#f2c21a', 0.5), c('Mint', '#7fd0b0', '#14201c', 0.2), c('Graphite', '#33383d', '#ff5a1a', 0.6), c('Orchid', '#8a2aa8', '#f0ecf4', 0.45), c('Citrus', '#c8dc1e', '#14160f', 0.2)];
const FGROUND = [c('Hayate red', '#c8101e', '#0c0d10', 0.35), c('Storm', '#1a2a6c', '#ff2a3c', 0.55), c('Teal', '#00a69a', '#0c1012', 0.45), c('Sunrise', '#ff6f0a', '#0d1420', 0.2), c('Titanium', '#9aa2a8', '#d8101c', 0.9), c('Emerald', '#0a5a3c', '#e0f03a', 0.5), c('Blossom', '#f39ac0', '#1236a0', 0.2), c('Void', '#101116', '#37d0f0', 0.55)];
const F67 = [c('Swallow', '#12284e', '#e8dcc0', 0.3), c('Racing green', '#0f3d26', '#e6c84a', 0.3), c('Blood', '#a00f14', '#e8e0cc', 0.3), c('Ivory', '#ece4cc', '#b01818', 0.05), c('Quicksilver', '#a9aeb0', '#20242a', 0.85), c('Sky', '#5f9fcc', '#f0e8d4', 0.2), c('Sand', '#c9a468', '#2a1c14', 0.2), c('Burnt orange', '#c4521a', '#14110e', 0.25)];
const HYPER = [c('Storm front', '#1d2c4c', '#c9a15a', 0.8), c('Magma', '#b3200e', '#15120f', 0.7), c('Moonstone', '#cfd4d6', '#1a1c20', 0.75), c('Kelp', '#17443a', '#d08a4a', 0.75), c('Blackout', '#0d0e11', '#5f6fe0', 0.6), c('Saffron', '#e59a10', '#17130d', 0.6), c('Amethyst', '#5a2f8e', '#d9d3e4', 0.8), c('Glacier', '#7fb4cf', '#10151a', 0.7)];
const TRACKCAR = [c('Mantis', '#7fc21a', '#111411', 0.35), c('Bare carbon', '#1b1c1f', '#e8361c', 0.45), c('Marigold', '#f2a20a', '#121317', 0.25), c('Polar', '#eceeed', '#1f6fd6', 0.2), c('Cherry', '#b80f22', '#f0ece2', 0.45), c('Lagoon', '#0c8f96', '#f2c33a', 0.45), c('Mulberry', '#7a1b56', '#e9dfe6', 0.5), c('Harrier', '#6e767c', '#f0e53a', 0.8)];
const PROTO = [c('Tengu red', '#c4161b', '#f3efe4', 0.25), c('North sea', '#12386e', '#f58a1c', 0.35), c('Paper lantern', '#f2ecdc', '#c42a1c', 0.1), c('Pit wall', '#23262b', '#39d0b0', 0.4), c('Canary', '#f2cc10', '#17233a', 0.15), c('Fir', '#0e4a33', '#e8ddb8', 0.3), c('Cloud', '#a9c6d8', '#d9361a', 0.2), c('Dusk', '#4b2a6e', '#f5b429', 0.4)];
const ELECTRIC = [c('Arc white', '#e4eaec', '#1a2026', 0.45), c('Ion', '#0f6f8c', '#8ff0ff', 0.75), c('Graphene', '#24282c', '#54e0c0', 0.75), c('Copper wire', '#a4552c', '#1a1512', 0.85), c('Aurora', '#1c7a5a', '#0f1413', 0.75), c('Static', '#8c9299', '#f04a2a', 0.85), c('Ultraviolet', '#3c22a0', '#b9a8ff', 0.75), c('Pulse', '#c21846', '#15161a', 0.65)];
const WEDGE = [c('Poster red', '#cc1410', '#141414', 0.15), c('Bank note', '#e9e7e0', '#1a1a1a', 0.1), c('Neon coast', '#e63f86', '#20122a', 0.25), c('Midnight drive', '#11131d', '#c8ccd4', 0.45), c('Lemon', '#f0cc14', '#151515', 0.1), c('Cobalt', '#1443b8', '#e6e6e6', 0.4), c('Bronze', '#7c5a34', '#1a1410', 0.8), c('Palm', '#128066', '#f0ece0', 0.3)];
const LONGTAIL = [c('Swan', '#efece2', '#b5211b', 0.05), c('Powder', '#8fc0dc', '#f0641c', 0.05), c('Vermouth', '#a3141a', '#f0ead8', 0.1), c('Silver birch', '#b4b9ba', '#1d3f7a', 0.75), c('Paddock', '#174a30', '#e9c23c', 0.15), c('Apricot', '#ee8a34', '#1c2c4a', 0.05), c('Night stint', '#1a2036', '#e8e2d0', 0.25), c('Ochre', '#c9962a', '#22190f', 0.1)];
const TUNER = [c('Gunpowder', '#3d4249', '#d8332a', 0.75), c('Harbour lights', '#1650b4', '#dfe3e6', 0.7), c('Bone china', '#eceae2', '#17181b', 0.15), c('Plum wine', '#4a1c50', '#c9a24a', 0.75), c('Chilli', '#c81e12', '#131315', 0.35), c('Wasabi', '#8fae3a', '#16180f', 0.4), c('Late shift', '#101217', '#38c8f0', 0.6), c('Yuzu', '#f0be0e', '#141414', 0.3)];
const MUSCLE = [c('Oni orange', '#e2500c', '#121212', 0.25), c('Asphalt', '#17181a', '#d9d4c8', 0.35), c('Aubergine', '#5b1f7a', '#f0ece4', 0.5), c('Billiard', '#1c5a34', '#e8e2d0', 0.4), c('Butcher', '#a5120f', '#f2efe6', 0.3), c('Big sky', '#2f7fc4', '#111417', 0.4), c('Banana', '#eec21c', '#141414', 0.1), c('Pewter', '#80858a', '#a31a14', 0.8)];

export const CARS: Readonly<Record<CarId, CarDef>> = {
  sports: {
    id: 'sports', class: 'Sports', name: 'Ryu GT', kind: 'Sports car', year: 'Now', blurb: 'Mid-engined, wide and glued down. The one to learn on.',
    shape: CAR_SHAPES.sports,
    stats: { speed: 0.72, launch: 0.86, grip: 0.84, drift: 0.55, offroad: 0.2 }, engine: '5.2 litre V10', power: '640 hp', weight: '1,300 kg', drive: 'RWD', voice: 'v10', idleRpm: 950, redlineRpm: 8600, gears: 6, topSpeed: 82, colours: SPORTS,
  },
  drift: {
    id: 'drift', class: 'Street', name: 'Tofu 86', kind: 'Drift car', year: '1986', blurb: 'Light, tail-happy and easy to catch. Built for going sideways.',
    shape: CAR_SHAPES.drift,
    stats: { speed: 0.59, launch: 0.62, grip: 0.5, drift: 1, offroad: 0.3 }, engine: '1.6 litre turbo four', power: '340 hp', weight: '980 kg', drive: 'RWD', voice: 'turbo4', idleRpm: 1000, redlineRpm: 8800, gears: 5, topSpeed: 67, colours: DRIFT,
  },
  vintage: {
    id: 'vintage', class: 'Street', name: 'Coppa 33', kind: 'Vintage hot rod', year: '1933', blurb: 'Whitewalls, chrome and a V8 with far more power than brakes.',
    shape: CAR_SHAPES.vintage,
    stats: { speed: 0.57, launch: 0.74, grip: 0.36, drift: 0.78, offroad: 0.34 }, engine: '5.7 litre V8', power: '420 hp', weight: '1,120 kg', drive: 'RWD', voice: 'v8', idleRpm: 720, redlineRpm: 6400, gears: 4, topSpeed: 65, colours: VINTAGE,
  },
  rally: {
    id: 'rally', class: 'Rally', name: 'Yama B4', kind: 'Rally car', year: '1983', blurb: 'Short, turbocharged and driving all four wheels. Happiest in the dirt.',
    shape: CAR_SHAPES.rally,
    stats: { speed: 0.6, launch: 0.88, grip: 0.66, drift: 0.7, offroad: 0.95 }, engine: '2.1 litre turbo V6', power: '460 hp', weight: '1,050 kg', drive: 'AWD', voice: 'rallyTurbo', idleRpm: 1100, redlineRpm: 8200, gears: 6, topSpeed: 68, colours: RALLY,
  },
  monster: {
    id: 'monster', class: 'Monster', name: 'Oni Crusher', kind: 'Monster truck', year: 'Always', blurb: 'Four and a half tonnes on tyres as tall as you. Aim at things.',
    shape: CAR_SHAPES.monster,
    stats: { speed: 0.35, launch: 0.8, grip: 0.4, drift: 0.6, offroad: 1 }, engine: '9.4 litre supercharged V8', power: '1,500 hp', weight: '4,500 kg', drive: 'AWD', voice: 'bigV8', idleRpm: 850, redlineRpm: 7200, gears: 3, topSpeed: 40, colours: MONSTER,
  },
  formula: {
    id: 'formula', class: 'Formula', name: 'Hayate 01', kind: 'Formula car', year: 'Now', blurb: 'Nothing here is for comfort. The faster it goes, the harder it sticks.',
    shape: CAR_SHAPES.formula,
    stats: { speed: 0.83, launch: 1, grip: 1, drift: 0.12, offroad: 0.02 }, engine: '1.6 litre hybrid V6', power: '1,000 hp', weight: '800 kg', drive: 'RWD', voice: 'hybridV6', idleRpm: 4000, redlineRpm: 13500, gears: 8, topSpeed: 94, colours: FORMULA,
  },
  gt3: {
    id: 'gt3', class: 'Sports', name: 'Ryu GT Works', kind: 'GT race car', year: 'Now', blurb: 'The Ryu GT with a cage and a big wing. Ordinary at walking pace, glued down at speed.',
    shape: CAR_SHAPES.gt3,
    stats: { speed: 0.68, launch: 0.8, grip: 0.93, drift: 0.3, offroad: 0.08 }, engine: '5.2 litre racing V10', power: '590 hp', weight: '1,250 kg', drive: 'RWD', voice: 'raceV10', idleRpm: 1300, redlineRpm: 8900, gears: 6, topSpeed: 77, colours: GT3,
  },
  coupe: {
    id: 'coupe', class: 'Street', name: 'Ginza 70', kind: 'Grand tourer', year: '1970', blurb: 'Long bonnet, soft springs, straight six. It leans, it slides, it forgives.',
    shape: CAR_SHAPES.coupe,
    stats: { speed: 0.58, launch: 0.58, grip: 0.42, drift: 0.88, offroad: 0.32 }, engine: '2.8 litre straight six', power: '320 hp', weight: '1,080 kg', drive: 'RWD', voice: 'six', idleRpm: 850, redlineRpm: 7600, gears: 5, topSpeed: 66, colours: COUPE,
  },
  hatch: {
    id: 'hatch', class: 'Rally', name: 'Kitsune 89', kind: 'Turbo hatchback', year: '1989', blurb: 'A shopping car with a turbo and four driven wheels. Tidy on tarmac, fearless on dirt.',
    shape: CAR_SHAPES.hatch,
    stats: { speed: 0.56, launch: 0.8, grip: 0.65, drift: 0.42, offroad: 0.86 }, engine: '2.0 litre turbo four', power: '370 hp', weight: '1,150 kg', drive: 'AWD', voice: 'hatchTurbo', idleRpm: 950, redlineRpm: 7800, gears: 5, topSpeed: 64, colours: HATCH,
  },
  buggy: {
    id: 'buggy', class: 'Rally', name: 'Suna Runner', kind: 'Desert buggy', year: '1974', blurb: 'Tubes, big tyres and an air-cooled four. Weighs nothing and lands soft.',
    shape: CAR_SHAPES.buggy,
    stats: { speed: 0.49, launch: 0.66, grip: 0.38, drift: 0.82, offroad: 0.98 }, engine: '2.3 litre flat four', power: '260 hp', weight: '720 kg', drive: 'RWD', voice: 'flat4', idleRpm: 900, redlineRpm: 7000, gears: 4, topSpeed: 56, colours: BUGGY,
  },
  van: {
    id: 'van', class: 'Monster', name: 'Daruma Van', kind: 'Monster van', year: '1968', blurb: 'A delivery van on stilts. Slower and lazier than the Oni Crusher, and it knocks over just as much.',
    shape: CAR_SHAPES.van,
    stats: { speed: 0.34, launch: 0.66, grip: 0.34, drift: 0.66, offroad: 0.97 }, engine: '8.2 litre V8', power: '1,250 hp', weight: '5,000 kg', drive: 'AWD', voice: 'vanV8', idleRpm: 700, redlineRpm: 6000, gears: 3, topSpeed: 39, colours: VAN,
  },
  fv10: {
    id: 'fv10', class: 'Formula', name: 'Raijin V10', kind: 'Formula car', year: '2000', blurb: 'No halo, no hybrid, ten cylinders at 19,000 revs. Less grip than the new ones and more nerve.',
    shape: CAR_SHAPES.fv10,
    stats: { speed: 0.84, launch: 0.96, grip: 0.9, drift: 0.24, offroad: 0.02 }, engine: '3.0 litre V10', power: '900 hp', weight: '680 kg', drive: 'RWD', voice: 'screamV10', idleRpm: 5000, redlineRpm: 19000, gears: 7, topSpeed: 96, colours: FV10,
  },
  fv8: {
    id: 'fv8', class: 'Formula', name: 'Suzume V8', kind: 'Formula car', year: '2008', blurb: 'The last of the small screamers. Quicker to turn than the Hayate, calmer than the Raijin.',
    shape: CAR_SHAPES.fv8,
    stats: { speed: 0.81, launch: 0.96, grip: 0.95, drift: 0.18, offroad: 0.02 }, engine: '2.4 litre V8', power: '800 hp', weight: '700 kg', drive: 'RWD', voice: 'screamV8', idleRpm: 4500, redlineRpm: 18000, gears: 7, topSpeed: 92, colours: FV8,
  },
  fground: {
    id: 'fground', class: 'Formula', name: 'Hayate 02', kind: 'Formula car', year: 'Next season', blurb: 'The floor does the work. Nothing corners harder, as long as the air in front is clean.',
    shape: CAR_SHAPES.fground,
    stats: { speed: 0.81, launch: 0.97, grip: 1, drift: 0.08, offroad: 0.01 }, engine: '1.6 litre hybrid V6', power: '1,000 hp', weight: '810 kg', drive: 'RWD', voice: 'groundV6', idleRpm: 3800, redlineRpm: 12500, gears: 8, topSpeed: 92, colours: FGROUND,
  },
  f67: {
    id: 'f67', class: 'Formula', name: 'Tsubame 67', kind: 'Grand prix car', year: '1967', blurb: 'A cigar with a V12 in it. No wings and no belts. Steer it with your right foot.',
    shape: CAR_SHAPES.f67,
    stats: { speed: 0.64, launch: 0.76, grip: 0.36, drift: 0.86, offroad: 0.12 }, engine: '3.0 litre V12', power: '410 hp', weight: '560 kg', drive: 'RWD', voice: 'v12', idleRpm: 1500, redlineRpm: 10500, gears: 5, topSpeed: 73, colours: F67,
  },
  hyper: {
    id: 'hyper', class: 'Hyper', name: 'Raiden X', kind: 'Hypercar', year: 'Now', blurb: 'Four turbos, twelve cylinders, a motor at each end. The horizon gets here early.',
    shape: CAR_SHAPES.hyper,
    stats: { speed: 0.96, launch: 0.99, grip: 0.9, drift: 0.3, offroad: 0.1 }, engine: '7.0 litre hybrid V12', power: '1,600 hp', weight: '1,650 kg', drive: 'AWD', voice: 'quadV12', idleRpm: 900, redlineRpm: 8200, gears: 7, topSpeed: 109.7, colours: HYPER,
  },
  trackcar: {
    id: 'trackcar', class: 'Hyper', name: 'Kamikiri R', kind: 'Track car', year: 'Now', blurb: 'No radio, no number plate, no silencers. The air holds it down and the V12 does the shouting.',
    shape: CAR_SHAPES.trackcar,
    stats: { speed: 0.88, launch: 0.94, grip: 0.97, drift: 0.14, offroad: 0.03 }, engine: '6.5 litre V12', power: '1,130 hp', weight: '1,000 kg', drive: 'RWD', voice: 'trackV12', idleRpm: 1900, redlineRpm: 11000, gears: 7, topSpeed: 100, colours: TRACKCAR,
  },
  proto: {
    id: 'proto', class: 'Hyper', name: 'Tengu 9', kind: 'Endurance prototype', year: 'This season', blurb: 'Built to run flat out for a day and a night. A few laps will not trouble it.',
    shape: CAR_SHAPES.proto,
    stats: { speed: 0.84, launch: 0.86, grip: 0.96, drift: 0.16, offroad: 0.03 }, engine: '3.2 litre hybrid V6', power: '680 hp', weight: '960 kg', drive: 'RWD', voice: 'protoV6', idleRpm: 1700, redlineRpm: 9000, gears: 7, topSpeed: 95.8, colours: PROTO,
  },
  electric: {
    id: 'electric', class: 'Hyper', name: 'Denko Zero', kind: 'Electric hypercar', year: 'Now', blurb: 'One gear and four motors. It has left before you hear anything.',
    shape: CAR_SHAPES.electric,
    stats: { speed: 1, launch: 1, grip: 0.86, drift: 0.26, offroad: 0.12 }, engine: 'Four electric motors', power: '1,900 hp', weight: '2,050 kg', drive: 'AWD', voice: 'motor', idleRpm: 0, redlineRpm: 16500, gears: 1, topSpeed: 113.9, colours: ELECTRIC,
  },
  wedge: {
    id: 'wedge', class: 'Sports', name: 'Akatsuki 87', kind: 'Eighties supercar', year: '1987', blurb: 'It hung on every bedroom wall. Count to one, then the turbos arrive together.',
    shape: CAR_SHAPES.wedge,
    stats: { speed: 0.79, launch: 0.74, grip: 0.7, drift: 0.64, offroad: 0.14 }, engine: '3.4 litre twin turbo V8', power: '620 hp', weight: '1,180 kg', drive: 'RWD', voice: 'lagV8', idleRpm: 950, redlineRpm: 7600, gears: 5, topSpeed: 90.3, colours: WEDGE,
  },
  longtail: {
    id: 'longtail', class: 'Sports', name: 'Hakucho 71', kind: 'Endurance racer', year: '1971', blurb: 'Shaped for one long straight. Near the end of it, the steering is mostly a suggestion.',
    shape: CAR_SHAPES.longtail,
    stats: { speed: 0.94, launch: 0.8, grip: 0.62, drift: 0.56, offroad: 0.06 }, engine: '5.0 litre flat twelve', power: '630 hp', weight: '840 kg', drive: 'RWD', voice: 'flat12', idleRpm: 1200, redlineRpm: 8700, gears: 5, topSpeed: 106.9, colours: LONGTAIL,
  },
  tuner: {
    id: 'tuner', class: 'Street', name: 'Kurogane R', kind: 'Tuner coupe', year: '1999', blurb: 'Riveted arches, one enormous turbo. Nothing, nothing, then everything.',
    shape: CAR_SHAPES.tuner,
    stats: { speed: 0.77, launch: 0.88, grip: 0.74, drift: 0.72, offroad: 0.34 }, engine: '2.8 litre turbo straight six', power: '900 hp', weight: '1,480 kg', drive: 'AWD', voice: 'turboSix', idleRpm: 950, redlineRpm: 8500, gears: 6, topSpeed: 87.5, colours: TUNER,
  },
  muscle: {
    id: 'muscle', class: 'Street', name: 'Oni 69', kind: 'Muscle car', year: '1969', blurb: 'The blower comes through the bonnet because it would not fit. Rear tyres sold by the dozen.',
    shape: CAR_SHAPES.muscle,
    stats: { speed: 0.73, launch: 0.8, grip: 0.44, drift: 0.94, offroad: 0.26 }, engine: '7.0 litre supercharged V8', power: '1,000 hp', weight: '1,620 kg', drive: 'RWD', voice: 'blownV8', idleRpm: 800, redlineRpm: 7000, gears: 4, topSpeed: 83.3, colours: MUSCLE,
  },
};
/** Ghosts and rooms store the position in this list. Only ever add to the end. */
export const CAR_IDS: readonly CarId[] = ['sports', 'drift', 'vintage', 'rally', 'monster', 'formula', 'gt3', 'coupe', 'hatch', 'buggy', 'van', 'fv10', 'fv8', 'fground', 'f67',
  'hyper', 'trackcar', 'proto', 'electric', 'wedge', 'longtail', 'tuner', 'muscle'];
export const COLOURS_PER_CAR = 8;
export const isTruck = (id: CarId): boolean => CARS[id].class === 'Monster';
/** Every car, class by class, in the order the garage shows them. */
export const CARS_BY_CLASS: Readonly<Record<CarClass, readonly CarId[]>> = Object.fromEntries(CAR_CLASSES.map((k) => [k, CAR_IDS.filter((id) => CARS[id].class === k)])) as Record<CarClass, CarId[]>;
/** The same cars, sorted by class. */
export const byClass = (ids: readonly CarId[]): CarId[] => CAR_CLASSES.flatMap((k) => CARS_BY_CLASS[k].filter((id) => ids.includes(id)));
