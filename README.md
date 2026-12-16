<p align="center">
  <img src="docs/assets/banner.png" alt="Fast and Curious: a dark noir racing mystery for the browser" width="100%">
</p>

<p align="center">
  <a href="https://fastncurious.web.app"><b>Play now</b></a>
  &nbsp;·&nbsp;
  <a href="#the-story">The story</a>
  &nbsp;·&nbsp;
  <a href="#features">Features</a>
  &nbsp;·&nbsp;
  <a href="#getting-started">Run it locally</a>
  &nbsp;·&nbsp;
  <a href="#roadmap">Roadmap</a>
</p>

<p align="center">
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61dafb">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white">
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-R3F-000000?logo=threedotjs&logoColor=white">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-7-646cff?logo=vite&logoColor=white">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-d4a24c">
</p>

# Fast and Curious

A dark, noir arcade racing game that runs in your browser, on desktop and in landscape on your phone. You are a night driver in a city that only wakes up after dark. Every race leaves a question behind, and every answer opens a bigger one.

> **Status:** early and actively built. One circuit, a six-car race, and the first story prologue are playable today. More cases and cities are planned. See the [roadmap](#roadmap).

## The story

Wren Voss, the best racer on the Circuit, vanished the night before a race called Last Light. She left you a matte red coupe called **Ember**, a notebook, and one address.

Fast and Curious is told in **cases**. Each case is a story set in its own fictional city and made of chapters, and each chapter is a mission that ends on the road: a race, a tail, a chase or a timed run. Solve a case and you recover one page of the **Ledger**, Wren's hidden record of every race the House has fixed. There is always one more clue to find, one more car to earn and one more door that is still locked.

The full story stays under wraps. No spoilers here.

## Features

**Racing**
- **Arcade vehicle physics:** Rapier `DynamicRayCastVehicleController` at a fixed 60 Hz, with a low centre of mass, AWD grip, speed-sensitive steering, drift-to-nitro charging, progressive braking, capped reverse and forgiving wall scrapes.
- **Spline circuit:** a single `CatmullRomCurve3` (about 2.57 km) generates the road, kerbs, continuous barriers, the Canyon Tunnel, ordered checkpoints and the AI racing line. Scenery is instanced to keep draw calls low.
- **Six-car races:** five AI rivals (`aggressive`, `smooth`, `late-braker`) share the player's vehicle physics, with avoidance, overtaking, mild catch-up, a 3-2-1-GO countdown, 3-lap races, a live minimap and standings.

**Movie feel**
- Dynamic FOV that widens with speed and nitro, drift camera swing, tunnel anti-clipping, and a hood (`1P`) or chase (`3P`) camera.
- Tiered post-processing: bloom, vignette, radial speed blur, a chromatic-aberration pulse on boost and a warm sunset grade.
- Pooled smoke, sparks, dust and skid marks, plus a fully procedural Web Audio engine for engine, tyres, wind, boost and rivals.

**Start session and story**
- Loading screen with real asset progress and a shader warm-up, a skippable dusk intro and a garage showcase with a turntable car, live stats and six paint colours.
- "Who's driving?" first-run screen, then the **Dusk** prologue: a tutorial taught through the story over Pim's radio, ending with the first clue on the Evidence card.
- Versioned local save for the Driver's name and story progress.

**Mobile**
- Landscape play with manual **GAS / BRAKE / DRIFT / NITRO** pedals, multi-touch tracking and optional tilt steering.
- Responsive layouts checked from small phones up to desktop, with Pause always reachable.

## Controls

| | Desktop | Mobile (landscape) |
| --- | --- | --- |
| Drive | `W` `A` `S` `D` or arrow keys | `◀` `▶` pads or tilt, **GAS** and **BRAKE** pedals |
| Drift | `Space` | **DRIFT** |
| Nitro | `Shift` | **NITRO** |
| Camera | `C` (1P / 3P) | Camera button |
| Reset to checkpoint | `R` | Reset button |
| Pause | `Esc` or `P` | Pause button |
| FPS and draw calls | `F3` | n/a |

## Getting started

```bash
git clone https://github.com/dayondmades/fastandcurious.git
cd fastandcurious
npm install
npm run dev
```

Open `http://localhost:5173/`. To try it on your phone, open the Network URL printed by Vite while on the same Wi-Fi, in landscape.

```bash
npm run typecheck   # TypeScript check
npm run build       # type check and production build
npm run preview     # serve the production build locally
```

### Optional: analytics

The live game uses Firebase Analytics for anonymous visit and event counts (no names or typed text are ever sent), and players can switch it off in Settings. To enable it in your own build, copy `.env.example` to `.env.local` and fill in your Firebase web config. With no values set, analytics does nothing and the game runs normally.

### Deploy

The production build is a static site in `dist/`, hosted on Firebase Hosting. Any static host works.

## Project layout

```
src/
  car/         player car, chase camera, input, car showcase
  track/       spline track data, road, barriers, scenery kit
  ai/          rival drivers and racing line
  game/        store, tuning, brand constants, race state
  story/       typed case, chapter, clue and dialogue data, save system
  ui/          HUD, menus, wordmark, prologue and evidence screens
  audio/       procedural Web Audio engine
  analytics/   opt-out Firebase Analytics wrapper
public/
  models/      car.glb
  fonts/       bundled display fonts
tools/         Blender script that builds the hero car
```

More notes: [NOTES.md](./NOTES.md) (build log), [CAR_SPEC.md](./CAR_SPEC.md) (car model), [CREDITS.md](./CREDITS.md) (credits and licences).

## Roadmap

- [x] Drivable car, spline circuit, six-car races
- [x] Movie feel: camera, effects, procedural audio
- [x] Mobile landscape controls
- [x] Start session: loading, intro, garage showcase
- [x] Story foundation: first-run name, Dusk prologue, Evidence card
- [ ] Main menu: Story, Quick Race, Garage, Settings
- [ ] Story hub, Case Files and Evidence Board
- [ ] Case 01 "Harbour Lights": chapters 1 to 5 and the Last Light reckoning
- [ ] More cities, cars and cases
- [ ] Time Trial and best-lap ghosts

## Contributing

Ideas and bug reports are welcome through [issues](https://github.com/dayondmades/fastandcurious/issues). To contribute code, fork the repository, make your change on a branch and open a pull request. All changes are reviewed before they are merged.

## License

Code released under the MIT license. See [LICENSE](./LICENSE) and [CREDITS.md](./CREDITS.md).
