import { useGameStore } from '../game/store';

// Precomputed radial edge speed-line angles around the screen perimeter
const STREAK_ANGLES = [
  8, 18, 28, 38, 142, 152, 162, 172, 188, 198, 208, 218, 322, 332, 342, 352,
];

/**
 * Screen-edge speed lines above 150 km/h and during boost (Medium & High quality tiers).
 * Pure lightweight CSS/SVG — zero WebGL overhead.
 */
export function SpeedOverlay() {
  const speedKmh = useGameStore((s) => s.speedKmh);
  const isBoosting = useGameStore((s) => s.isBoosting);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const racePhase = useGameStore((s) => s.racePhase);
  const isPaused = useGameStore((s) => s.isPaused);
  const isPortraitBlocked = useGameStore((s) => s.isPortraitBlocked);

  if (
    qualityTier === 'low' ||
    racePhase !== 'racing' ||
    isPaused ||
    isPortraitBlocked
  ) {
    return null;
  }

  const speedAlpha =
    speedKmh > 150 ? Math.min(1, (speedKmh - 150) / 75) : 0;
  const opacity = Math.min(0.85, speedAlpha * 0.65 + (isBoosting ? 0.45 : 0));

  if (opacity <= 0.02) return null;

  return (
    <div
      className={`speed-lines-overlay ${isBoosting ? 'boosting' : ''}`}
      style={{ opacity }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 1000 600" preserveAspectRatio="none" className="speed-lines-svg">
        {STREAK_ANGLES.map((deg, idx) => {
          const rad = (deg * Math.PI) / 180;
          const rInner = isBoosting ? 310 : 355;
          const rOuter = 590;
          const cx = 500;
          const cy = 300;
          const x1 = cx + Math.cos(rad) * rInner;
          const y1 = cy + Math.sin(rad) * rInner * 0.68;
          const x2 = cx + Math.cos(rad) * rOuter;
          const y2 = cy + Math.sin(rad) * rOuter * 0.68;
          return (
            <line
              key={idx}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={isBoosting ? '#bae6fd' : '#ffe8cc'}
              strokeWidth={isBoosting ? 2.4 : 1.5}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
    </div>
  );
}
