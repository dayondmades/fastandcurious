import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { playerCarState } from '../car/carState';
import { useGameStore } from '../game/store';

const MAX_PARTICLES = 300;
const MAX_SKIDS = 220;

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _rearLeft = new THREE.Vector3();
const _rearRight = new THREE.Vector3();
const _spawnPos = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Stage 5 Object-Pooled In-World Effects (zero per-frame allocations):
 *   - Boost blue-orange exhaust flames + twin side speed light streaks
 *   - Unified 300-particle pool (drift smoke, wall-scrape sparks, shoulder dust)
 *   - 220-quad pooled skid-mark ring buffer under rear tyres
 */
export function WorldFx() {
  const boostGroupRef = useRef<THREE.Group | null>(null);
  const flameLeftRef = useRef<THREE.Mesh | null>(null);
  const flameRightRef = useRef<THREE.Mesh | null>(null);
  const streakLeftRef = useRef<THREE.Mesh | null>(null);
  const streakRightRef = useRef<THREE.Mesh | null>(null);

  const particleMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const skidMeshRef = useRef<THREE.InstancedMesh | null>(null);

  // Pre-allocated typed-array particle pool (MAX_PARTICLES = 300)
  const pool = useRef({
    px: new Float32Array(MAX_PARTICLES),
    py: new Float32Array(MAX_PARTICLES),
    pz: new Float32Array(MAX_PARTICLES),
    vx: new Float32Array(MAX_PARTICLES),
    vy: new Float32Array(MAX_PARTICLES),
    vz: new Float32Array(MAX_PARTICLES),
    age: new Float32Array(MAX_PARTICLES),
    life: new Float32Array(MAX_PARTICLES),
    size: new Float32Array(MAX_PARTICLES),
    grow: new Float32Array(MAX_PARTICLES),
    gravity: new Float32Array(MAX_PARTICLES),
    cursor: 0,
    smokeTimer: 0,
    sparkTimer: 0,
    dustTimer: 0,
    skidTimer: 0,
    skidCursor: 0,
    flickerTime: 0,
  });

  // Hide all pooled instances initially
  useEffect(() => {
    _dummy.position.set(0, -500, 0);
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    if (particleMeshRef.current) {
      for (let i = 0; i < MAX_PARTICLES; i++) {
        particleMeshRef.current.setMatrixAt(i, _dummy.matrix);
        particleMeshRef.current.setColorAt(i, _color.set('#ffffff'));
      }
      particleMeshRef.current.instanceMatrix.needsUpdate = true;
      if (particleMeshRef.current.instanceColor) {
        particleMeshRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (skidMeshRef.current) {
      for (let i = 0; i < MAX_SKIDS; i++) {
        skidMeshRef.current.setMatrixAt(i, _dummy.matrix);
      }
      skidMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, []);

  const emitParticle = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    grow: number,
    gravity: number,
    hexColor: string
  ) => {
    const p = pool.current;
    const i = p.cursor;
    p.cursor = (i + 1) % MAX_PARTICLES;
    p.px[i] = x;
    p.py[i] = y;
    p.pz[i] = z;
    p.vx[i] = vx;
    p.vy[i] = vy;
    p.vz[i] = vz;
    p.age[i] = 0.001;
    p.life[i] = life;
    p.size[i] = size;
    p.grow[i] = grow;
    p.gravity[i] = gravity;

    if (particleMeshRef.current) {
      _color.set(hexColor);
      particleMeshRef.current.setColorAt(i, _color);
      if (particleMeshRef.current.instanceColor) {
        particleMeshRef.current.instanceColor.needsUpdate = true;
      }
    }
  };

  const emitSkid = (x: number, y: number, z: number, yaw: number) => {
    if (!skidMeshRef.current) return;
    const p = pool.current;
    const i = p.skidCursor;
    p.skidCursor = (i + 1) % MAX_SKIDS;
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(-Math.PI / 2, 0, yaw);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    skidMeshRef.current.setMatrixAt(i, _dummy.matrix);
    skidMeshRef.current.instanceMatrix.needsUpdate = true;
  };

  useFrame((_, rawDelta) => {
    const store = useGameStore.getState();
    if (store.isPaused || store.isPortraitBlocked || store.racePhase === 'menu') return;

    const dt = Math.min(rawDelta, 0.05);
    const p = pool.current;
    p.flickerTime += dt * 45;

    // 1. Sync Boost Exhaust Flames & Side Light Streaks
    if (boostGroupRef.current) {
      boostGroupRef.current.position.copy(playerCarState.position);
      boostGroupRef.current.quaternion.copy(playerCarState.quaternion);
      const showBoost = playerCarState.isBoosting;
      boostGroupRef.current.visible = showBoost;
      if (showBoost) {
        const pulse = 0.85 + Math.sin(p.flickerTime) * 0.28 + playerCarState.boostPulse * 0.45;
        if (flameLeftRef.current && flameRightRef.current) {
          flameLeftRef.current.scale.set(1, pulse, 1);
          flameRightRef.current.scale.set(1, pulse * 0.94, 1);
        }
        if (streakLeftRef.current && streakRightRef.current) {
          const streakLen = 0.9 + Math.min(1, playerCarState.speedMs / 65) * 0.8;
          streakLeftRef.current.scale.set(1, 1, streakLen);
          streakRightRef.current.scale.set(1, 1, streakLen);
        }
      }
    }

    // Compute world rear-tyre contact positions (zero allocation)
    _rearLeft
      .set(0.92, -0.62, -1.35)
      .applyQuaternion(playerCarState.quaternion)
      .add(playerCarState.position);
    _rearRight
      .set(-0.92, -0.62, -1.35)
      .applyQuaternion(playerCarState.quaternion)
      .add(playerCarState.position);

    const carYaw = Math.atan2(playerCarState.forward.x, playerCarState.forward.z);

    // 2. Drift Tyre Smoke + Skid Marks
    if (
      playerCarState.groundedWheels >= 2 &&
      playerCarState.speedMs > 9 &&
      (playerCarState.isDrifting || Math.abs(playerCarState.lateralSpeedMs) > 3.2)
    ) {
      p.smokeTimer += dt;
      if (p.smokeTimer >= 0.032) {
        p.smokeTimer = 0;
        const jx = (Math.random() - 0.5) * 1.4;
        const jz = (Math.random() - 0.5) * 1.4;
        emitParticle(
          _rearLeft.x,
          _rearLeft.y + 0.08,
          _rearLeft.z,
          jx,
          1.1 + Math.random() * 0.6,
          jz,
          0.55,
          0.26,
          1.9,
          -0.2,
          '#d4c4bd'
        );
        emitParticle(
          _rearRight.x,
          _rearRight.y + 0.08,
          _rearRight.z,
          -jx,
          1.1 + Math.random() * 0.6,
          -jz,
          0.55,
          0.26,
          1.9,
          -0.2,
          '#d4c4bd'
        );
      }

      p.skidTimer += dt;
      if (p.skidTimer >= 0.038) {
        p.skidTimer = 0;
        emitSkid(_rearLeft.x, _rearLeft.y + 0.03, _rearLeft.z, carYaw);
        emitSkid(_rearRight.x, _rearRight.y + 0.03, _rearRight.z, carYaw);
      }
    }

    // 3. Wall Scrape & Impact Sparks
    if (playerCarState.isWallScraping || playerCarState.impactShake > 0.32) {
      p.sparkTimer += dt;
      if (p.sparkTimer >= 0.022) {
        p.sparkTimer = 0;
        const side = playerCarState.scrapeSide || 1;
        _spawnPos
          .set(-side * 1.02, -0.1, (Math.random() - 0.5) * 2.2)
          .applyQuaternion(playerCarState.quaternion)
          .add(playerCarState.position);
        const burst = playerCarState.impactShake > 0.35 ? 3 : 2;
        for (let k = 0; k < burst; k++) {
          emitParticle(
            _spawnPos.x,
            _spawnPos.y,
            _spawnPos.z,
            -playerCarState.forward.x * 5 + (Math.random() - 0.5) * 6,
            2.2 + Math.random() * 3.5,
            -playerCarState.forward.z * 5 + (Math.random() - 0.5) * 6,
            0.34,
            0.1,
            -0.2,
            9.5,
            k % 2 === 0 ? '#ffd166' : '#ff7b29'
          );
        }
      }
    }

    // 4. Shoulder / Curb-Edge Dust
    if (playerCarState.offRoadWheels && playerCarState.groundedWheels >= 2) {
      p.dustTimer += dt;
      if (p.dustTimer >= 0.055) {
        p.dustTimer = 0;
        const wheel = playerCarState.scrapeSide >= 0 ? _rearRight : _rearLeft;
        emitParticle(
          wheel.x,
          wheel.y + 0.1,
          wheel.z,
          (Math.random() - 0.5) * 2.2,
          1.4 + Math.random() * 0.9,
          (Math.random() - 0.5) * 2.2,
          0.52,
          0.32,
          1.6,
          0.6,
          '#a87b64'
        );
      }
    }

    // 5. Step & render pooled particles
    if (particleMeshRef.current) {
      let dirty = false;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        if (p.age[i] <= 0) continue;
        dirty = true;
        p.age[i] += dt;
        if (p.age[i] >= p.life[i]) {
          p.age[i] = 0;
          _dummy.position.set(0, -500, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          particleMeshRef.current.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const t = p.age[i] / p.life[i];
        p.vy[i] -= p.gravity[i] * dt;
        p.px[i] += p.vx[i] * dt;
        p.py[i] += p.vy[i] * dt;
        p.pz[i] += p.vz[i] * dt;

        const scale = Math.max(0.01, (p.size[i] + p.grow[i] * t * p.size[i]) * (1 - t * 0.72));
        _dummy.position.set(p.px[i], p.py[i], p.pz[i]);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(scale, scale, scale);
        _dummy.updateMatrix();
        particleMeshRef.current.setMatrixAt(i, _dummy.matrix);
      }
      if (dirty) {
        particleMeshRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    // Suppress unused _up lint
    void _up;
  });

  return (
    <group>
      {/* Boost Exhaust Flames (blue core + orange outer) & Twin Side Light Streaks */}
      <group ref={boostGroupRef} visible={false}>
        {/* Left & Right Exhaust Flames */}
        <mesh
          ref={flameLeftRef}
          position={[0.42, -0.34, -2.55]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <coneGeometry args={[0.17, 1.35, 8]} />
          <meshBasicMaterial
            color="#38bdf8"
            transparent
            opacity={0.92}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh
          ref={flameRightRef}
          position={[-0.42, -0.34, -2.55]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <coneGeometry args={[0.17, 1.35, 8]} />
          <meshBasicMaterial
            color="#ff8c38"
            transparent
            opacity={0.92}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        {/* Outer orange flame sheaths */}
        <mesh position={[0.42, -0.34, -2.32]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.24, 0.85, 8]} />
          <meshBasicMaterial
            color="#ff6b1a"
            transparent
            opacity={0.55}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[-0.42, -0.34, -2.32]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.24, 0.85, 8]} />
          <meshBasicMaterial
            color="#38bdf8"
            transparent
            opacity={0.55}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>

        {/* Side boost light streaks */}
        <mesh ref={streakLeftRef} position={[1.18, -0.18, -1.2]}>
          <boxGeometry args={[0.04, 0.05, 3.6]} />
          <meshBasicMaterial
            color="#7dd3fc"
            transparent
            opacity={0.78}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh ref={streakRightRef} position={[-1.18, -0.18, -1.2]}>
          <boxGeometry args={[0.04, 0.05, 3.6]} />
          <meshBasicMaterial
            color="#7dd3fc"
            transparent
            opacity={0.78}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Pooled 300-particle InstancedMesh (drift smoke, wall sparks, shoulder dust) */}
      <instancedMesh
        ref={particleMeshRef}
        args={[undefined, undefined, MAX_PARTICLES]}
        frustumCulled={false}
      >
        <icosahedronGeometry args={[1, 0]} />
        <meshBasicMaterial transparent opacity={0.78} depthWrite={false} />
      </instancedMesh>

      {/* Pooled 220-quad Skid Marks InstancedMesh */}
      <instancedMesh
        ref={skidMeshRef}
        args={[undefined, undefined, MAX_SKIDS]}
        frustumCulled={false}
      >
        <planeGeometry args={[0.32, 1.35]} />
        <meshBasicMaterial
          color="#121318"
          transparent
          opacity={0.48}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </instancedMesh>
    </group>
  );
}
