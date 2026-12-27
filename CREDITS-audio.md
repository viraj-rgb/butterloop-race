# Dragon Pass: audio credits

Every sound in `public/assets/audio/` is either dedicated to the public domain under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) by its author, or was made for this game.
CC0 asks for no attribution, but the authors are named here because they deserve it. Each licence was
read on the source page itself (the licence block of the OpenGameArt page, the "license" link of the
Freesound page) on 24 December 2026. Nothing here is under a non-commercial or share-alike licence, and
nothing was taken from another game.

`tools/audio-build.mts` turns the untouched downloads into the shipped files, so every change listed
below can be repeated. The downloads themselves are not committed.

## Music

All four tracks are CC0 on OpenGameArt. Changes for every track: decoded, mixed to the loudness of
-16 LUFS (the menu track -18 LUFS, held back by its peaks), DC offset removed, an 8 ms blend across the
loop point, 0.1 s of wrapped material added at each end so the loop is gapless in every browser, and
encoded as 128 kbps MP3 at 44.1 kHz.

| File | Title | Author | Source | Notes |
|---|---|---|---|---|
| `music_menu.mp3` | A Chill Fever (Loopable) | Pro Sensory | https://opengameart.org/content/a-chill-fever-loopable | Encoder delay removed (1105 samples); loops every 59.077 s (128 beats at 130 bpm). |
| `music_race_1.mp3` | Pure Raceway (`pure_raceway_bpm160.ogg`) | MintoDog | https://opengameart.org/content/pure-raceway | Whole track, 96 s loop. |
| `music_race_2.mp3` | Darkness Road, remake (`darkness_road_remake_bpm165.ogg`) | MintoDog | https://opengameart.org/content/darkness-roadremake | Whole track, 128 s loop. |
| `music_race_3.mp3` | Neon Sign Circuit (`neon_sign_circuit_bpm145.flac`) | MintoDog | https://opengameart.org/content/neon-sign-circuit | Whole track, 99.31 s loop. |

## Sound effects from Freesound

All CC0. The downloads are Freesound's public high-quality previews. Changes for every file: the cut
listed, mixed to mono (ambiences stay stereo), DC offset removed, loudness normalised (loops -20 LUFS,
ambiences -24 LUFS, impacts to a -1.4 dBFS peak), loops made seamless with an equal-power crossfade of
their tail into their head plus 0.1 s of wrapped padding at each end, encoded as MP3 at 44.1 kHz.

| File | Sound | Author | Source | Cut |
|---|---|---|---|---|
| `tyre_squeal.mp3` | screeching tyres / tires | johnnydekk | https://freesound.org/people/johnnydekk/sounds/614627/ | 3.75 s, 2 s loop |
| `tyre_scrub.mp3` | tire-squeal | JeffPearson | https://freesound.org/people/JeffPearson/sounds/850041/ | 4.5 s, 3 s loop |
| `gravel.mp3` | Tires on Gravel Road 1 | OBXJohn | https://freesound.org/people/OBXJohn/sounds/251661/ | 2 s, 3 s loop |
| `scrape.mp3` | MetalScrape_4.wav | deerlord | https://freesound.org/people/deerlord/sounds/534853/ | 1 s, 3 s loop |
| `impact_1.mp3` | car crash short 1 | Logicogonist | https://freesound.org/people/Logicogonist/sounds/807438/ | whole, 50 ms fade-out |
| `impact_2.mp3` | Clank Car Crash Collision | qubodup | https://freesound.org/people/qubodup/sounds/151624/ | whole, 50 ms fade-out |
| `impact_3.mp3` | Car Crash | squareal | https://freesound.org/people/squareal/sounds/237375/ | first 1.6 s, 0.5 s fade-out |
| `amb_crowd.mp3` | Norwegian football match / soccer game ambience | Vogyik | https://freesound.org/people/Vogyik/sounds/868982/ | 20 s, 12 s loop |
| `amb_birds.mp3` | Forest Ambience with Birds | upkey | https://freesound.org/people/upkey/sounds/826326/ | 10 s, 12 s loop |
| `amb_water.mp3` | 200906 Water waves lapping, lake, gentle, close | TRP | https://freesound.org/people/TRP/sounds/568819/ | 10 s, 10 s loop |

