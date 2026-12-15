import { SPLINE_TRACK } from '../track/trackData';
import { raceRegistry } from '../game/raceRegistry';

const VIEW_W = 112;
const VIEW_H = 88;
const PAD = 10;

// Precompute normalized 2D minimap bounds and SVG path from the single spline curve
const MINIMAP_META = (() => {
  const frames = SPLINE_TRACK.frames;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < frames.length; i += 2) {
    const p = frames[i].position;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const scale = Math.min((VIEW_W - PAD * 2) / spanX, (VIEW_H - PAD * 2) / spanZ);
  const offsetX = (VIEW_W - spanX * scale) * 0.5;
  const offsetZ = (VIEW_H - spanZ * scale) * 0.5;

  const project = (x: number, z: number): [number, number] => [
    offsetX + (x - minX) * scale,
    offsetZ + (z - minZ) * scale,
  ];

  const pts: string[] = [];
  for (let i = 0; i < frames.length; i += 4) {
    const [sx, sy] = project(frames[i].position.x, frames[i].position.z);
    pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
  }

  const startPos = SPLINE_TRACK.checkpoints[0].position;
  const [sfX, sfY] = project(startPos.x, startPos.z);

  return {
    pathPoints: pts.join(' '),
    sfX,
    sfY,
    project,
  };
})();

/**
 * Lightweight inline SVG track minimap (zero WebGL draw calls).
 * Re-renders cleanly alongside the parent HUD's 20 Hz telemetry tick.
 */
export function TrackMinimap() {
  return (
    <div className="hud-minimap" aria-hidden="true">
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="minimap-svg">
        {/* Track outline shadow */}
        <polygon
          points={MINIMAP_META.pathPoints}
          fill="none"
          stroke="rgba(10, 10, 18, 0.78)"
          strokeWidth="6.5"
          strokeLinejoin="round"
        />
        {/* Track ribbon */}
        <polygon
          points={MINIMAP_META.pathPoints}
          fill="none"
          stroke="rgba(255, 224, 190, 0.42)"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        {/* Start/Finish marker */}
        <circle
          cx={MINIMAP_META.sfX}
          cy={MINIMAP_META.sfY}
          r="3.2"
          fill="#fff6ea"
          stroke="#ff7a29"
          strokeWidth="1.4"
        />
        {/* Rival dots */}
        {raceRegistry
          .filter((r) => !r.isPlayer)
          .map((r) => {
            const [cx, cy] = MINIMAP_META.project(r.position.x, r.position.z);
            return (
              <circle
                key={r.id}
                cx={cx}
                cy={cy}
                r="2.9"
                fill={r.paintColor}
                stroke="#0f1118"
                strokeWidth="1"
              />
            );
          })}
        {/* Player dot on top */}
        {(() => {
          const player = raceRegistry.find((r) => r.isPlayer);
          if (!player) return null;
          const [cx, cy] = MINIMAP_META.project(player.position.x, player.position.z);
          return (
            <circle
              cx={cx}
              cy={cy}
              r="4.2"
              fill="#ff5c33"
              stroke="#ffffff"
              strokeWidth="1.6"
            />
          );
        })()}
      </svg>
    </div>
  );
}
