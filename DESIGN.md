# Dragon Pass: design

One circuit, done properly. A lakeside mountain road at golden hour, under a snow-capped volcano.

## Reading of the brief

"A sports car and the dragon, all that" was dictated. It could mean drag racing, drifting, or an actual dragon.
The design serves all three: drifting charges a boost ("dragon breath"), the grid launch and slipstream reward
straight-line racing, and a dragon is the landmark of the circuit (a carved dragon guards the tunnel, and a
paper-lantern dragon flies above the lake).

## Art direction

- Time: the last hour of sun. Warm low key light, cool blue shadow, haze that separates each ridge.
- Palette: vermilion, maple red, blossom pink, deep pine, slate roofs, wet-looking asphalt. Interface: ink, paper, vermilion.
- Place: an invented Japanese-inspired mountain circuit. No real place names, car makers or logos.
- Materials: physically based throughout, scanned textures, one sun, image-based sky light.

## The lap (3.34 km, clockwise)

| Distance | Zone | What you see |
|---|---|---|
| 0-600 m | Lakeside | Pit building, grandstand, gantry; lake, water gate and volcano to the left |
| 600-1170 m | Maples | Climbing esses through red maples, stone lanterns, timber fences |
| 1170-1610 m | Shrine | Hairpin around a five-storey pagoda and a row of vermilion gates |
| 1610-2040 m | Cliff | Rock wall on the right, guard rail and the whole valley on the left |
| 2040-2240 m | Tunnel | Entered through the dragon's mouth, lit by lamps |
| 2280-2460 m | Bridge | Vermilion arch bridge over a gorge and waterfall |
| 2460-2870 m | Village | Tiled roofs, paper lanterns, power lines, tight chicane |
| 2870-3190 m | Sakura | Cherry avenue and the last long right-hander back to the lake |

## Architecture

`src/core` track, maths, types. `src/sim` fixed-step vehicle physics, AI and race rules: no three.js, no DOM, runs in Node.
`src/render` three.js world, cars, effects and post-processing. `src/audio` Web Audio. `src/ui` DOM screens and HUD.
`src/input` keyboard, gamepad and touch. `src/main.ts` wires them together.

The road is analytic. Physics uses lap distance and lateral offset, so cars cannot fall through the world
or tunnel through a barrier: the barrier is a limit on lateral offset, not a mesh.

---

# Expansion: six cars, five places, seven modes

The first version was one car on one road. This section is the contract for everything after it. Where it disagrees with the text above, this section wins.

## What the player gets

- **Cars** (`src/core/cars.ts`): sports, drift, vintage, rally, monster truck, formula. Each has its own model, handling, engine voice and eight finishes.
- **Places** (`src/core/modes.ts`): Dragon Pass (mountain, golden hour), Neon Docks (wet container port, midnight), Suzaku Ring (Grand Prix circuit, noon), Red Mesa (desert dirt stage, late afternoon), Oni Dome (clay stadium, floodlights).
- **Modes**: street race, drift attack (solo, medals), drift battle (points against rivals), monster race, cross-country, Grand Prix, time trial. A mode lists the maps, cars, laps and rival counts it allows; the interface only ever offers those, and `fitMode` repairs anything else.

## Shared state

- `CarState.car` says which car it is; geometry comes from `CARS[id].shape`, colours from `CARS[id].colours`.
- `CarState.score`, `.chain` (points, multiplier, hold, angle) and `.smashed` drive the drift and monster displays.
- Surfaces: `road`, `kerb`, `verge`, `dirt`, `gravel`, `air`.
- New events: `drift` (chain banked or lost), `smash`, `jump`.
- The save is version 2: records per mode, map and car.

## Car mesh files

`public/assets/cars/<id>.glb`, metres, faces -z, origin on the ground midway between the axles, meshopt-compressed and quantised, at most about 1.5 MB each. Parts are looked up by node name:

| Part | Meaning |
|---|---|
| `body0`, `body1`, `body2` | shell, detail levels near to far |
| `glass0`, `glass1` | windows, optional |
| `rim0`, `rim1`, `rim2`, `tyre0`, `tyre2` | front wheel centred on its hub, outer face towards +x |
| `rrim0`…, `rtyre0`, `rtyre2` | rear wheel, only if it differs from the front |
| `caliper0` | optional |
| `axleF0`, `axleR0` | live axles that rise and tilt with the wheels, origin at hub height in the middle, monster truck |

Vertex data: `COLOR_0` linear base colour times baked occlusion, `_MAT` = kind / 8, roughness, metalness, occlusion. Cars with drawn detail (lamps, grilles, dashboards) may add `TEXCOORD_0` and one webp atlas.

## Drawing budget

On integrated graphics (Intel UHD, 1280x720, low) every map aims for 16.7 ms and must stay under 33 ms. Extra maps and cars are fetched only when chosen.

## Interface: the race programme

The menus are a printed race-day programme laid over the running game: bone paper, black ink, one accent colour per place, big condensed numerals, ruled tables. No glass, glow or gradients. A sheet slides in from the left (from the bottom on an upright phone) and the car stays in view beside it.

- Every choice shows a picture taken from the game itself, so `tools/thumbs.mts` must be run again when a car or place changes.
- Mouse, keys, gamepad and touch all reach everything. Pointing at a card previews it, leaving the row returns to the chosen one, and a mouse that is not moving never takes the focus.

## Light and picture

- Each car has a soft contact shade that follows its wheels, besides the sun's shadow, so it sits on the ground in shade and at night as well.
- Ground patterns come from noise read out of a small half-float lattice texture, not computed per pixel; that is what makes integrated graphics keep up.
- A material must never output a value that is not a number: glow would spread one such pixel over the whole screen. `pow` needs a base that cannot dip below zero, `normalize` a vector that cannot be zero. The glow pass ignores broken pixels, and `tools/broken-pixels.mts` looks for them round every map.
