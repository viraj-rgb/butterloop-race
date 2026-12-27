# Dragon Pass, race display: design

The brief: an in-race display (map, dashboard, speed, lap timing) that looks extremely professional, modelled
on the best there is. The old display was four dark boxes. This replaces all of it.

Studied for reference, nothing copied: Gran Turismo 7, Forza Motorsport and Horizon, F1 24 and 25, Assetto Corsa Competizione
and its add-on displays, RaceLab, Need for Speed, Asphalt, Formula 1 and WEC television graphics, MoTeC and formula wheel displays.

## The idea

A television race feed around one precise instrument. The road stays clear: nothing sits in the middle 40% of the width except
short moments. No boxes behind groups. Two still shades (top and bottom of the screen) and slim slanted strips of dark glass
carry the text. The one thing players remember is the dial: every car has its own.

Rules every part follows:

- One number type: Big Shoulders 800, always through `Digits` (DOM) or `fillDigits` (canvas), because its digits differ in width.
  Names and labels: Geist 600. Labels are sentence case, small (`.rh-cap`), and never wider than what they label.
- Slant: 12 degrees, leaning right like the menus (`skewX(-12deg)`, text inside set upright again or slanted by the same skew when it is a big number).
- Square corners. No rounded pills, no drop-shadow cards, no blur, no gradient text, no neon halos on text.
- Colour means something: purple, green, yellow are pace only (`--best`, `--own`, `--slow`); green and red with a sign or an arrow are gain and
  loss; cyan is boost only; red and amber are revs and warnings only; `--acc` (the colour of the place) marks the player and nothing else.
- Motion only when something happened: in 180 ms, out 150 ms, rows change places in 300 ms, `cubic-bezier(.2,.8,.2,1)`, transform and opacity only.
  With reduced motion the end state appears at once (`reducedMotion()` in `dom.ts`).
- Legible over noon sky, snow, orange sunset and neon rain. Text at least 11 CSS px, 1.8% of the height where there is room.
- Text a player reads is short, plain and has no em dashes.

Cost: runs on Intel UHD. Still layers are drawn once into an offscreen canvas and redrawn only on resize or a new car. A frame draws only what moved.
No `backdrop-filter`, CSS `filter`, `shadowBlur` in a frame, animated shadows, layout reads or allocation per frame. DOM is written only on change.

## Layout (1em is about 17 px at 1920x1080, see `hud-base.css`)

| Corner | Part | File | Class |
|---|---|---|---|
| Top left | Place, lap, standings | `hud-tower.ts` | `Tower` |
| Top left, score modes | Score, medal target, battle table | `hud-score.ts` | `ScorePanel` |
| Top middle | Live difference to the best lap or ghost | `hud-delta.ts` | `DeltaBar` |
| Top middle, score modes | Drift chain with angle | `hud-drift.ts` | `DriftPanel` |
| Top right | Lap time, sectors, last and best | `hud-clock.ts` | `Clock` |
| Bottom left | Course map | `hud-map.ts` | `CourseMap` |
| Bottom right | Dial: revs, speed, gear, boost, pedals, tyres | `hud-dial.ts`, `hud-dial-faces.ts` | `Dial` |
| Middle | Start signal, lap card, banners, call-outs, warnings | `hud-start.ts`, `hud-moments.ts` | `StartSignal`, `Moments` |

Each part is a class that implements `HudPart` from `hud-kit.ts`, takes one `HudEnv`, has its own css file (`hud-dial.css`, ...) imported by itself at the top
of its ts file, and prefixes its classes `rh-dial`, `rh-map`, ... Parts never import each other. `race-pace.ts` (`PaceBook`, updated before the parts) knows sectors,
laps and the live difference. A part that does not apply to a mode hides itself in `configure` with the `hidden` attribute.

## Dial

A round instrument, 14.6em across (23% of the height), canvas about 17em wide with room for the glow. A dark glass disc with a soft edge, a machined rim (two
hairlines, lighter at the top left). Angles are clockwise from the right, as in canvas.

- Revs: arc from 150 to 390 degrees at 0.86 R, 0.085 R thick, cut into about 60 blocks with hairline gaps. Unlit blocks 12% white, red zone 45% red. Lit blocks white,
  amber in the last tenth before the red line, red after it. A bright leading edge. Revs are eased over about 60 ms so they glide.
- Ticks inside it every 1000 (strong) and 500 rpm, numerals inside those from `tachoTicks`, red from the red line up.
- Shift lights: 12 small slanted lamps in an arc just outside the rim, from 82% to 97% of the red line, then all flash at 8 Hz. Not on vintage or monster.
- Middle: speed is the largest thing (cap height about 0.4 R), the unit small under it, the gear above it in a slanted plate. On a gear change the old gear slides out and the
  new one in (120 ms) and the plate flashes. `R` in amber, `N` dim.
- Boost: arc from 142 to 38 degrees along the bottom, completing the ring, cyan. Full: one breath of light every 900 ms and a lit bolt. Burning: white-hot at the draining end,
  the rim takes the cyan light.
