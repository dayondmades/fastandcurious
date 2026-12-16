# Apex Dusk — Development Notes

## Current Stage
**Stage 5.5: Start Session ("FAST AND CURIOUS")** — *Implemented & verified with `tsc --noEmit`, `vite build` (`dist/` 4.0 MB / ~1.7 MB transfer), and state-machine/layout tests*

## Done
- **Stages 1–5:** Vehicle physics, unified 2.57 km spline circuit, 5 AI rivals + 3-lap race loop, low-draw-call track kit, mobile landscape controls + tilt steering, mature vector HUD + 1P/3P camera toggle, responsive `⋯` overflow menu (Pause always visible down to `568×320`), movie camera + tiered postprocessing (`EffectComposer` + `UnrealBloomPass` + `MovieGradeShader` + `OutputPass`), object-pooled FX, and procedural Web Audio.
- **Stage 5.5: Start Session (`src/game/brand.ts`, `src/ui/LoadingScreen.tsx`, `src/car/CarShowcaseScene.tsx`, `src/ui/SessionOverlay.tsx`, `src/game/store.ts`, `src/App.tsx`):**
  1. **Single Title Constant:** `GAME_TITLE = 'FAST AND CURIOUS'` in `src/game/brand.ts` synced across `<title>`, Loading, Intro, Showcase, Pause, and Rotate Gate. Deep navy/charcoal palette with sodium orange, brass gold, and subtle cold cyan accents.
  2. **State Machine:** `BOOT → LOADING → INTRO → SHOWCASE → RACE`. Leave Game returns to `SHOWCASE`; Race Again goes straight to the `3-2-1-GO` countdown.
  3. **Real Loading Screen:** Streamed `car.glb` byte progress + spline verification + GPU `gl.compile` shader warm-up, 1.5s minimum display, rotating tips every 3s, and error/Retry fallback.
  4. **4s Skippable Dusk Intro:** Plays once per session (`sessionStorage`); shows a "Tap or press any key to start" gate first if audio is locked, unlocking Web Audio + dusk engine rumble, pushing camera toward the car, and skipping on any tap/click/key.
  5. **Car Showcase:** Reuses `CarModel` on a dark reflective studio floor with sodium rim light (track/physics NOT rendered while in showcase), slow turntable paused on mouse/touch drag, 4 tuning-derived stat bars (`SPEED`, `ACCELERATION`, `HANDLING`, `NITRO`), 6 persisted paint swatches applied to the race car, Settings modal (quality/volume/music/controls), Mute button, and `≥ 56 px` `START GAME` button (+ `Enter` on desktop) with smooth fade into the countdown.

## Not Yet Tested in Live Chrome
- Interactive browser drag-to-rotate, live streamed progress bar animation, speaker audio playback, and live DOM inspection at `568×320`–desktop (Chrome remote debugging at `chrome://inspect/#remote-debugging` is still disabled). Ready for live testing at `http://localhost:5173/`.
