import { useEffect, useMemo } from 'react';
import { RigidBody, TrimeshCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { TUNING } from '../game/tuning';
import { useGameStore } from '../game/store';
import { SPLINE_TRACK, TRACK_CONFIG } from './trackData';
import { TrackKit } from './TrackKit';

/**
 * Procedural road surface texture mapped across full wall-to-wall width:
 *   - Outer 7.2% on each side: alternating dusk-orange / cream rumble curbs
 *   - Crisp edge lines
 *   - Textured dark tarmac with subtle tire-groove shading
 *   - Dashed centerline for high-speed perception
 */
function createRoadTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base warm-dusk asphalt (light enough to read contours cleanly in sunset light)
  ctx.fillStyle = '#2e313c';
  ctx.fillRect(0, 0, w, h);

  // Subtle asphalt grain
  for (let i = 0; i < 8000; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const v = 38 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle darkened racing-line tire wear bands
  const grooveGrad = ctx.createLinearGradient(0, 0, w, 0);
  grooveGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
  grooveGrad.addColorStop(0.28, 'rgba(10,11,15,0.22)');
  grooveGrad.addColorStop(0.5, 'rgba(0,0,0,0.04)');
  grooveGrad.addColorStop(0.72, 'rgba(10,11,15,0.22)');
  grooveGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grooveGrad;
  ctx.fillRect(0, 0, w, h);

  // Shoulder / curb strips (matches TRACK_CONFIG.shoulderWidth / totalHalfWidth ≈ 0.072)
  const shoulderRatio = TRACK_CONFIG.shoulderWidth / (TRACK_CONFIG.totalHalfWidth * 2);
  const curbPx = Math.round(w * shoulderRatio);
  const stripes = 8;
  const stripeH = h / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#e65c2e' : '#f4ece1';
    ctx.fillRect(0, i * stripeH, curbPx, stripeH);
    ctx.fillRect(w - curbPx, i * stripeH, curbPx, stripeH);
  }

  // Crisp warm-gold asphalt edge lines
  ctx.fillStyle = 'rgba(255, 196, 120, 0.85)';
  ctx.fillRect(curbPx + 3, 0, 5, h);
  ctx.fillRect(w - curbPx - 8, 0, 5, h);

  // Dashed center line
  ctx.fillStyle = 'rgba(255, 240, 214, 0.55)';
  ctx.fillRect(w / 2 - 4, 32, 8, 210);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Procedural checkered Start/Finish strip texture.
 */
function createCheckeredTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const cols = 16;
  const rows = 4;
  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#fff6e8' : '#181a22';
      ctx.fillRect(c * cw, r * rh, cw, rh);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Procedural braking-zone distance board texture ("150", "100", "50").
 */
function createBrakingBoardTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#fff5e4';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#e6392e';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 242, 114);

  ctx.fillStyle = '#181920';
  ctx.font = '900 72px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Warm golden-hour sunset sky dome with smooth vertical gradient and sun halo glow.
 */
function createSunsetSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(-0.66, 0.24, -0.71).normalize() },
      uZenithColor: { value: new THREE.Color('#2c2e5e') },
      uMidSkyColor: { value: new THREE.Color('#c95e66') },
      uHorizonColor: { value: new THREE.Color('#ffb56b') },
      uGroundColor: { value: new THREE.Color('#5a3545') },
      uSunColor: { value: new THREE.Color('#fff1c7') },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;

        // Vertical sunset sky gradient
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.24, h);
          float t2 = smoothstep(0.18, 0.72, h);
          col = mix(uHorizonColor, uMidSkyColor, t1);
          col = mix(col, uZenithColor, t2);
        } else {
          col = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.18, h));
        }

        // Warm atmospheric glow around the low sun (kept well-behaved for HDR bloom)
        float sunDot = max(dot(dir, uSunDir), 0.0);
        float wideGlow = pow(sunDot, 7.0) * 0.24;
        float tightHalo = pow(sunDot, 72.0) * 0.45;
        float sunDisc = smoothstep(0.9978, 0.9990, sunDot);
        col += vec3(1.0, 0.58, 0.28) * wideGlow;
        col += uSunColor * (tightHalo + sunDisc * 0.95);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function SplineTrack() {
  const nextCheckpoint = useGameStore((s) => s.nextCheckpoint);

  const roadTex = useMemo(() => createRoadTexture(), []);
  const checkeredTex = useMemo(() => createCheckeredTexture(), []);
  const skyMaterial = useMemo(() => createSunsetSkyMaterial(), []);
  const brakingBoardTextures = useMemo(
    () => SPLINE_TRACK.brakingBoards.map((b) => createBrakingBoardTexture(b.distanceLabel)),
    []
  );

  useEffect(() => {
    return () => {
      roadTex.dispose();
      checkeredTex.dispose();
      skyMaterial.dispose();
      brakingBoardTextures.forEach((t) => t.dispose());
    };
  }, [roadTex, checkeredTex, skyMaterial, brakingBoardTextures]);

  // Precompute yaw-only upright transforms for braking boards (ignore spline pitch/roll)
  const brakingBoardTransforms = useMemo(() => {
    const worldUp = new THREE.Vector3(0, 1, 0);
    return SPLINE_TRACK.brakingBoards.map((b, idx) => {
      const yaw = Math.atan2(b.lookAt.x - b.position.x, b.lookAt.z - b.position.z);
      return {
        position: b.position,
        quaternion: new THREE.Quaternion().setFromAxisAngle(worldUp, yaw),
        texture: brakingBoardTextures[idx],
      };
    });
  }, [brakingBoardTextures]);

  // Precompute yaw-only upright transforms for checkpoint arches & road-hugging start/finish line
  const checkpointTransforms = useMemo(() => {
    const worldUp = new THREE.Vector3(0, 1, 0);
    const halfSpanVal = TRACK_CONFIG.totalHalfWidth + 0.6;
    return SPLINE_TRACK.checkpoints.map((cp) => {
      const yaw = Math.atan2(cp.tangent.x, cp.tangent.z);
      const uprightQuat = new THREE.Quaternion().setFromAxisAngle(worldUp, yaw);
      const roadQuat = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(cp.right, cp.up, cp.tangent)
      );
      // Each pillar base sits at its own road-edge ground height; overhead beam is level
      const leftEdgeY = cp.right.y * -halfSpanVal;
      const rightEdgeY = cp.right.y * halfSpanVal;
      const beamY = Math.max(leftEdgeY, rightEdgeY) + 9.0;
      const leftBaseY = leftEdgeY - 0.6;
      const rightBaseY = rightEdgeY - 0.6;
      const leftH = Math.max(2, beamY - leftBaseY);
      const rightH = Math.max(2, beamY - rightBaseY);
      return {
        cp,
        uprightQuat,
        roadQuat,
        beamY,
        leftCenterY: leftBaseY + leftH * 0.5,
        leftH,
        rightCenterY: rightBaseY + rightH * 0.5,
        rightH,
      };
    });
  }, []);

  // Precompute yaw-only upright transforms for corner chevron warning boards
  const chevronTransforms = useMemo(() => {
    const worldUp = new THREE.Vector3(0, 1, 0);
    return SPLINE_TRACK.cornerChevrons.map((ch) => {
      const yaw = Math.atan2(ch.lookAt.x - ch.position.x, ch.lookAt.z - ch.position.z);
      return {
        position: ch.position,
        quaternion: new THREE.Quaternion().setFromAxisAngle(worldUp, yaw),
        isHairpin: ch.isHairpin,
      };
    });
  }, []);

  // Distant dusk canyon/mesa silhouettes for horizon depth (visual only)
  const mesas = useMemo(
    () => [
      { pos: [-260, 12, -260] as [number, number, number], size: [180, 68, 150] as [number, number, number], rot: 0.25 },
      { pos: [260, 18, -760] as [number, number, number], size: [340, 95, 190] as [number, number, number], rot: -0.15 },
      { pos: [980, 24, -180] as [number, number, number], size: [220, 110, 380] as [number, number, number], rot: 0.1 },
      { pos: [920, 14, 520] as [number, number, number], size: [260, 78, 220] as [number, number, number], rot: -0.35 },
      { pos: [160, 10, 760] as [number, number, number], size: [320, 64, 170] as [number, number, number], rot: 0.18 },
      { pos: [-340, 20, 280] as [number, number, number], size: [210, 86, 280] as [number, number, number], rot: -0.2 },
    ],
    []
  );

  const halfSpan = TRACK_CONFIG.totalHalfWidth + 0.6;

  return (
    <group>
      {/* 1. Spline Road Surface + Rapier TrimeshCollider */}
      <RigidBody type="fixed" colliders={false} friction={1.1} restitution={0}>
        <TrimeshCollider
          args={[SPLINE_TRACK.road.positions, SPLINE_TRACK.road.indices]}
        />
        <mesh geometry={SPLINE_TRACK.road.geometry} receiveShadow>
          <meshStandardMaterial map={roadTex} roughness={0.86} metalness={0.05} />
        </mesh>
      </RigidBody>

      {/* 2. Forgiving Continuous Barriers + Rapier TrimeshCollider */}
      <RigidBody
        type="fixed"
        colliders={false}
        friction={TUNING.walls.friction}
        restitution={TUNING.walls.restitution}
      >
        <TrimeshCollider
          args={[
            SPLINE_TRACK.barriers.colliderPositions,
            SPLINE_TRACK.barriers.colliderIndices,
          ]}
        />
        <mesh
          geometry={SPLINE_TRACK.barriers.visualGeometry}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#3a3d4c" roughness={0.62} metalness={0.12} />
        </mesh>
      </RigidBody>

      {/* Glowing warm-dusk barrier accent strips */}
      <mesh geometry={SPLINE_TRACK.barriers.accentGeometry}>
        <meshStandardMaterial
          color="#ff934a"
          emissive="#ff6b1a"
          emissiveIntensity={0.65}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Elevated track cliffside embankment skirt (visual only) */}
      <mesh geometry={SPLINE_TRACK.skirtGeometry} receiveShadow>
        <meshStandardMaterial color="#4e3340" roughness={0.92} side={THREE.DoubleSide} />
      </mesh>

      {/* 3. Checkpoint Arches & Start/Finish Gantry (yaw-only vertical pillars, level beams) */}
      {checkpointTransforms.map(
        ({ cp, uprightQuat, roadQuat, beamY, leftCenterY, leftH, rightCenterY, rightH }) => {
          const isStartFinish = cp.index === 0;
          const isNext = cp.index === nextCheckpoint;
          const beamColor = isStartFinish
            ? '#ff7a29'
            : isNext
              ? '#38bdf8'
              : '#ffbe6b';
          const beamIntensity = isStartFinish ? 1.5 : isNext ? 2.1 : 0.45;

          return (
            <group key={cp.index} position={cp.position}>
              {/* Upright gantry structure (yaw-only: plumb pillars, level beam) */}
              <group quaternion={uprightQuat}>
                <mesh position={[-halfSpan, leftCenterY, 0]} castShadow>
                  <boxGeometry args={[0.9, leftH, 0.9]} />
                  <meshStandardMaterial color="#252834" roughness={0.5} />
                </mesh>
                <mesh position={[halfSpan, rightCenterY, 0]} castShadow>
                  <boxGeometry args={[0.9, rightH, 0.9]} />
                  <meshStandardMaterial color="#252834" roughness={0.5} />
                </mesh>

                {/* Level overhead beam */}
                <mesh position={[0, beamY, 0]} castShadow>
                  <boxGeometry args={[halfSpan * 2 + 1.2, isStartFinish ? 1.4 : 0.85, 1.1]} />
                  <meshStandardMaterial color="#1f222d" roughness={0.45} />
                </mesh>

                {/* Emissive status bar */}
                <mesh position={[0, beamY - (isStartFinish ? 0.8 : 0.52), 0]}>
                  <boxGeometry args={[halfSpan * 2, 0.28, 1.16]} />
                  <meshStandardMaterial
                    color={beamColor}
                    emissive={beamColor}
                    emissiveIntensity={beamIntensity}
                  />
                </mesh>
              </group>

              {/* Painted Start/Finish checkered line hugs road surface */}
              {isStartFinish && (
                <group quaternion={roadQuat}>
                  <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[TRACK_CONFIG.roadHalfWidth * 2, 3.6]} />
                    <meshStandardMaterial
                      map={checkeredTex}
                      roughness={0.8}
                      polygonOffset
                      polygonOffsetFactor={-1}
                    />
                  </mesh>
                </group>
              )}
            </group>
          );
        }
      )}

      {/* 4. Hairpin & Sharp Corner Chevron Warning Boards */}
      {chevronTransforms.map((ch, idx) => (
        <group key={idx} position={ch.position} quaternion={ch.quaternion}>
          <mesh>
            <boxGeometry args={[2.8, 1.35, 0.22]} />
            <meshStandardMaterial color="#1c1f28" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0, 0.13]}>
            <boxGeometry args={[2.3, 0.72, 0.04]} />
            <meshStandardMaterial
              color={ch.isHairpin ? '#ff3b30' : '#ff9f1c'}
              emissive={ch.isHairpin ? '#ff2a1f' : '#ff8c00'}
              emissiveIntensity={ch.isHairpin ? 1.8 : 1.1}
            />
          </mesh>
        </group>
      ))}

      {/* 4b. Braking Zone Distance Boards (150m / 100m / 50m into Canyon Hairpin) */}
      {brakingBoardTransforms.map((b, idx) => (
        <group key={idx} position={b.position} quaternion={b.quaternion}>
          <mesh>
            <boxGeometry args={[2.6, 1.3, 0.16]} />
            <meshStandardMaterial color="#232630" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0, 0.09]}>
            <planeGeometry args={[2.45, 1.2]} />
            <meshStandardMaterial map={b.texture} roughness={0.45} />
          </mesh>
        </group>
      ))}

      {/* Stage 4 Low-Draw-Call Track Kit (tunnel, barrier posts, trees, grandstands, lamps) */}
      <TrackKit />

      {/* 5. Warm Sunset Sky Dome, Valley Floor & Distant Canyon Silhouettes (visual only) */}
      <mesh position={[300, 0, 0]} material={skyMaterial}>
        <sphereGeometry args={[1750, 32, 24]} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[320, -14, 0]}>
        <planeGeometry args={[3200, 3200]} />
        <meshStandardMaterial color="#4a303d" roughness={0.96} />
      </mesh>

      {mesas.map((m, idx) => (
        <mesh key={idx} position={m.pos} rotation={[0, m.rot, 0]}>
          <boxGeometry args={m.size} />
          <meshStandardMaterial color="#5e3846" roughness={0.92} />
        </mesh>
      ))}
    </group>
  );
}
