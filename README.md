# Dragon Pass

**A 3D racing game that runs in a browser tab.** Twenty-three cars, six places, eight ways to race, and a dragon over the lake. Free, no download, no account.

### [▶ Play at race.butterloop.com](https://race.butterloop.com)

[![Two hypercars side by side at sunset under a snow-capped volcano](docs/banner.jpg)](https://race.butterloop.com)

![Racing on Dragon Pass, drifting on Neon Docks and driving through Red Mesa](docs/clip.webp)

## What is in it

- **23 cars** in six classes: sports, hyper, street, rally, monster and formula. Each has its own handling, engine sound, dashboard dial and eight finishes.
- **6 places**: a mountain pass at golden hour, a wet harbour at midnight, a Grand Prix circuit, a red desert, a clay stadium and a drag strip.
- **8 modes**: street race, drift attack, drift battle, monster race, cross-country, Grand Prix, time trial and drag race.
- **Up to seven computer rivals** on four levels, from relaxed to Extreme.
- **Live rooms** for up to six people. Send a link and race on one road.
- **Ghosts and leaderboards.** Race your best lap, a friend's or the leader's. Nobody has to log in.
- **Weather and time of day**, with roads that behave differently when wet or covered in snow.
- **Keyboard, gamepad or touch.** Quality adjusts itself to the graphics chip.

| | |
|---|---|
| ![Neon Docks at night in the rain](docs/docks.jpg) | ![Rally cars in the dust of Red Mesa](docs/mesa.jpg) |
| **Neon Docks**, a wet harbour at midnight | **Red Mesa**, a desert dirt stage |
| ![Formula cars on Suzaku Ring](docs/ring.jpg) | ![A monster truck in Oni Dome](docs/arena.jpg) |
| **Suzaku Ring**, a Grand Prix circuit | **Oni Dome**, a clay stadium |
| ![A muscle car leaving the line at Raven Field](docs/strip.jpg) | ![Dragon Pass in the snow](docs/snow.jpg) |
| **Raven Field**, a quarter mile at night | **Dragon Pass** in the snow |

| The garage | In a race |
|---|---|
| ![Garage with the Raiden X and its figures](docs/garage.jpg) | ![Race display with positions, lap time, map and dial](docs/race.jpg) |

All pictures and the clip are drawn by the game itself.

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer | A / D or arrows | Left stick | Left pads, or tilt |
| Accelerate, brake | W / S or arrows | Right, left trigger | Right pads |
| Drift | Space | A | Drift |
| Boost | Shift | X or RB | Boost |

Drifting, slipstreaming and long jumps fill the boost meter.

## Under the hood

| Part | How |
|---|---|
| Graphics | [three.js](https://threejs.org) with post-processing, four quality steps and automatic resolution |
| Driving | Tyres, suspension, gearbox and collisions written for this game, in fixed steps of 1/120 second |
| Engine sound | No recordings. Engines are synthesised cylinder by cylinder, yours live in an AudioWorklet |
| Cars | Nine of them are modelled entirely in code (`tools/build-cars-*.mjs`) |
| Online | A Cloudflare Worker with D1 for lap times and a Durable Object for each live room |
| Tests | More than 800 automated tests for physics, rules, sound, saves and the server |

## Run it yourself

```
npm install
npm run dev      # http://localhost:5290
npm test
```

Everything except leaderboards and live rooms works without a server. [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) covers the folders, the checks, the server and publishing. [DESIGN.md](DESIGN.md) and [DESIGN-HUD.md](DESIGN-HUD.md) explain the look.

Developed and tested in Chrome on Windows. Reports from phones, Firefox, Safari and gamepads are very welcome: [open an issue](https://github.com/viraj-rgb/butterloop-race/issues).

## Credits and licences

The code is under the [MIT licence](LICENSE). Models, textures, sounds, fonts and libraries by other people keep their own licences.

Several car models are adapted from work by Daniel Zhabotinsky, Eric Chadwick (Darmstadt Graphics Group), Steven Samuel, Jorma Rysky, Dahie, XP_Frost and metallic_roughness under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Textures and skies are from [Poly Haven](https://polyhaven.com), music and effects from OpenGameArt and Freesound (CC0). The full list, with every source and change, is in [CREDITS.md](CREDITS.md) and [CREDITS-audio.md](CREDITS-audio.md).

There are no real car makers, logos or sponsors in the game.

---

More from Butterloop: [Chess](https://github.com/viraj-rgb/butterloop-chess) · [Party games](https://github.com/viraj-rgb/butterloop-play) · [Send](https://github.com/viraj-rgb/butterloop-send) · [butterloop.com](https://butterloop.com)
