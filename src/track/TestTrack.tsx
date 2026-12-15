import { useMemo } from 'react';
import { RigidBody, CuboidCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { TUNING } from '../game/tuning';

const ARENA_HALF_X = 140;
const ARENA_HALF_Z = 90;
const WALL_HEIGHT = 2.2;
const WALL_THICKNESS = 2;

/**
 * Generates a crisp procedural asphalt + lane/grid texture for speed perception.
 */
function createAsphaltTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Base dark tarmac
  ctx.fillStyle = '#25272d';
  ctx.fillRect(0, 0, size, size);

  // Subtle asphalt grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 30 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle distance reference grid
  ctx.strokeStyle = 'rgba(255, 210, 160, 0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 24);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates a painted test-track layout on top of the flat arena
 * (long speed straight, sweeping corners, drift pad, hairpin markers).
 */
function createTrackGuideTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1316;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Outer stadium oval path (in UV pixel coords)
  const cx = w / 2;
  const cy = h / 2;
  const straightHalf = 460;
  const radius = 430;

  const drawLoop = () => {
    ctx.beginPath();
    ctx.moveTo(cx - straightHalf, cy - radius);
    ctx.lineTo(cx + straightHalf, cy - radius);
    ctx.arc(cx + straightHalf, cy, radius, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(cx - straightHalf, cy + radius);
    ctx.arc(cx - straightHalf, cy, radius, Math.PI / 2, (3 * Math.PI) / 2);
    ctx.closePath();
  };

  // Darker racing ribbon
  drawLoop();
  ctx.strokeStyle = 'rgba(18, 20, 26, 0.72)';
  ctx.lineWidth = 170;
  ctx.stroke();

  // Warm dusk-gold edge lines
  drawLoop();
  ctx.strokeStyle = 'rgba(255, 168, 76, 0.85)';
  ctx.lineWidth = 178;
  ctx.stroke();

  drawLoop();
  ctx.strokeStyle = 'rgba(28, 30, 38, 0.92)';
  ctx.lineWidth = 166;
  ctx.stroke();

  // Dashed center line
  drawLoop();
  ctx.setLineDash([32, 28]);
  ctx.strokeStyle = 'rgba(255, 240, 210, 0.45)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish chequered band at bottom straight (z = +58 corresponds to bottom straight)
  const sfX = cx;
  const sfY = cy + radius;
  const cell = 14;
  for (let row = -5; row < 5; row++) {
    for (let col = 0; col < 2; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#fff5e6' : '#181920';
      ctx.fillRect(sfX - cell + col * cell, sfY + row * cell, cell, cell);
    }
  }

  // Center drift-pad ring
  ctx.beginPath();
  ctx.arc(cx, cy, 170, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 120, 64, 0.55)';
  ctx.lineWidth = 8;
  ctx.setLineDash([20, 14]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.arc(cx, cy, 85, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 220, 140, 0.35)';
  ctx.lineWidth = 4;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  return tex;
}

export function TestTrack() {
  const asphaltTex = useMemo(() => createAsphaltTexture(), []);
  const trackGuideTex = useMemo(() => createTrackGuideTexture(), []);

  // Roadside speed-reference pylons along the straights and corners
  const pylons = useMemo(() => {
    const items: { pos: [number, number, number]; color: string }[] = [];
    for (let x = -96; x <= 96; x += 24) {
      items.push({ pos: [x, 2.2, 74], color: '#ff8a3d' });
      items.push({ pos: [x, 2.2, 42], color: '#ffd166' });
      items.push({ pos: [x, 2.2, -74], color: '#ff8a3d' });
      items.push({ pos: [x, 2.2, -42], color: '#ffd166' });
    }
    // Corner apex pylons on left & right sweepers
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + (i / 7) * Math.PI;
      items.push({
        pos: [63 + Math.cos(a) * 73, 2.2, Math.sin(a) * 73],
        color: '#ff5e5b',
      });
      items.push({
        pos: [-63 - Math.cos(a) * 73, 2.2, Math.sin(a) * 73],
        color: '#ff5e5b',
      });
    }
    return items;
  }, []);

  // Overhead speed gates on the two main straights for intense sense of speed
  const arches = useMemo(
    () => [
      { pos: [0, 0, 58] as [number, number, number], accent: '#ff7b29' },
      { pos: [-52, 0, 58] as [number, number, number], accent: '#ffc15e' },
      { pos: [52, 0, 58] as [number, number, number], accent: '#ffc15e' },
      { pos: [0, 0, -58] as [number, number, number], accent: '#ff7b29' },
      { pos: [-52, 0, -58] as [number, number, number], accent: '#ffc15e' },
      { pos: [52, 0, -58] as [number, number, number], accent: '#ffc15e' },
    ],
    []
  );

  return (
    <group>
      {/* Flat tarmac floor with Rapier collider */}
      <RigidBody type="fixed" colliders={false} friction={1.1} restitution={0}>
        <CuboidCollider args={[ARENA_HALF_X + 10, 0.5, ARENA_HALF_Z + 10]} position={[0, -0.5, 0]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[ARENA_HALF_X * 2, ARENA_HALF_Z * 2]} />
          <meshStandardMaterial map={asphaltTex} roughness={0.86} metalness={0.05} />
        </mesh>
      </RigidBody>

      {/* Painted test circuit overlay */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
        <planeGeometry args={[ARENA_HALF_X * 2, ARENA_HALF_Z * 2]} />
        <meshStandardMaterial
          map={trackGuideTex}
          transparent
          roughness={0.82}
          depthWrite={false}
        />
      </mesh>

      {/* Forgiving perimeter walls (low friction so scraping glides instead of stopping dead) */}
      <RigidBody
        type="fixed"
        colliders={false}
        friction={TUNING.walls.friction}
        restitution={TUNING.walls.restitution}
      >
        {/* North wall */}
        <CuboidCollider
          args={[ARENA_HALF_X, WALL_HEIGHT / 2, WALL_THICKNESS / 2]}
          position={[0, WALL_HEIGHT / 2, -ARENA_HALF_Z]}
        />
        <mesh position={[0, WALL_HEIGHT / 2, -ARENA_HALF_Z]} castShadow receiveShadow>
          <boxGeometry args={[ARENA_HALF_X * 2, WALL_HEIGHT, WALL_THICKNESS]} />
          <meshStandardMaterial color="#3c3f4d" roughness={0.6} />
        </mesh>

        {/* South wall */}
        <CuboidCollider
          args={[ARENA_HALF_X, WALL_HEIGHT / 2, WALL_THICKNESS / 2]}
          position={[0, WALL_HEIGHT / 2, ARENA_HALF_Z]}
        />
        <mesh position={[0, WALL_HEIGHT / 2, ARENA_HALF_Z]} castShadow receiveShadow>
          <boxGeometry args={[ARENA_HALF_X * 2, WALL_HEIGHT, WALL_THICKNESS]} />
          <meshStandardMaterial color="#3c3f4d" roughness={0.6} />
        </mesh>

        {/* East wall */}
        <CuboidCollider
          args={[WALL_THICKNESS / 2, WALL_HEIGHT / 2, ARENA_HALF_Z]}
          position={[ARENA_HALF_X, WALL_HEIGHT / 2, 0]}
        />
        <mesh position={[ARENA_HALF_X, WALL_HEIGHT / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[WALL_THICKNESS, WALL_HEIGHT, ARENA_HALF_Z * 2]} />
          <meshStandardMaterial color="#3c3f4d" roughness={0.6} />
        </mesh>

        {/* West wall */}
        <CuboidCollider
          args={[WALL_THICKNESS / 2, WALL_HEIGHT / 2, ARENA_HALF_Z]}
          position={[-ARENA_HALF_X, WALL_HEIGHT / 2, 0]}
        />
        <mesh position={[-ARENA_HALF_X, WALL_HEIGHT / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[WALL_THICKNESS, WALL_HEIGHT, ARENA_HALF_Z * 2]} />
          <meshStandardMaterial color="#3c3f4d" roughness={0.6} />
        </mesh>

        {/* Center drift-pad pylon (soft obstacle to drift around) */}
        <CuboidCollider args={[3.5, 1.5, 3.5]} position={[0, 1.5, 0]} />
        <mesh position={[0, 1.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[7, 3, 7]} />
          <meshStandardMaterial color="#ff7a33" roughness={0.45} metalness={0.2} />
        </mesh>
      </RigidBody>

      {/* Glowing wall accent strips for visual depth */}
      {[
        { pos: [0, 1.6, -ARENA_HALF_Z + 1.05] as [number, number, number], size: [ARENA_HALF_X * 2, 0.22, 0.08] as [number, number, number] },
        { pos: [0, 1.6, ARENA_HALF_Z - 1.05] as [number, number, number], size: [ARENA_HALF_X * 2, 0.22, 0.08] as [number, number, number] },
        { pos: [ARENA_HALF_X - 1.05, 1.6, 0] as [number, number, number], size: [0.08, 0.22, ARENA_HALF_Z * 2] as [number, number, number] },
        { pos: [-ARENA_HALF_X + 1.05, 1.6, 0] as [number, number, number], size: [0.08, 0.22, ARENA_HALF_Z * 2] as [number, number, number] },
      ].map((strip, idx) => (
        <mesh key={idx} position={strip.pos}>
          <boxGeometry args={strip.size} />
          <meshStandardMaterial color="#ff9248" emissive="#ff6d1f" emissiveIntensity={0.6} />
        </mesh>
      ))}

      {/* Speed-reference pylons (visual only so you can't snag on them) */}
      {pylons.map((p, idx) => (
        <group key={idx} position={p.pos}>
          <mesh castShadow>
            <boxGeometry args={[0.45, 4.4, 0.45]} />
            <meshStandardMaterial color="#2a2d37" roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.8, 0]}>
            <boxGeometry args={[0.55, 0.65, 0.55]} />
            <meshStandardMaterial color={p.color} emissive={p.color} emissiveIntensity={0.9} />
          </mesh>
        </group>
      ))}

      {/* Overhead speed arches */}
      {arches.map((arch, idx) => (
        <group key={idx} position={arch.pos}>
          <mesh position={[0, 4.5, -13]} castShadow>
            <boxGeometry args={[0.8, 9, 0.8]} />
            <meshStandardMaterial color="#2b2e3a" roughness={0.5} />
          </mesh>
          <mesh position={[0, 4.5, 13]} castShadow>
            <boxGeometry args={[0.8, 9, 0.8]} />
            <meshStandardMaterial color="#2b2e3a" roughness={0.5} />
          </mesh>
          <mesh position={[0, 8.7, 0]} castShadow>
            <boxGeometry args={[1.1, 1.0, 27]} />
            <meshStandardMaterial color="#232530" roughness={0.45} />
          </mesh>
          <mesh position={[0, 8.15, 0]}>
            <boxGeometry args={[1.16, 0.2, 26]} />
            <meshStandardMaterial color={arch.accent} emissive={arch.accent} emissiveIntensity={1.1} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
