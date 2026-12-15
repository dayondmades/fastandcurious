# Apex Dusk — Development Notes

## Current Stage
**Stage 5: Movie Feel (Effects, Camera, Sound)** — *Implemented & verified with `tsc --noEmit`, `vite build` (`dist/` 4.0 MB / ~1.7 MB transfer), and Stage 5 logic checks*

## Done
- **Stage 1: Feel** — Verified on desktop and mobile; fixed duplicate zero-thickness floor collider bug.
- **Stage 2: Unified Spline Circuit** — `2,573 m` single-curve spline, tightened Cliff Esses, `150/100/50` braking boards, smooth constant-radius Canyon Hairpin, warm sunset sky dome & golden lighting, ordered checkpoints, and wrong-way/skip protection.
- **Stage 3: AI Rivals & `car.glb` Integration** — 5 painted `car.glb` rivals, shared Rapier physics, avoidance/overtaking, mild catch-up, 3-2-1-GO countdown, 3-lap race, position HUD, results screen, and instant restart (`60/60` finished, `0` stuck across 10 races).
- **Stage 4: Low-Draw-Call Track Kit + Pause/Leave + Wrong-Way/Stuck Auto-Recover** — Canyon tunnel, instanced barrier posts & reflectors, ~200+ instanced coastal pines, grandstand, pit complex, lamp poles, Pause (`Esc`/`P`/HUD), Leave Game title screen, and 3s stuck auto-recover.
- **Stage 4.5: Mobile Controls & Responsive Layout** — Landscape-only mobile gate, default Tilt Steering with calibration & live indicator, manual GAS/BRAKE pedals (zero auto-throttle), `pointerId` multi-touch, mature vector SVG motorsport HUD (speedometer docked under top-left minimap), and `1P`/`3P` camera toggle (`C` key + HUD button).
- **Stage 5: Movie Feel (`src/car/ChaseCamera.tsx`, `src/fx/`, `src/audio/soundEngine.ts`, `src/App.tsx`, `src/ui/Hud.tsx`):**
  1. **Movie Camera:** Dynamic FOV `60° → 85°` (+`8°` boost kick, `93–96°` peak), corner heading lag, drift lateral swing-out, speed + boost-start + impact shake, tunnel pull-in (`maxCamY = 6.2 m < 8.97 m` arch), and barrier corridor clamping (`±8.15 m < 9.4 m`).
  2. **Tiered Postprocessing (`src/fx/PostFx.tsx` & `SpeedOverlay.tsx`):** Implemented with Three.js's built-in `EffectComposer` + `UnrealBloomPass` + combined `MovieGradeShader` (note: `npm install postprocessing @react-three/postprocessing` was blocked by local `securitywatch` npm gate). Tiers: **Low** (phone default: bloom + warm sunset grade), **Medium** (bloom + dynamic speed vignette + >150 km/h speed lines), **High** (desktop default: bloom + vignette + radial speed blur >70% top speed + boost-start chromatic aberration pulse + speed lines + warm colour grade).
  3. **Object-Pooled In-World FX (`src/fx/WorldFx.tsx`):** Boost blue-orange exhaust flames & side light streaks, 300-particle `InstancedMesh` pool (drift smoke, wall-scrape sparks, shoulder dust), and 220-quad pooled skid marks — zero per-frame allocations.
  4. **Procedural Web Audio (`src/audio/soundEngine.ts`):** Unlocks only on first user gesture; 6-speed simulated RPM engine, slip-scaled tyre screech, speed-scaled wind, boost whoosh, impact thud, 3-2-1-GO tones, up to 2 nearby rival engines with distance falloff, mute button + master volume slider (`localStorage`), and optional procedural music (OFF by default).
  5. **Performance & Debug:** DPR capped at `2` (desktop) / `1.5` (phones), auto-downgrades quality tier if FPS `< 45` for `3s`, `F3` FPS/draw-call/DPR debug overlay, total build size `4.0 MB` (`~1.7 MB` gzipped + `car.glb`).

## Not Yet Tested in Live Chrome
- Throttled-CPU FPS profiling, live Web Audio playback/reload persistence in Chrome, and visual inspection of bloom/blur/tunnel camera in a live browser (Chrome remote debugging at `chrome://inspect/#remote-debugging` is still disabled). Ready for live verification on desktop & phone at `http://localhost:5173/`.
