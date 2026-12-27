# Dragon Pass: development

A 3D racing game for the browser, meant to live at **race.butterloop.com**. Twenty-three cars, six places and eight
ways to race, against up to seven computer rivals on four difficulty levels.

| Cars | Places | Modes |
|---|---|---|
| Sports: Ryu GT, Ryu GT Works, Akatsuki 87, Hakucho 71. Hyper: Raiden X, Kamikiri R, Tengu 9, Denko Zero. Street: Tofu 86, Coppa 33, Ginza 70, Kurogane R, Oni 69. Rally: Yama B4, Kitsune 89, Suna Runner. Monster: Oni Crusher, Daruma Van. Formula: Hayate 01, Raijin V10, Suzume V8, Hayate 02, Tsubame 67 | Dragon Pass, a mountain road at golden hour; Neon Docks, a wet harbour at midnight; Suzaku Ring, a Grand Prix circuit at noon; Red Mesa, a desert dirt stage; Oni Dome, a clay stadium; Raven Field, a drag strip at night | Street race, drift attack, drift battle, monster race, cross-country, Grand Prix, time trial, drag race |

[`DESIGN.md`](../DESIGN.md) explains the art direction, the first circuit, the car file format and the drawing budget.

## Run it

```
npm install
npm run dev        # http://localhost:5290
npm test           # race logic, physics, input, saves, sound
npm run build      # type check, then dist/
npm run preview    # serves dist/ on http://localhost:5291
```

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer | A / D or arrows | Left stick | Left pads, or tilt (Settings) |
| Accelerate, brake | W / S or arrows | Right, left trigger | Right pads |
| Drift | Space | A | Drift |
| Boost | Shift | X or RB | Boost |
| Reset, camera, pause, mute | R, C, Esc, M | View, Y, Start | Top buttons, mute in Settings |

Drifting, slipstreaming and long jumps fill the boost meter. In the drift modes a slide builds a chain of points that is
banked when the car straightens and lost on a hard hit.

## How it is put together

| Folder | What is in it |
|---|---|
| `src/core` | Circuits (`maps/`), cars, modes, terrain heights, shared types, saves. No graphics, so tests can use it. |
| `src/sim` | Tyres, suspension, gearbox, collisions, rivals, laps, places, drift points, crushing. Fixed 120 Hz steps. |
| `src/render` | Everything drawn: cars, land, lighting, effects, cameras, quality tiers. `places/` holds the scenery of each place. |
| `src/audio` | Engine synthesiser (AudioWorklet, one voice per car), effects, ambience, music, mixing. |
| `src/ui`, `src/input` | Menus and race display (design in [`DESIGN-HUD.md`](../DESIGN-HUD.md), test page `dev/hud.html`); keyboard, gamepad and touch. |
| `src/game` | The loop that joins them, race session, automatic quality. |
| `tools` | Scripts that build assets and check the game. |
| `dev` | Test pages, not part of the build. `dev/vite.harness.ts` serves them on port 5295 without hot reload. |

### Quality

"Auto" guesses a tier from the graphics chip, times a few real frames while loading, then trades resolution first and
detail second to hold 60 fps. Measured on an RTX 4070 Laptop at 1920x1080 (whole frame, GPU drained, nine places on the
lap): low 4 ms, medium 6 ms, high 8 ms, ultra 9 ms on average, 12 ms at worst. The low tier with the processor slowed
four times averages 19 ms. On integrated Intel UHD graphics, low tier at 1280x720, frames take 13 to 18 ms on Neon Docks,
14 to 16 ms on Red Mesa, 15 to 19 ms on Suzaku Ring, 12 to 25 ms in Oni Dome and 19 to 29 ms on Dragon Pass.

### Checks that drive the real game

All of them use the installed Chrome through `playwright-core`. Start `npm run preview` first and set `URL`.