- Left of the dial, small and quiet: two slim slanted bars for throttle and brake, and four tyres seen from above that go from dim to amber to red as they slide
  (`wheels[i].slide`). Slipstream: a small "Slipstream" with three chevrons above the dial while `draft` is over 0.25.
- Faces, same geometry, one per car: sports, white on black, crisp; drift, warm amber lit, tuner style, floating orange needle; vintage, cream face, dark numerals, chrome rim,
  thin red floating needle, no blocks; rally, bold yellow numerals, big shift lamp; monster, heavy ticks, hazard-striped red zone; formula, gear is the largest thing, speed above
  it, 15 lamps in green, red and violet-blue instead of numerals round the ring. A floating needle covers 0.5 R to 0.88 R only, so it never crosses the speed.

## Course map

No box. The whole course as a solid ribbon seen from above and behind (tilted about 50 degrees), height exaggerated, turned to the angle that fills about 15 x 11.5em best. Road white on a
dark edge, thin darker side walls down to a soft ground shadow, the driven part of the lap brighter than the rest, sector marks as fine ticks, a chequered start line. Cars are discs in their
own colour with a dark edge; the leader has a ring; the car ahead and the car behind carry their place number; the player is a larger slanted arrow in `--acc` with a white edge, always on top. The ghost is a hollow disc.

## Place, lap and standings

A slanted flag in `--acc` holds the place, 4.6em high, with a small ordinal and "/8" beside it. Next to it a dark strip: "Lap" and "2/3", and below it one thin bar per lap, the present one filling as the lap goes.
Under them the standings: rows 1.8em high, 15em wide: place, a 0.25em bar in the car's colour, surname, seconds to the player (no sign, one decimal, refreshed four times a second). Two cars ahead, the player, two behind;
the leader stays on top when out of that window. The player's row is light with dark text. Rows slide when places change; the car that gained shows a green arrow up, the one that lost a red arrow down, for 1.2 s. The big place rolls over
like a counter. Finished cars show a small chequered flag. Online names are shown whole and cut with an ellipsis. Alone on the road only the lap strip shows.

## Lap time, sectors, last and best

Right-aligned, about 16em wide. The running lap time 2.9em high, thousandths smaller and dimmer. Under it the three sectors as slanted bars: done ones in their pace colour with their time below, the present one filling in white, the rest faint.
Then "Last" with its difference and "Best". When a lap ends the finished time holds for 2.5 s in its pace colour. When a sector ends its bar lights and its difference shows for 2.5 s.

## Live difference

Only while there is a lap or a ghost to compare with. A signed number 2em high over a 20em bar centred on zero: green to the left when ahead, red to the right when behind, full at one second, eased over 120 ms. A small caption says what it is measured against.

## Moments

- Start: a tall number that lands and thins out each second with a ring closing round it; "Go" in green for a second. Grand Prix keeps its five red lights, drawn as real lamps in a slim gantry.
- Lap card, at 24% of the height: lap number, time, difference, in pace colour, three sector chips. In 180 ms, up 2.2 s. "Final lap" has a chequered edge. Finish is the same card, larger, and stays 4 s.
- Call-outs (reset, jump, smash, scorched, banked, lost): one short line lower down, 1.4 s. Wrong way and stuck: a red slanted plate that stays until it is over.

## Score modes

Top left the score in the place of the position, with a bar to the next medal, and in a battle the table of scores built like the standings. Top middle the chain: points, multiplier, a bar that drains while the chain is about to end, and a half-dial
showing the angle of the slide.

## Phones

Held sideways: place and lap, one car ahead and one behind; lap time with sector bars but no times; the map small under the standings; the dial smaller at the bottom middle between the thumbs, without pedals and tyres. Upright: the same, narrower.
System buttons keep the top right corner.

## Test page

`npx vite --config dev/vite.harness.ts`, then `/dev/hud.html` (options at the top of `dev/hud.ts`): the display over a still picture, fed by the real simulation. `node tools/hud-shot.mts` takes pictures of it.

## Status (2026-12-25)

Built and published to race.butterloop.com on 2026-12-25. `src/ui/hud.ts` places the parts: `hud-tower`, `hud-score`, `hud-delta`, `hud-drift`, `hud-clock`, `hud-map`, `hud-dial`, `hud-start`, `hud-moments`. `drag-hud.ts` is the drag strip display. The mouse pointer is hidden while racing through the `dp-racing` class (`ui.ts`, `ui.css`).

Differences from the plan above:

- The revs sweep the dial once at the start of the countdown.
- In score modes the points replace the place flag.
- On phones held sideways the map sits under the standings (beside the scores in score modes) and the dial sits at the bottom middle. Held upright, both sit above the thumb pads.

Seen only in still pictures or not at all: gain and loss arrows, purple sector times, the ghost disc on the map, the display on a real phone, and the display in an online room.
