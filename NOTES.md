# Apex Dusk — Development Notes

## Current Stage
**Story Track — Step 1: First-Run Name Prompt + Prologue "Dusk" Tutorial + Brass Key Evidence** — *Implemented & verified with `tsc --noEmit`, `vite build`, and Story Step 1 automated checks*

## Done
- **Stages 1–5.5 + Wordmark + Hosting:** Vehicle physics, unified 2.57 km spline circuit, 5 AI rivals, low-draw-call track kit, landscape-only mobile controls + tilt steering, mature vector HUD + `⋯` overflow menu, movie camera + tiered postprocessing (`OutputPass` fixed), object-pooled FX, dual-track Web Audio (`intro.mp3` + `race.mp3` routed through `GainNode`s), Start Session (`BOOT → LOADING → INTRO → SHOWCASE → RACE`), `FAST and CURIOUS` wordmark with bundled local fonts & `FC` favicons, deployed to https://fastncurious.web.app.
- **Story Track, Step 1 (`src/story/`, `src/ui/PrologueOverlay.tsx`, `src/ui/SessionOverlay.tsx`, `src/car/PlayerCar.tsx`, `src/game/store.ts`):**
  1. **Typed Data Under `src/story/cases/case01/`:** `case01.ts` (Case 01: Harbour Lights, Port Marrow), `clues.ts` (`Brass key` + locked slot preview), and `prologue.ts` (6 ordered action-gated lessons + Pim radio dialogue, max 10 words/line, uses `{driver}`).
  2. **Versioned Save (`src/story/storySave.ts`):** Saved in `localStorage` under `fc-story-v1` (`version: 1`) with migration helper. Sanitizer enforces max 16 chars, letters/numbers/spaces only, default `"Driver"`.
  3. **First-Run Flow & Selective Reset:** First click of `START GAME` opens `"Who's driving?"`; returning players see `CONTINUE` and skip the prompt (resuming mid-prologue at the exact saved lesson or entering the race once completed). Settings includes a 2-step confirmed `RESET STORY PROGRESS` that clears only `fc-story-v1`, preserving paint and audio settings.
  4. **Prologue: "Dusk" Tutorial:** Runs on the coastal circuit at dusk with no rivals; teaches `gas → steer → brake & reverse → drift → nitro → pull over` strictly on player action (keyboard and touch), ending with the noir **Evidence** card showing unlocked `Brass key` and one visibly locked slot below it.

## Not Yet Tested in Live Chrome
- Interactive keyboard/touch drive-through of all 6 prologue lessons, live mid-prologue browser refresh, and live DOM inspection at `568×320`–desktop (Chrome remote debugging at `chrome://inspect/#remote-debugging` is still disabled). Ready for live playtesting locally or after redeploying.


## Firebase Analytics (Privacy-First, Lazy-Loaded)
- **Config:** `.env.local` (gitignored) holds `VITE_FIREBASE_*` keys for project `fastncurious` (`G-J4QCC6S8FB`); `.env.example` (tracked) documents the same keys with empty values. Missing env vars silently no-op.
- **Lazy & Blocker-Safe:** [analytics.ts](src/analytics/analytics.ts) dynamically imports `firebase/app` and `firebase/analytics` (~17 KB gzipped lazy chunks) only after the first user gesture, checks `isSupported()`, and wraps all calls in `try/catch` so ad-blockers never throw or log console errors.
- **Events Tracked:** `page_view` (automatic), `game_start`, `race_finish { position, lap_time_sec, laps }`, `prologue_complete`, `controls_used { type: "touch" | "keyboard" }` (once per session), `quality_tier { tier }`. All payloads are strictly sanitized to finite numbers and allowed short labels — Driver name / typed text is never sent.
- **Privacy Toggle:** Settings modal includes `ANALYTICS: ON/OFF` (default ON, persisted in `localStorage` under `fc-analytics-enabled`, preserved across "Reset story progress"). When OFF, Firebase is not initialized and no events are sent.
- **Verified:** Automated Node/esbuild tests passed for blocked imports (0 console errors/warnings), missing env vars, toggle OFF (0 events), and PII stripping; `npm run typecheck` and `npm run build` passed; first download ~1.8 MB gzipped (~4.5 MB uncompressed, well under 10 MB). Live Firebase Realtime console check pending deployment.


## Story Track, Step 2: Main Menu, Quick Race, Story Hub, Evidence Board & Chapter 1
- **Main Menu:** Flow is now `Loading -> Intro -> Main Menu` over the live dusk car backdrop, with keyboard (`↑/↓` + `Enter`) and touch navigation: **STORY** (`CONTINUE` / `START STORY` + `NEW GAME` with story-only reset confirmation), **QUICK RACE**, **GARAGE**, **SETTINGS**, and disabled **TIME TRIAL** (`Coming soon`).
- **Quick Race:** Standalone setup (`Sunset Circuit`, `1 / 3 / 5` laps, `3 / 5` rivals, `Rookie / Pro / Elite` AI pace multipliers) saved in `localStorage` (`fc-quick-race-v1`), completely isolated from story progress.
- **Story Hub, Case Files & Evidence Board:** Hub provides **NEXT MISSION**, **CASE FILES** (Case 01 *Harbour Lights* with all 7 chapters from the private story bible; Prologue and Chapter 1 playable, rest Locked/Coming soon), **EVIDENCE BOARD** (noir dark-navy/brass-gold/sodium-orange board with unlocked clue cards + sealed slots), and **GARAGE**.
- **Chapter 1 ("First Light"):** Data-driven briefing (`src/story/cases/case01/chapter01.ts`, 4 Pim lines + 1 Dario Kade line, <= 12 words/line, Driver's name used once), 2-lap 6-car race with **DARIO KADE** at P1 as the fastest AI (`basePace: 0.99`), HUD objective pill (`FINISH TOP 3`), top-3 success scene unlocking **Dario's lap time** clue + Chapter 2 (*Wet Pavement*, Available / Coming soon), and failure retry (`RETRY` / `BACK TO HUB`) with no penalty.
- **Flow & Labels:** Pause menu updated to `RESUME`, `RESTART`, `QUIT TO MENU`; Quick Race results use `RACE AGAIN` and `QUIT TO MENU`.
- **Save v2 & Analytics:** Bumped story save to `fc-story-v2` with automatic migration from `fc-story-v1`; added `mode_select`, `chapter_start`, and `chapter_complete` events (numbers & short labels only).
- **Verified:** Automated Node/esbuild suite passed all 5 checks (v1→v2 migration, Case 01/Ch 1 data & word limits, Quick Race persistence/story isolation, Ch 1 failure/success unlocks & Dario pace, new analytics events with 0 PII); `npm run typecheck` and `npm run build` passed. Not live-browser-tested yet at `568×320`–desktop (Chrome remote debugging unavailable).