```
URL=http://localhost:5291/ node tools/flow.mts <folder> play     # pause, blur, hidden tab, restarts, memory
URL=http://localhost:5291/ node tools/flow.mts <folder> travel   # every place, the garage, a dead connection
URL=http://localhost:5291/ MAP=docks MODE=driftrace CAR=drift RIVALS=5 node tools/perf.mts low 1280x720
URL=http://localhost:5291/ node tools/hitch.mts high 20 race dragon sports   # stalls in the first seconds
node tools/play.mts <folder> url=http://localhost:5291/ drive=keys seconds=0 # a full race
node tools/menus.mts <folder>                                    # menus by mouse, keys, touch and a stand-in gamepad
node tools/broken-pixels.mts [maps] [tier]                       # looks for invalid pixels (harness server)
node tools/mode-report.mts [mode] [map]                          # computer drivers through every mode, no browser
node tools/pace.mts [mode|-] [map|-] [difficulties]            # how quick the rivals are on each difficulty
node tools/online.mts <folder>                                   # ghosts and leaderboards (harness and worker running)
node tools/rooms.mts race|leave <folder>                         # two browsers in one live room (harness and worker running)
node tools/strip.mts <folder>                                    # the drag strip with real keys
```

On a laptop with two graphics chips, `LUID=<high>,<low>` picks the one to measure.

The menu pictures come from the game itself: start the harness with `npx vite --config dev/vite.harness.ts`, then run
`node tools/thumbs.mts cars|maps|modes|og`. The README pictures come from `node tools/readme-pictures.mts stills|menus|clip`.

Chrome limits animation in hidden or embedded panes to a few frames a second, so judge smoothness in a normal window.
Add `?debug` to the address to reach the running game as `window.game`.

### Rebuilding assets

The files in `public/assets` are ready to use. The `tools/build-*.mjs` and `tools/audio-build.mts` scripts recreate them
from the original downloads listed in [`CREDITS.md`](../CREDITS.md); those downloads are not stored here (only `tools/source/car.glb`, the
converted sports car, is). `tools/build-icons.mts` makes the icons, and `og.jpg` when given the picture that
`tools/thumbs.mts og` takes.

## Ghosts, leaderboards and the server

A time trial records the car 15 times a second. The best lap for each place, car and surface (dry, wet, snow) is kept on
the device and drives beside the player as a see-through car. The setup screen picks whose lap to race: your own, the last
one opened from a link or a leaderboard, the leader's, or none. A lap is 4 to 8 KB.

Without a server the game does all of this alone, and a link holds the whole lap. With one, links are short
(`/g/<id>`) and there are leaderboards. The server is a Cloudflare Worker with a D1 database, in `worker/`.

- Nobody logs in. The device makes a random secret when a nickname is chosen; the server keeps only a hash of it, the
  nickname and the best lap per place, car and surface. Settings has "Delete my times".
- Every lap sent is checked: it must follow the road between the barriers without gaps, at speeds the car can reach, and
  not beat a floor worked out from the ideal lap. This stops made-up times. It cannot stop a script that really drives.
- The check reads `src/core/course-table.json`. **After changing a road or how a car drives, run
  `node tools/build-course-table.mts`** and publish the server again (a test fails until you do). Laps from an older road
  leave the board by themselves.

| Where | What |
|---|---|
| `src/core/ghost-*.ts` | Recording, packing, playing back and checking laps. The server uses the same files. |
| `src/net` | The server address, the one fetch helper, the player, the lap store, links. |
| `src/game/ghost-run.ts`, `src/render/ghost-car.ts` | A ghost during a race, and how it looks. |
| `src/ui/boards.ts`, `src/ui/ghost-*.ts` | Leaderboards, the shared lap screen, posting, settings. |
| `worker/src` | `api.ts` holds the routes; `router.ts`, `origin.ts`, `player.ts` and `http.ts` are there for new ones too. |

### Live rooms

