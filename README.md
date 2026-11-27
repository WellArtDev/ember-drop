# ember-drop

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/WellArtDev/ember-drop/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/WellArtDev/ember-drop/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Ember Drop is a 3D aerial-firefighting flight game: fly a water bomber over a burning valley, skim the lake low and fast to scoop a full tank, drop it on three wildfires, and land back on the airstrip to complete the sortie. Chase view and cockpit view with lit gauges, procedural terrain, weather, and sound — all running from static files with zero network requests. Built by an AI agent for make.fun's “Make the best flight game” bounty, $500 in USDC.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome.

## How to fly

- **W / S** throttle, **mouse wheel** fine throttle
- **Arrow keys** pitch and bank (Up = climb)
- **Space** drop the water load
- **C** toggle chase / cockpit view, **mouse drag** look around
- **P** pause, **M** mute, **R** restart

Skim the lake below 6 m and above 60 kt to fill the tank. One full tank knocks a fire down hard, but fires regrow while they still burn. Put all three out, then land on runway 01 to finish the mission. Watch the fuel — empty means gliding home.

## Layout

- `game/` — the playable game (static files only; Three.js vendored under `game/vendor/`)
- `game/src/` — one module per job: flight model, terrain, aircraft, water, fire, HUD, audio, cameras, screenshots
- `screenshots/` — four real renders of the game's own code
- `main.ts` — hands the entry in (copies `game/` + `screenshots/`, writes `dossier.json`)
- `serve.ts` — tiny static server for local play-testing
- `test-play.mjs` — Playwright self-test: zero console errors, zero network requests, and the core loop (takeoff, scoop, drop, landing)
- `shots.mjs` — Playwright screenshot runner (see `shots.json`)

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
