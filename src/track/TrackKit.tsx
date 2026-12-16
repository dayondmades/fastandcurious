import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SPLINE_TRACK, TRACK_CONFIG } from './trackData';

/**
 * Stage 4 Track Kit — Low Draw-Call Architectural & Foliage Props
 *
 * All derived from SPLINE_TRACK so everything aligns with the single curve:
 *   - Canyon Tunnel (merged arch shell + warm ceiling light strip: 2 draw calls)
 *   - Barrier Guardrail Posts & Reflectors (2 InstancedMeshes: 2 draw calls)
 *   - ~240 Coastal Sunset Pines (3 InstancedMeshes: 3 draw calls)
 *   - Start/Finish Grandstand & Pit Garages (~6 meshes)
 *   - Trackside Lamp Poles (2 InstancedMeshes: 2 draw calls)
 */

const TUNNEL_START_U = 0.36;
const TUNNEL_END_U = 0.44;

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a single merged spline-extruded tunnel arch (outer + inner surface)
 * and a merged overhead amber light strip along the tunnel crown.
 */
function buildTunnelGeometries() {
  const frames = SPLINE_TRACK.frames;
  const N = frames.length;
  const startIdx = Math.floor(TUNNEL_START_U * N);
  const endIdx = Math.floor(TUNNEL_END_U * N);
  const segCount = endIdx - startIdx;

  const archRadius = TRACK_CONFIG.totalHalfWidth + 1.25;
  const archBaseY = -0.4;
  const archHeightScale = 0.88; // ~9.4m crown clearance above road
  const profileSteps = 10; // semi-circle arch profile

  const ringVerts = profileSteps + 1;
  const positions = new Float32Array((segCount + 1) * ringVerts * 3);
  const indices: number[] = [];

  // Ceiling light strip (2 verts per ring)
  const stripPositions = new Float32Array((segCount + 1) * 2 * 3);
  const stripIndices: number[] = [];

  for (let s = 0; s <= segCount; s++) {
    const f = frames[(startIdx + s) % N];

    for (let p = 0; p <= profileSteps; p++) {
      const theta = (p / profileSteps) * Math.PI; // 0 (right) -> PI (left)
      const localRight = Math.cos(theta) * archRadius;
      const localUp = archBaseY + Math.sin(theta) * archRadius * archHeightScale;

      const pt = f.position
        .clone()
        .addScaledVector(f.right, localRight)
        .addScaledVector(f.up, localUp);

      const vIdx = (s * ringVerts + p) * 3;
      positions[vIdx + 0] = pt.x;
      positions[vIdx + 1] = pt.y;
      positions[vIdx + 2] = pt.z;
    }

    // Overhead amber light strip near the crown
    const crownY = archBaseY + archRadius * archHeightScale - 0.18;
    const lPt = f.position
      .clone()
      .addScaledVector(f.right, -0.55)
      .addScaledVector(f.up, crownY);
    const rPt = f.position
      .clone()
      .addScaledVector(f.right, 0.55)
      .addScaledVector(f.up, crownY);
    const sb = s * 2;
    stripPositions[sb * 3 + 0] = lPt.x;
    stripPositions[sb * 3 + 1] = lPt.y;
    stripPositions[sb * 3 + 2] = lPt.z;
    stripPositions[(sb + 1) * 3 + 0] = rPt.x;
    stripPositions[(sb + 1) * 3 + 1] = rPt.y;
    stripPositions[(sb + 1) * 3 + 2] = rPt.z;

    if (s < segCount) {
      for (let p = 0; p < profileSteps; p++) {
        const a = s * ringVerts + p;
        const b = a + 1;
        const c = a + ringVerts;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
      stripIndices.push(sb, sb + 1, sb + 2, sb + 1, sb + 3, sb + 2);
    }
  }

  const shellGeometry = new THREE.BufferGeometry();
  shellGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  shellGeometry.setIndex(indices);
  shellGeometry.computeVertexNormals();
  shellGeometry.computeBoundingSphere();

  const lightStripGeometry = new THREE.BufferGeometry();
  lightStripGeometry.setAttribute('position', new THREE.BufferAttribute(stripPositions, 3));
  lightStripGeometry.setIndex(stripIndices);
  lightStripGeometry.computeVertexNormals();
  lightStripGeometry.computeBoundingSphere();

  return { shellGeometry, lightStripGeometry };
}

export function TrackKit() {
  const postMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const reflectorMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const trunkMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const crownLowMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const crownHighMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const lampPoleMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const lampHeadMeshRef = useRef<THREE.InstancedMesh | null>(null);

  const tunnel = useMemo(() => buildTunnelGeometries(), []);

  // Precompute all instanced transforms deterministically from SPLINE_TRACK
  const kitData = useMemo(() => {
    const frames = SPLINE_TRACK.frames;
    const N = frames.length;
    const rng = mulberry32(4207);

    // 1. Barrier guardrail posts + reflectors every 5 frames (~30 m) on both sides (yaw-only upright)
    const posts: { pos: THREE.Vector3; quat: THREE.Quaternion; isCorner: boolean }[] = [];
    const worldUp = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < N; i += 5) {
      const f = frames[i];
      const yaw = Math.atan2(f.tangent.x, f.tangent.z);
      const q = new THREE.Quaternion().setFromAxisAngle(worldUp, yaw);
      const isCorner = Math.abs(f.curvature) > 0.012;
      for (const side of [-1, 1]) {
        const edgePos = f.position
          .clone()
          .addScaledVector(f.right, side * (TRACK_CONFIG.totalHalfWidth + 0.55));
        edgePos.y += 1.18; // vertical post center above its own road-edge height
        posts.push({ pos: edgePos, quat: q, isCorner });
      }
    }

    // 2. Coastal sunset pine trees placed outside the track, tunnel, and grandstand zones
    const trees: { pos: THREE.Vector3; scale: number; yaw: number }[] = [];
    const minTrackClearSq = (TRACK_CONFIG.totalHalfWidth + 7.5) ** 2;
    for (let i = 0; i < N; i += 2) {
      const f = frames[i];
      // Skip tunnel and start straight grandstand area
      if (f.u >= TUNNEL_START_U - 0.01 && f.u <= TUNNEL_END_U + 0.01) continue;
      if (f.u <= 0.11 || f.u >= 0.96) continue;

      for (const side of [-1, 1]) {
        if (rng() > 0.62) continue;
        const offset = TRACK_CONFIG.totalHalfWidth + 8.5 + rng() * 24;
        const cand = f.position
          .clone()
          .addScaledVector(f.right, side * offset)
          .add(new THREE.Vector3(0, -1.2 - rng() * 2.5, 0));

        // Verify clearance from every spline segment (sampled every 4th frame)
        let clear = true;
        for (let k = 0; k < N; k += 4) {
          const dx = cand.x - frames[k].position.x;
          const dz = cand.z - frames[k].position.z;
          if (dx * dx + dz * dz < minTrackClearSq) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;

        trees.push({
          pos: cand,
          scale: 0.78 + rng() * 0.85,
          yaw: rng() * Math.PI * 2,
        });
      }
    }

    // 3. Trackside lamp poles on Start Straight + Canyon Hairpin (yaw-only upright, level arm)
    const lamps: { pos: THREE.Vector3; quat: THREE.Quaternion; side: number }[] = [];
    for (let i = 0; i < N; i += 7) {
      const f = frames[i];
      const onStartStraight = f.u <= 0.12 || f.u >= 0.96;
      const onHairpin = f.u >= 0.62 && f.u <= 0.74;
      if (!onStartStraight && !onHairpin) continue;

      const yaw = Math.atan2(f.tangent.x, f.tangent.z);
      const q = new THREE.Quaternion().setFromAxisAngle(worldUp, yaw);
      const side = onHairpin ? -1 : i % 14 === 0 ? -1 : 1;
      const p = f.position
        .clone()
        .addScaledVector(f.right, side * (TRACK_CONFIG.totalHalfWidth + 1.4));
      lamps.push({ pos: p, quat: q, side });
    }

    return { posts, trees, lamps };
  }, []);

  // Populate InstancedMesh matrices once on mount
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // Barrier posts & reflectors
    if (postMeshRef.current && reflectorMeshRef.current) {
      kitData.posts.forEach((p, i) => {
        dummy.position.copy(p.pos);
        dummy.quaternion.copy(p.quat);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postMeshRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.copy(p.pos).add(new THREE.Vector3(0, 1.02, 0));
        dummy.updateMatrix();
        reflectorMeshRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(p.isCorner ? '#ff4d3d' : '#ffb85c');
        reflectorMeshRef.current!.setColorAt(i, color);
      });
      postMeshRef.current.instanceMatrix.needsUpdate = true;
      reflectorMeshRef.current.instanceMatrix.needsUpdate = true;
      if (reflectorMeshRef.current.instanceColor) {
        reflectorMeshRef.current.instanceColor.needsUpdate = true;
      }
    }

    // Coastal sunset pines
    if (trunkMeshRef.current && crownLowMeshRef.current && crownHighMeshRef.current) {
      kitData.trees.forEach((t, i) => {
        const s = t.scale;
        dummy.rotation.set(0, t.yaw, 0);

        dummy.position.set(t.pos.x, t.pos.y + 2.2 * s, t.pos.z);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        trunkMeshRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.pos.x, t.pos.y + 5.6 * s, t.pos.z);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        crownLowMeshRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.pos.x, t.pos.y + 8.6 * s, t.pos.z);
        dummy.scale.set(s * 0.78, s * 0.82, s * 0.78);
        dummy.updateMatrix();
        crownHighMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunkMeshRef.current.instanceMatrix.needsUpdate = true;
      crownLowMeshRef.current.instanceMatrix.needsUpdate = true;
      crownHighMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // Trackside lamp poles & glowing heads
    if (lampPoleMeshRef.current && lampHeadMeshRef.current) {
      kitData.lamps.forEach((l, i) => {
        dummy.position.set(l.pos.x, l.pos.y + 5.2, l.pos.z);
        dummy.quaternion.copy(l.quat);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampPoleMeshRef.current!.setMatrixAt(i, dummy.matrix);

        // Extend lamp arm inward toward road
        const armOffset = new THREE.Vector3(-l.side * 1.6, 10.3, 0).applyQuaternion(l.quat);
        dummy.position.copy(l.pos).add(armOffset);
        dummy.updateMatrix();
        lampHeadMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lampPoleMeshRef.current.instanceMatrix.needsUpdate = true;
      lampHeadMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [kitData]);

  useEffect(() => {
    return () => {
      tunnel.shellGeometry.dispose();
      tunnel.lightStripGeometry.dispose();
    };
  }, [tunnel]);

  return (
    <group>
      {/* 1. Canyon Tunnel (2 draw calls: arch shell + glowing ceiling light strip) */}
      <mesh geometry={tunnel.shellGeometry} receiveShadow>
        <meshStandardMaterial
          color="#3a3340"
          roughness={0.88}
          metalness={0.08}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={tunnel.lightStripGeometry}>
        <meshStandardMaterial
          color="#ffd180"
          emissive="#ff9f38"
          emissiveIntensity={2.2}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 2. Instanced Barrier Guardrail Posts & Corner Reflectors (2 draw calls) */}
      <instancedMesh
        ref={postMeshRef}
        args={[undefined, undefined, kitData.posts.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[0.22, 2.35, 0.22]} />
        <meshStandardMaterial color="#272a36" roughness={0.55} metalness={0.35} />
      </instancedMesh>
      <instancedMesh
        ref={reflectorMeshRef}
        args={[undefined, undefined, kitData.posts.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[0.32, 0.22, 0.32]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive="#ff8c38"
          emissiveIntensity={1.2}
          roughness={0.3}
        />
      </instancedMesh>

      {/* 3. Instanced Coastal Sunset Pines (~240 trees in 3 draw calls!) */}
      <instancedMesh
        ref={trunkMeshRef}
        args={[undefined, undefined, kitData.trees.length]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.26, 0.42, 4.4, 6]} />
        <meshStandardMaterial color="#3d2824" roughness={0.95} />
      </instancedMesh>
      <instancedMesh
        ref={crownLowMeshRef}
        args={[undefined, undefined, kitData.trees.length]}
        frustumCulled={false}
      >
        <coneGeometry args={[2.5, 5.2, 7]} />
        <meshStandardMaterial color="#233f3a" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={crownHighMeshRef}
        args={[undefined, undefined, kitData.trees.length]}
        frustumCulled={false}
      >
        <coneGeometry args={[2.0, 4.4, 7]} />
        <meshStandardMaterial color="#315548" roughness={0.86} />
      </instancedMesh>

      {/* 4. Instanced Trackside Sunset Lamp Poles (2 draw calls) */}
      <instancedMesh
        ref={lampPoleMeshRef}
        args={[undefined, undefined, kitData.lamps.length]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.14, 0.22, 10.4, 6]} />
        <meshStandardMaterial color="#2a2d3a" roughness={0.5} metalness={0.45} />
      </instancedMesh>
      <instancedMesh
        ref={lampHeadMeshRef}
        args={[undefined, undefined, kitData.lamps.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[2.8, 0.26, 0.65]} />
        <meshStandardMaterial
          color="#fff4d6"
          emissive="#ffbe66"
          emissiveIntensity={2.0}
        />
      </instancedMesh>

      {/* 5. Start/Finish Main Grandstand (left side of flat Start Straight, x = -22, z = 45..135) */}
      <group position={[-22, 0, 90]}>
        {/* Lower concrete base */}
        <mesh position={[0, 1.8, 0]} receiveShadow>
          <boxGeometry args={[12, 3.6, 92]} />
          <meshStandardMaterial color="#343342" roughness={0.8} />
        </mesh>
        {/* Stepped seating tiers with warm sunset spectator color bands */}
        <mesh position={[-1.5, 4.6, 0]}>
          <boxGeometry args={[9, 2.2, 88]} />
          <meshStandardMaterial color="#c95b45" roughness={0.75} />
        </mesh>
        <mesh position={[-3.2, 6.8, 0]}>
          <boxGeometry args={[6, 2.2, 88]} />
          <meshStandardMaterial color="#e09f4e" roughness={0.75} />
        </mesh>
        <mesh position={[-4.8, 9.0, 0]}>
          <boxGeometry args={[3.4, 2.2, 88]} />
          <meshStandardMaterial color="#4f7cac" roughness={0.75} />
        </mesh>
        {/* Cantilevered canopy roof */}
        <mesh position={[-1.2, 12.8, 0]} rotation={[0, 0, -0.14]} castShadow>
          <boxGeometry args={[14.5, 0.65, 96]} />
          <meshStandardMaterial color="#222530" roughness={0.45} metalness={0.35} />
        </mesh>
        {/* Glowing sunset canopy fascia strip */}
        <mesh position={[5.6, 11.75, 0]}>
          <boxGeometry args={[0.35, 0.45, 95]} />
          <meshStandardMaterial
            color="#ff9f45"
            emissive="#ff7b29"
            emissiveIntensity={1.6}
          />
        </mesh>
      </group>

      {/* 6. Pit Complex / Garages (right side of flat Start Straight, x = +22, z = 45..125) */}
      <group position={[22, 0, 85]}>
        <mesh position={[0, 3.4, 0]} receiveShadow>
          <boxGeometry args={[11, 6.8, 82]} />
          <meshStandardMaterial color="#2b2d38" roughness={0.68} metalness={0.15} />
        </mesh>
        <mesh position={[-5.6, 6.3, 0]}>
          <boxGeometry args={[0.35, 0.5, 82]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={1.3}
          />
        </mesh>
      </group>
    </group>
  );
}
