# Apex Dusk

A browser-based 3D golden-hour arcade racing game built with **React**, **TypeScript**, **Three.js / React Three Fiber**, **Rapier Physics**, and **Web Audio** — designed for both desktop and landscape mobile play.

## Features
- **Arcade Vehicle Physics:** Rapier `DynamicRayCastVehicleController` at fixed 60 Hz with lowered center of mass, AWD grip, speed-sensitive steering, drift-to-boost charging, progressive braking, capped reverse, and forgiving wall scrapes.
- **Unified Spline Circuit:** Single `CatmullRomCurve3` (~2.57 km) generating the road, curbs, continuous barriers, Canyon Tunnel, ordered checkpoints, and AI racing line.
- **6-Car Racing & AI Rivals:** 5 AI rivals (`aggressive`, `smooth`, `late-braker`) sharing the same vehicle physics, with avoidance, overtaking, mild catch-up, 3-2-1-GO countdown, 3-lap races, live minimap, standings, and instant restart.
- **Movie Feel & Procedural Web Audio:** Dynamic speed/boost FOV, drift camera swing, tunnel anti-clipping, `1P` Hood / `3P` Chase camera toggle, tiered postprocessing (Bloom, Vignette, Radial Speed Blur, Chromatic Aberration pulse, warm sunset grade), object-pooled smoke/sparks/dust/skid marks, and procedural Web Audio engine/tyre/wind/boost/rival sound.
- **Mobile Landscape Controls:** Landscape-only mobile play with manual **GAS / BRAKE / DRIFT / NITRO** pedals, multi-touch `pointerId` tracking, and **Tilt Steering** with calibration.

## Getting Started

```bash
npm install
npm run dev
```

Open `http://localhost:5173/` (or the printed Network URL on your phone on the same Wi-Fi).

### Build
```bash
npm run build
```

## Controls
- **Desktop:** `WASD` / Arrows (Drive) · `Space` (Drift) · `Shift` (Nitro) · `C` (Camera 1P/3P) · `R` (Reset) · `Esc` / `P` (Pause) · `F3` (FPS & Draw Calls)
- **Mobile (Landscape):** Tilt steering (or `◀ ▶` touch pads) + **GAS / BRAKE** pedals + **DRIFT / NITRO**

## Tech Stack
- React 19 + TypeScript + Vite
- Three.js + React Three Fiber + Drei
- Rapier 3D Physics (`@react-three/rapier`)
- Zustand + Procedural Web Audio API

## License
MIT — see [LICENSE](./LICENSE) and [CREDITS.md](./CREDITS.md).
