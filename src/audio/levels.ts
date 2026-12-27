/** Mix levels, linear gain at full sliders. One place to balance the whole game. */
export const LEVEL = {
  engine: 1.5,
  rival: 0.75,
  squeal: 0.32, tone: 0.05, scrub: 0.3, roar: 0.16, hiss: 0.1, spray: 0.08,
  gravel: 0.42, verge: 0.2, dirtSlide: 0.14, kerb: 0.38, scrape: 0.45, ping: 0.22,
  hum: 0.09, thump: 0.35,
  wind: 0.22, airRush: 0.18, boost: 0.34,
  impact: 0.85, smash: 0.9, land: 0.55, boom: 0.6, creak: 0.22, shift: 0.22, backfire: 0.4, starter: 0.3,
  beep: 0.55, go: 0.5, chime: 0.4, flourish: 0.4, tick: 0.45, drift: 0.3, driftLost: 0.18, mult: 0.12,
  crowd: 0.3, swell: 0.3, horn: 0.22, shipHorn: 0.2, thunder: 0.5,
  dragonRoar: 2.1, dragonGrowl: 1.1, dragonBreath: 1.2, dragonRush: 0.45, dragonWing: 1.2, dragonTorrent: 2.2, dragonEmbers: 0.4, dragonIgnite: 1.7,
  reverb: 0.55,
} as const;

export const MAX_RIVALS = 3;
export const MAX_ONE_SHOTS = 16;