## Made for this game

These are original and dedicated to the public domain (CC0) along with the code that makes them. No
recordings were downloaded for them; everything below is synthesised.

- **Engines.** Synthesised live in an AudioWorklet by `src/audio/engine-core.ts`, driven by the voice
  table in `src/audio/voices.ts`: one voice per car, fifteen in all (V10s, turbo fours, cross-plane V8s,
  rally turbo V6, straight six, flat four, supercharged big V8, 19,000 rpm V10, 18,000 rpm V8, open-pipe V12, two hybrid
  V6s), each with its firing order and banks, per-cylinder and
  cycle-to-cycle variation, header and tail-pipe waveguides, muffler chambers, body formants, induction
  noise, overrun crackle, a rev-limiter cut, and where it belongs turbo whistle and blow-off, anti-lag
  bangs, supercharger whine, straight-cut gear whine and electric motor whirr.
- **Engine loops** `eng_on_*.mp3`, `eng_off_*.mp3` (V10 fallback for browsers without AudioWorklet) and
  `eng_<voice>_0..3.mp3` (three on-load rpm points and one overrun point per voice, for rivals and as the
  fallback for the other cars): rendered offline by the same synthesiser, 1.2 s loops
  (`node tools/audio-build.mts --engines [id...]`). They replace the earlier `rival_*.mp3`.
- **Places and big moments** (`node tools/audio-build.mts --world`, from `src/audio/synth-world.ts` and
  `src/audio/synth-events.ts`): `amb_rain.mp3`, `amb_harbour.mp3`, `ship_horn.mp3` (Neon Docks),
  `amb_pa.mp3` (a wordless public-address murmur: formant babble, no speech; Suzaku Ring and Oni Dome),
  `amb_breeze.mp3` (Suzaku Ring), `amb_desert_wind.mp3`, `amb_insects.mp3` (Red Mesa),
  `stadium_horn.mp3`, `ir_hall.mp3` (the dome's reverb) and `smash_1..3.mp3` (crunching metal, glass,
  tyre burst; Oni Dome), and for bad weather `amb_rain_car.mp3` (drops on the bodywork) and
  `thunder_1..2.mp3` (far thunder) from `src/audio/synth-weather.ts`. Ambience loops are normalised to -24 LUFS like the recorded beds.
- **The living dragon** (`node tools/audio-build.mts --world`, from `tools/dragon-voice.mts`): `dragon_roar_1..3.mp3`,
  `dragon_growl_1..2.mp3`, `dragon_breath.mp3`, `dragon_wing_1..2.mp3`, `dragon_fire.mp3`, `dragon_ignite.mp3`. No recordings:
  the voice is a simulation of unequal vocal folds (the two-mass model of Steinecke and Herzel, 1995) blowing through a long
  throat whose jaw opens and closes, five of them together, answered by a valley.
- **Generated at start-up** by `src/audio/synth-sfx.ts` and `src/audio/synth-events.ts`, no files:
  countdown beeps and the green-light tone, lap chime, best-lap and finish flourish, position ticks,
  interface sounds, gear-shift thunks, backfire pops, landing thud, heavy-landing boom, suspension creak,
  stones on the floor pan, starter motor, drift chimes, drift-lost tick, chain multiplier tick, wind and
  boost noise beds, kerb rattle, and the tunnel impulse response.
- **Reused recordings.** The crowd recording above (`amb_crowd.mp3`) also makes the grandstands of the
  Ring, the light crowd at the Docks and the dome's crowd with its swells.

## Used for analysis only, not shipped

Recorded engines that the synthesiser was measured against (engine orders, crest factor, spectral
centroid). Both CC0.

- "S63 AMG V8 Engine Revs" by marcelweiss, https://freesound.org/people/marcelweiss/sounds/505321/
- "V12 Engine - Short Rev" by Janosch-JR, https://freesound.org/people/Janosch-JR/sounds/484191/