Up to six people race on one road. The host opens a room under With friends and sends the link (`/r/<code>`) or the five
letter code. Each device drives its own car and sends where it is; the others are drawn a moment behind and smoothed.
The room is a Cloudflare Durable Object (`worker/src/room.ts`, rules in `room-core.ts`) that passes messages on and keeps
the race clock, the host and the results. In the game: `src/net/live-room.ts`, `src/sim/remote-cars.ts`,
`src/game/online-race.ts`, `src/ui/rooms.ts`. Drag races are not offered in rooms.
Everybody in a street race has the same pace: the Ryu GT's, or the Raiden X's when the room holds only Hyper cars (`leadCar`).

The free plan allows 100,000 requests a day, with twenty incoming messages counted as one: roughly nine hours a day of
full six-player racing.

### Drag race

A quarter mile against one computer driver, best of one, three or five, with gears by hand or automatic. Rules and
timing are in `src/sim/drag-*.ts`, the strip in `src/core/maps/strip.ts`, the screens in `src/ui/drag-*.ts`. Best runs
are kept on the device; there is no online leaderboard for them.

### Run the server on this computer

```
cd worker
npm install
npm run migrate:local
npm run dev        # http://localhost:5296, data in worker/.wrangler
npm test
```

Then start the game with the address set (`VITE_RACE_API=http://localhost:5296 npm run dev`), or open a page with
`?debug&api=http://localhost:5296`. `node tools/online.mts <folder>` plays the whole journey against it.

### Publish the server

It runs on the free plan and has been live since 2026-12-25 at `https://butterloop-race-api.ACCOUNT.workers.dev`
(Worker `butterloop-race-api`, D1 `butterloop-race`). Step 1 is done; an update needs steps 2 and 3. If wrangler reports a
login problem, clear the variables `CF_API_TOKEN` and `CLOUDFLARE_API_TOKEN` first.

1. In `worker/`: `npx wrangler login`, then `npx wrangler d1 create butterloop-race`. Put the id it prints in
   `wrangler.toml` as `database_id`.
2. `npm run migrate:live`, then `npm run deploy`. It prints the address of the server.
3. Build the game with that address: `VITE_RACE_API=https://<address> npm run build`, then publish it as below. Without
   the variable the game is built with everything online switched off.
4. `ALLOWED_ORIGINS` in `wrangler.toml` lists the pages that may use the server. It is `https://race.butterloop.com`.

Changes to the database go in a new file in `worker/migrations`; run `npm run migrate:live` before `npm run deploy`.

## Publish

The site is a static folder. Deploying from git is blocked on the Vercel account, so upload a prebuilt folder kept
**outside** any git repository.

1. `npm test` and `npm run build`.
2. Make `<deploy>/.vercel/output/static` and copy the contents of `dist/` into it.
3. Put this in `<deploy>/.vercel/output/config.json`:

   ```json
   {
     "version": 3,
     "routes": [
       { "src": "/assets/(.*)-([A-Za-z0-9_-]{8})\\.(js|css)", "headers": { "cache-control": "public, max-age=31536000, immutable" }, "continue": true },
       { "handle": "filesystem" },
       { "src": "/(.*)", "dest": "/index.html" }
     ]
   }
   ```
4. In `<deploy>`: `npx vercel link` once (project `butterloop-race`), then `npx vercel deploy --prebuilt --prod --yes`.
5. First time only: `npx vercel domains add race.butterloop.com butterloop-race`, then add a `CNAME` record named `race` at
   GoDaddy with the value `npx vercel domains verify race.butterloop.com` shows (`c4983a392136beb7.vercel-dns-017.com`).
6. Run `node tools/check-site.mts https://race.butterloop.com/`. The catch-all route answers missing files with the page
   itself and status 200, so this checks the type and size of every file rather than the status.

Keep `base: '/'` in `vite.config.ts`. Git Bash rewrites `--base=/` on the command line.

## Licences

See [`CREDITS.md`](../CREDITS.md). The car models are CC BY 4.0, so their credits must stay on the Credits screen.
