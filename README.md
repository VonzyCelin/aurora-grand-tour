# Aurora Grand Tour — Storm Season

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/VonzyCelin/aurora-grand-tour/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/VonzyCelin/aurora-grand-tour/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

Six sorties over the Aurora Isles in the little orange **Aurora-1**: thread
glowing sea-arches at golden hour, drop mail sacks over lantern-lit towns,
land on a lit strip under a waking aurora, thread lightning-lit storm cells
in a gusting crosswind, ride marked thermals on a dawn photo survey, and
beat the sun in a time-trial sprint. Then wander free under the aurora night.

Hand-written Canvas software-3D — no engine, no assets, no network. Terrain,
towns with lit windows, balloons, wind turbines, a lighthouse beam, rain
shafts and thermal columns are all procedural, and the engine hum, wind,
chimes and thunder are synthesized with WebAudio.

## The six sorties

1. **Archipelago Arch Race** — six sea-arches, then land at Aurora Field.
2. **Lantern Mail Run** — drop mail (B) into the glowing circle over four towns.
3. **Dusk Landing Check** — fly the circuit, then a judged landing on the lit strip.
4. **Storm Season Run** — gusting crosswind, rain shafts and lightning; thread three storm cells.
5. **Thermal Grand Tour** — ride two thermals, photograph three landmarks (F), glide home.
6. **Dawn Dash Time Trial** — four arches against the par clock; seconds are points.

Plus **Free Wander — Aurora Night**: no clock, no cargo, just the aurora.

Every sortie ends with a grade (S–D) from objectives, time, hull and fuel —
and a landing judge that knows butter from bent metal.

## Flying

| Control | Action |
| --- | --- |
| W / S or ↑ / ↓ | pitch |
| A / D or ← / → | bank (hold mouse and drag to steer) |
| Q / E | rudder |
| Shift / Ctrl or mouse wheel | throttle |
| G | landing gear |
| [ ] | flaps |
| B | drop mail sack |
| F | take photo |
| Space | wheel brake |
| C | chase / cockpit camera |
| P pause · R refly · Esc sortie board | |

Throttle discipline matters: the wing stalls slow and steep, gear and flaps
cost speed, fuel burns with the lever, thermals give free climb, and storm
gusts shove the airframe sideways. HUD shows speed and altitude tapes,
compass ribbon, objective marker with distance, minimap, throttle / fuel /
hull, gear and flap state, thermal lift and gust warnings.

## Run it

Serve `game/` with any static server and open `game/index.html` in desktop
Chrome — it plays fully offline. Screenshot poses are deterministic:
`?shot=cover`, `?shot=cockpit`, `?shot=storm`, `?shot=landing`.

Hand in the entry (copies `game/` + `screenshots/` and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Tests for the flight model, thermals, storm gusts and scoring:

```sh
node --test tests/*.mjs
```

## Layout

- `game/index.html` — page shell
- `game/src/flight-model.js` — pure flight physics: stall, thermals, gusts, landing judge, grades
- `game/src/world.js` — the Aurora Isles: terrain, towns, arches, thermals, storm cells, skies
- `game/src/missions.js` — the six sorties and objective rules
- `game/src/render.js` — software-3D renderer, aircraft, cockpit and HUD
- `game/src/audio.js` — procedural engine, wind, chimes and thunder
- `game/src/main.js` — game loop, controls, sortie flow, screenshot poses
- `main.ts` — hand-in program; `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `screenshots/` — cover, cockpit, storm and landing renders of the game itself
