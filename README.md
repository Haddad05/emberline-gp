# EMBERLINE GP — drift to charge the ember, release to burn: 8 tracks, 12 racers, 8 items, 4 modes, 12 feats

[![make.fun competition](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Haddad05/emberline-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Haddad05/emberline-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

Entered in the make.fun bounty **Make the best kart racer game**:
https://make.fun/bounty/best-kart-racer-game-20261222-1600

![EMBERLINE GP — the Sunset Dunes grid: twelve karts, two red lights, the gantry overhead](screenshots/1-grid.jpg)
![EMBERLINE GP — drifting Pinewood Pass at 171 km/h, ember gauge near full, crate row ahead](screenshots/2-drift.jpg)
![EMBERLINE GP — Neon Harbor final lap: aegis bubble up, seeker spark hunting, crates ahead](screenshots/3-night.jpg)
![EMBERLINE GP — gold medal podium, full classification, feat unlocked](screenshots/4-podium.jpg)

## The idea

Every kart racer lets you drift. EMBERLINE GP makes the drift a resource:
hold a slide through a corner and the **ember gauge** fills yellow, orange,
white. Release for a boost sized to your nerve — release at full charge for
an **EMBER BURST** with a shield. But drifting cooks your tyres, and hot
tyres grip less, so the fastest line is a rhythm: slide, burn, cool, slide.
Ember crates hand out items weighted by position — leaders get defence,
trailers get comebacks — and twelve rival karts with their own pace,
racing lines and grudges keep the pack honest.

## What's in it

- **8 tracks** — Sunset Dunes, Neon Harbor, Pinewood Pass, Coral Coast,
  Ember Foundry, Frostbite Ridge, Petal Circuit, Canyon Crown — each with
  its own palette, skyline, roadside dressing, curves and hills, boost pads
  on corner exits and coin arcs off the racing line.
- **12 racers** with distinct karts, helmets and speed/acceleration/grip
  stats; you pick yours, the other eleven race you with corner braking,
  drift boosts, item timing, slick-dodging and rubber-banding.
- **8 items** — Ember Boost, Triple Ember, Aegis Bubble, Ember Slick,
  Seeker Spark, Comet Crown, Magnet Ring, Gust Horn.
- **4 modes** — Ember Cup (four tracks, points, one champion), Single Race,
  Time Trial, Ember Rush (crates everywhere, pads doubled).
- **12 feats**, gold/silver/bronze medals, best laps and records that
  persist in `localStorage`.
- Rocket starts (feather the rev needle into the green), countdown lights,
  lap counter, live standings, minimap, speedometer, tyre-heat gauge,
  pause, reset-to-track, podium and full classification.
- Synthesized sound, no audio files: engine, drift screech, pickups, hits,
  fanfare and a chiptune loop. Static files, no network, no build step.

## Controls

- ↑ / W accelerate · ↓ / S brake · ← → / A D steer
- **Shift** drift (charge the ember) · **Space / E** use item
- R reset to track · P / Esc pause · M mute · mouse works in every menu

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` in a desktop browser. Screenshot scenes:
`?shot=grid`, `?shot=drift`, `?shot=night`, `?shot=podium` — each stages a
real moment by playing the engine, so the frame is the game's own code.

## Verify

```sh
node tools/autotest.mjs                    # 46 rule tests, races whole events headlessly
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes game/, screenshots/, dossier.json
```

## Architecture

`game/src/config.js` holds every number the title brags about (tracks,
racers, items, modes, feats). `track.js` builds segment roads from section
recipes. `engine.js` is the pure race simulation — grid, countdown, drift
charge, tyre heat, items, hazards, seekers, AI, laps, finish — with no DOM,
so the autotest races it in Node. `render.js` projects the pseudo-3D road
and draws karts, dressing, particles, HUD, menus and podium with canvas
paths; there are no image assets. `audio.js` synthesizes all sound with
WebAudio. `main.js` is the shell: screens, input, records, feats, the cup.
