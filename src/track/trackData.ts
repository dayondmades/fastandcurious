import * as THREE from 'three';

/**
 * Apex Dusk — Unified Spline Track Data (Stage 2+)
 *
 * One closed Catmull-Rom curve drives:
 *   1. Road surface mesh & Rapier TrimeshCollider
 *   2. Curbs & forgiving left/right barrier meshes + Rapier TrimeshCollider
 *   3. Ordered checkpoints & checkpoint-based reset spawns
 *   4. Future Stage 3 AI racing line (apex offsets + corner speed targets)
 */

export const TRACK_CONFIG = {
  /** Drivable asphalt half-width (16 m asphalt width — tight enough that corners & drifts matter, wide enough for overtakes) */
  roadHalfWidth: 8.0,
  /** Curb + runoff shoulder on each side before the barrier */
  shoulderWidth: 1.4,
  /** Total wall-to-wall half-width (18.8 m total) */
  get totalHalfWidth() {
    return this.roadHalfWidth + this.shoulderWidth;
  },
  barrierHeight: 2.2,
  barrierThickness: 1.2,
  /** Number of spline samples around the closed loop (~6.1 m per segment for ultra-smooth barriers) */
  segments: 420,
  /** Max road banking angle in radians (~6.8 deg) */
  maxBankRad: 0.12,
  /** Number of ordered checkpoints (index 0 = Start / Finish) */
  checkpointCount: 8,
} as const;

export interface TrackFrame {
  index: number;
  u: number;
  distance: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  /** Signed horizontal curvature (rad/m): > 0 right turn, < 0 left turn */
  curvature: number;
  /** Applied banking angle (rad) */
  bankRad: number;
}

export interface TrackCheckpoint {
  index: number;
  label: string;
  u: number;
  distance: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  /** Safe reset position above road surface */
  spawnPosition: THREE.Vector3;
  /** Yaw (radians) aligning car local +Z with checkpoint tangent */
  spawnYaw: number;
}

export interface AiWaypoint {
  u: number;
  distance: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  lateralOffset: number;
  targetSpeedMs: number;
}

export interface MeshColliderData {
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  indices: Uint32Array;
}

/**
 * Control points for the ~2.57 km Apex Dusk Circuit (~60-80s per lap):
 *   1. Start Straight (flat, y=0, heading -Z)
 *   2. Turn 1 Cliff Sweeper & Tightened Cliff Esses (y=14..18m, R~36-75m — requires drifting)
 *   3. Downhill Braking Straight -> Smooth Constant-Radius Canyon Hairpin (y=4m, R~45m, no kink)
 *   4. Technical Exit S-Bend & Fast Finish slingshot back to y=0
 */
const CONTROL_POINTS: [number, number, number][] = [
  // 1. Start Straight
  [0, 0, 170],
  [0, 0, 0],
  [0, 0, -170],
  // 2. Turn 1 Cliff Sweeper
  [25, 2, -255],
  [95, 6, -305],
  [180, 10, -285],
  // 3. Tightened Cliff Esses (flowing L -> R -> L along ridge)
  [240, 14, -220],
  [325, 16, -205],
  [395, 18, -260],
  [485, 18, -250],
  [550, 17, -185],
  [535, 16, -85],
  [595, 15, 5],
  [645, 13, 85],
  // 4. Downhill Braking Straight (150m / 100m / 50m braking zone)
  [645, 9, 200],
  [625, 6, 295],
  // 5. Smooth Constant-Radius 180-deg Canyon Hairpin
  [585, 4, 360],
  [525, 4, 385],
  [465, 4, 345],
  [450, 4, 270],
  // 6. Technical Exit S-Bend & Fast Finish
  [420, 5, 170],
  [330, 4, 140],
  [260, 3, 215],
  [190, 2, 295],
  [90, 1, 310],
  [20, 0, 260],
];

const CHECKPOINT_SPECS: { u: number; label: string }[] = [
  { u: 0.04, label: 'START / FINISH' },
  { u: 0.18, label: 'TURN 1 SWEEPER' },
  { u: 0.32, label: 'CLIFF ESSES' },
  { u: 0.45, label: 'RIDGE CHICANE' },
  { u: 0.58, label: 'BRAKING ZONE' },
  { u: 0.69, label: 'HAIRPIN APEX' },
  { u: 0.81, label: 'CANYON S-BEND' },
  { u: 0.93, label: 'FAST FINISH' },
];

const BRAKING_BOARD_SPECS: { u: number; distanceLabel: string }[] = [
  { u: 0.56, distanceLabel: '150' },
  { u: 0.59, distanceLabel: '100' },
  { u: 0.62, distanceLabel: '50' },
];

const WORLD_UP = new THREE.Vector3(0, 1, 0);

function buildSplineTrack() {
  const controlVectors = CONTROL_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(controlVectors, true, 'centripetal', 0.5);
  const totalLength = curve.getLength();
  const N = TRACK_CONFIG.segments;

  // 1. Sample positions & tangents uniformly by arc length
  const rawPositions: THREE.Vector3[] = [];
  const rawTangents: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const u = i / N;
    rawPositions.push(curve.getPointAt(u));
    rawTangents.push(curve.getTangentAt(u).normalize());
  }

  // 2. Compute signed horizontal curvature at each sample
  const rawCurvature = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const prevT = rawTangents[(i - 1 + N) % N];
    const nextT = rawTangents[(i + 1) % N];
    const ds = (2 * totalLength) / N;

    const ax = prevT.x;
    const az = prevT.z;
    const bx = nextT.x;
    const bz = nextT.z;
    const aLen = Math.hypot(ax, az) || 1;
    const bLen = Math.hypot(bx, bz) || 1;
    const dot = THREE.MathUtils.clamp((ax * bx + az * bz) / (aLen * bLen), -1, 1);
    const angle = Math.acos(dot);
    // In Three.js XZ (right = tangent x worldUp):
    // Turning right means nextT has positive dot with prevRight = (-az, ax)
    // Wait: prevT x (0,1,0) = (-az, 0, ax). Dot with nextT = -az*bx + ax*bz.
    const crossSign = -az * bx + ax * bz >= 0 ? 1 : -1;
    rawCurvature[i] = (crossSign * angle) / ds;
  }

  // 3. Smooth banking angle derived from curvature (tilts road gently into corners)
  const smoothBank = new Float32Array(N);
  const bankWindow = 6;
  for (let i = 0; i < N; i++) {
    let sum = 0;
    for (let k = -bankWindow; k <= bankWindow; k++) {
      sum += rawCurvature[(i + k + N) % N];
    }
    const avgCurv = sum / (bankWindow * 2 + 1);
    // Right turn (curv > 0) -> lower right edge / raise left edge -> negative bank around tangent?
    // Let's verify: rightBanked = right*cos(b) + up*sin(b).
    // For right turn, outer edge is LEFT (-right), so we want left HIGHER and right LOWER -> sin(b) < 0!
    smoothBank[i] = THREE.MathUtils.clamp(
      -avgCurv * 4.5,
      -TRACK_CONFIG.maxBankRad,
      TRACK_CONFIG.maxBankRad
    );
  }

  // 4. Construct twist-free banked TrackFrames
  const frames: TrackFrame[] = [];
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const position = rawPositions[i];
    const tangent = rawTangents[i];

    // Flat right = normalize(tangent x WORLD_UP)
    const flatRight = new THREE.Vector3().crossVectors(tangent, WORLD_UP).normalize();
    const flatUp = new THREE.Vector3().crossVectors(flatRight, tangent).normalize();

    const bankRad = smoothBank[i];
    const cosB = Math.cos(bankRad);
    const sinB = Math.sin(bankRad);

    const right = new THREE.Vector3()
      .addScaledVector(flatRight, cosB)
      .addScaledVector(flatUp, sinB)
      .normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    frames.push({
      index: i,
      u,
      distance: u * totalLength,
      position,
      tangent,
      right,
      up,
      curvature: rawCurvature[i],
      bankRad,
    });
  }

  // Helper to get interpolated frame at any u in [0, 1)
  const getFrameAt = (uRaw: number): TrackFrame => {
    const u = ((uRaw % 1) + 1) % 1;
    const fIdx = u * N;
    const i0 = Math.floor(fIdx) % N;
    const i1 = (i0 + 1) % N;
    const alpha = fIdx - Math.floor(fIdx);

    const a = frames[i0];
    const b = frames[i1];
    const position = a.position.clone().lerp(b.position, alpha);
    const tangent = a.tangent.clone().lerp(b.tangent, alpha).normalize();
    const right = a.right.clone().lerp(b.right, alpha).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    const curvature = THREE.MathUtils.lerp(a.curvature, b.curvature, alpha);
    const bankRad = THREE.MathUtils.lerp(a.bankRad, b.bankRad, alpha);

    return {
      index: i0,
      u,
      distance: u * totalLength,
      position,
      tangent,
      right,
      up,
      curvature,
      bankRad,
    };
  };

  // 5. Ordered Checkpoints (derived from the same curve)
  const checkpoints: TrackCheckpoint[] = CHECKPOINT_SPECS.map((spec, idx) => {
    const f = getFrameAt(spec.u);
    const spawnPosition = f.position.clone().addScaledVector(f.up, 0.9);
    const spawnYaw = Math.atan2(f.tangent.x, f.tangent.z);
    return {
      index: idx,
      label: spec.label,
      u: spec.u,
      distance: f.distance,
      position: f.position,
      tangent: f.tangent,
      right: f.right,
      up: f.up,
      spawnPosition,
      spawnYaw,
    };
  });

  // 6. Future Stage 3 AI Racing Line (apex-hugging offset + corner speed targets)
  const aiRacingLine: AiWaypoint[] = frames.map((f) => {
    // Hug the inside of corners (capped well inside the asphalt)
    const maxOffset = TRACK_CONFIG.roadHalfWidth * 0.55;
    const lateralOffset = THREE.MathUtils.clamp(f.curvature * 140, -maxOffset, maxOffset);
    const position = f.position.clone().addScaledVector(f.right, lateralOffset);
    const absCurv = Math.abs(f.curvature);
    // Estimate comfortable corner speed from lateral grip budget
    const cornerSpeed = absCurv > 0.002 ? Math.sqrt(26 / absCurv) : 65;
    const targetSpeedMs = THREE.MathUtils.clamp(cornerSpeed, 22, 62);
    return {
      u: f.u,
      distance: f.distance,
      position,
      tangent: f.tangent.clone(),
      lateralOffset,
      targetSpeedMs,
    };
  });

  // 7. Build Road Surface Geometry + Trimesh Collider Data (wall-to-wall so zero gaps)
  const buildRoadSurface = (): MeshColliderData => {
    const halfW = TRACK_CONFIG.totalHalfWidth;
    const vertCount = (N + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = new Uint32Array(N * 6);

    for (let i = 0; i <= N; i++) {
      const f = frames[i % N];
      const dist = i === N ? totalLength : f.distance;
      const vCoord = dist / 14; // Repeat texture every 14 m

      const left = f.position.clone().addScaledVector(f.right, -halfW);
      const right = f.position.clone().addScaledVector(f.right, halfW);

      const base = i * 2;
      positions[base * 3 + 0] = left.x;
      positions[base * 3 + 1] = left.y;
      positions[base * 3 + 2] = left.z;
      normals[base * 3 + 0] = f.up.x;
      normals[base * 3 + 1] = f.up.y;
      normals[base * 3 + 2] = f.up.z;
      uvs[base * 2 + 0] = 0;
      uvs[base * 2 + 1] = vCoord;

      positions[(base + 1) * 3 + 0] = right.x;
      positions[(base + 1) * 3 + 1] = right.y;
      positions[(base + 1) * 3 + 2] = right.z;
      normals[(base + 1) * 3 + 0] = f.up.x;
      normals[(base + 1) * 3 + 1] = f.up.y;
      normals[(base + 1) * 3 + 2] = f.up.z;
      uvs[(base + 1) * 2 + 0] = 1;
      uvs[(base + 1) * 2 + 1] = vCoord;

      if (i < N) {
        const a = base;
        const b = base + 1;
        const c = base + 2;
        const d = base + 3;
        // Counter-clockwise viewed from +up: (a, b, c) and (b, d, c)
        const idxOff = i * 6;
        indices[idxOff + 0] = a;
        indices[idxOff + 1] = b;
        indices[idxOff + 2] = c;
        indices[idxOff + 3] = b;
        indices[idxOff + 4] = d;
        indices[idxOff + 5] = c;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();

    return { geometry, positions, indices };
  };

  // 8. Build Road Skirt / Embankment (visual foundation underneath the elevated cliff track)
  const buildTrackSkirt = (): THREE.BufferGeometry => {
    const halfW = TRACK_CONFIG.totalHalfWidth + TRACK_CONFIG.barrierThickness;
    const dropDepth = 26;
    const vertsPerSide = (N + 1) * 2;
    const positions = new Float32Array(vertsPerSide * 2 * 3);
    const indices = new Uint32Array(N * 6 * 2);

    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1;
      const vOffset = side * vertsPerSide;
      const iOffset = side * N * 6;

      for (let i = 0; i <= N; i++) {
        const f = frames[i % N];
        const top = f.position
          .clone()
          .addScaledVector(f.right, sign * halfW)
          .addScaledVector(f.up, -0.05);
        const bottom = top.clone().setY(Math.min(top.y - dropDepth, -8));

        const b = vOffset + i * 2;
        positions[b * 3 + 0] = top.x;
        positions[b * 3 + 1] = top.y;
        positions[b * 3 + 2] = top.z;

        positions[(b + 1) * 3 + 0] = bottom.x;
        positions[(b + 1) * 3 + 1] = bottom.y;
        positions[(b + 1) * 3 + 2] = bottom.z;

        if (i < N) {
          const idx = iOffset + i * 6;
          if (side === 0) {
            indices[idx + 0] = b;
            indices[idx + 1] = b + 2;
            indices[idx + 2] = b + 1;
            indices[idx + 3] = b + 1;
            indices[idx + 4] = b + 2;
            indices[idx + 5] = b + 3;
          } else {
            indices[idx + 0] = b;
            indices[idx + 1] = b + 1;
            indices[idx + 2] = b + 2;
            indices[idx + 3] = b + 1;
            indices[idx + 4] = b + 3;
            indices[idx + 5] = b + 2;
          }
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  };

  // 9. Build Continuous Left & Right Forgiving Barriers (visual + TrimeshCollider + glowing dusk strips)
  const buildBarriers = (): {
    visualGeometry: THREE.BufferGeometry;
    colliderPositions: Float32Array;
    colliderIndices: Uint32Array;
    accentGeometry: THREE.BufferGeometry;
  } => {
    const innerEdge = TRACK_CONFIG.totalHalfWidth;
    const thickness = TRACK_CONFIG.barrierThickness;
    const height = TRACK_CONFIG.barrierHeight;

    // 4 cross-section vertices per ring per side (inner-bottom, inner-top, outer-top, outer-bottom)
    // Visual + collider share the exact same closed prism walls
    const ringVerts = 4;
    const vertsPerSide = (N + 1) * ringVerts;
    const positions = new Float32Array(vertsPerSide * 2 * 3);
    // 3 visible/collidable faces per segment (inner face, top face, outer face) = 6 triangles = 18 indices
    const indices = new Uint32Array(N * 18 * 2);

    // Glowing accent strip along the inner face of both barriers
    const stripVertsPerSide = (N + 1) * 2;
    const stripPositions = new Float32Array(stripVertsPerSide * 2 * 3);
    const stripIndices = new Uint32Array(N * 6 * 2);

    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1; // -1 = left barrier, +1 = right barrier
      const vOffset = side * vertsPerSide;
      const iOffset = side * N * 18;
      const svOffset = side * stripVertsPerSide;
      const siOffset = side * N * 6;

      for (let i = 0; i <= N; i++) {
        const f = frames[i % N];
        const innerBot = f.position
          .clone()
          .addScaledVector(f.right, sign * innerEdge)
          .addScaledVector(f.up, -0.35);
        const innerTop = f.position
          .clone()
          .addScaledVector(f.right, sign * innerEdge)
          .addScaledVector(f.up, height);
        const outerTop = f.position
          .clone()
          .addScaledVector(f.right, sign * (innerEdge + thickness))
          .addScaledVector(f.up, height);
        const outerBot = f.position
          .clone()
          .addScaledVector(f.right, sign * (innerEdge + thickness))
          .addScaledVector(f.up, -0.35);

        const base = vOffset + i * ringVerts;
        const pts = [innerBot, innerTop, outerTop, outerBot];
        for (let k = 0; k < 4; k++) {
          positions[(base + k) * 3 + 0] = pts[k].x;
          positions[(base + k) * 3 + 1] = pts[k].y;
          positions[(base + k) * 3 + 2] = pts[k].z;
        }

        // Accent strip slightly proud of inner face at y = 1.35..1.62
        const stripLo = f.position
          .clone()
          .addScaledVector(f.right, sign * (innerEdge - 0.04))
          .addScaledVector(f.up, 1.32);
        const stripHi = f.position
          .clone()
          .addScaledVector(f.right, sign * (innerEdge - 0.04))
          .addScaledVector(f.up, 1.56);
        const sb = svOffset + i * 2;
        stripPositions[sb * 3 + 0] = stripLo.x;
        stripPositions[sb * 3 + 1] = stripLo.y;
        stripPositions[sb * 3 + 2] = stripLo.z;
        stripPositions[(sb + 1) * 3 + 0] = stripHi.x;
        stripPositions[(sb + 1) * 3 + 1] = stripHi.y;
        stripPositions[(sb + 1) * 3 + 2] = stripHi.z;

        if (i < N) {
          const next = base + ringVerts;
          let ptr = iOffset + i * 18;
          // Connect faces: (0->1 inner), (1->2 top), (2->3 outer)
          const faces: [number, number][] = [
            [0, 1],
            [1, 2],
            [2, 3],
          ];
          for (const [k0, k1] of faces) {
            if (side === 0) {
              // Left barrier: inner face normal points +right (into track)
              indices[ptr++] = base + k0;
              indices[ptr++] = next + k0;
              indices[ptr++] = base + k1;
              indices[ptr++] = base + k1;
              indices[ptr++] = next + k0;
              indices[ptr++] = next + k1;
            } else {
              // Right barrier: inner face normal points -right (into track)
              indices[ptr++] = base + k0;
              indices[ptr++] = base + k1;
              indices[ptr++] = next + k0;
              indices[ptr++] = base + k1;
              indices[ptr++] = next + k1;
              indices[ptr++] = next + k0;
            }
          }

          let sPtr = siOffset + i * 6;
          if (side === 0) {
            stripIndices[sPtr++] = sb;
            stripIndices[sPtr++] = sb + 2;
            stripIndices[sPtr++] = sb + 1;
            stripIndices[sPtr++] = sb + 1;
            stripIndices[sPtr++] = sb + 2;
            stripIndices[sPtr++] = sb + 3;
          } else {
            stripIndices[sPtr++] = sb;
            stripIndices[sPtr++] = sb + 1;
            stripIndices[sPtr++] = sb + 2;
            stripIndices[sPtr++] = sb + 1;
            stripIndices[sPtr++] = sb + 3;
            stripIndices[sPtr++] = sb + 2;
          }
        }
      }
    }

    const visualGeometry = new THREE.BufferGeometry();
    visualGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    visualGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
    visualGeometry.computeVertexNormals();
    visualGeometry.computeBoundingSphere();

    const accentGeometry = new THREE.BufferGeometry();
    accentGeometry.setAttribute('position', new THREE.BufferAttribute(stripPositions, 3));
    accentGeometry.setIndex(new THREE.BufferAttribute(stripIndices, 1));
    accentGeometry.computeVertexNormals();
    accentGeometry.computeBoundingSphere();

    return {
      visualGeometry,
      colliderPositions: positions,
      colliderIndices: indices,
      accentGeometry,
    };
  };

  // 10. Identify sharp corner outer-barrier chevron placements (hairpin + tight sweepers)
  const cornerChevrons: { position: THREE.Vector3; lookAt: THREE.Vector3; isHairpin: boolean }[] = [];
  for (let i = 0; i < N; i += 4) {
    const f = frames[i];
    const absCurv = Math.abs(f.curvature);
    if (absCurv > 0.013) {
      // Place on the OUTSIDE of the turn (if turning right, outside is left = -right)
      const outsideSign = f.curvature > 0 ? -1 : 1;
      const pos = f.position
        .clone()
        .addScaledVector(f.right, outsideSign * (TRACK_CONFIG.totalHalfWidth + 0.35))
        .addScaledVector(f.up, 2.7);
      // Face toward oncoming cars
      const lookAt = pos.clone().addScaledVector(f.tangent, -10).addScaledVector(f.right, -outsideSign * 4);
      cornerChevrons.push({
        position: pos,
        lookAt,
        isHairpin: absCurv > 0.022,
      });
    }
  }

  // 11. Braking zone distance boards (150m / 100m / 50m) approaching Canyon Hairpin
  const brakingBoards = BRAKING_BOARD_SPECS.map((spec) => {
    const f = getFrameAt(spec.u);
    const pos = f.position
      .clone()
      .addScaledVector(f.right, -(TRACK_CONFIG.totalHalfWidth + 0.5))
      .addScaledVector(f.up, 2.8);
    const lookAt = pos.clone().addScaledVector(f.tangent, -12);
    return {
      position: pos,
      lookAt,
      distanceLabel: spec.distanceLabel,
    };
  });

  const road = buildRoadSurface();
  const skirtGeometry = buildTrackSkirt();
  const barriers = buildBarriers();

  return {
    curve,
    totalLength,
    frames,
    checkpoints,
    aiRacingLine,
    road,
    skirtGeometry,
    barriers,
    cornerChevrons,
    brakingBoards,
    getFrameAt,
  };
}

export const SPLINE_TRACK = buildSplineTrack();

const _deltaPrev = new THREE.Vector3();
const _deltaCurr = new THREE.Vector3();

/**
 * Returns the interpolated crossing fraction t in [0, 1] when a car moving from
 * prevPos -> currPos crosses the given checkpoint gate in the forward direction,
 * or null if it did not cross. Used to order same-frame finishes accurately.
 */
export function getCheckpointCrossingFraction(
  prevPos: THREE.Vector3,
  currPos: THREE.Vector3,
  cp: TrackCheckpoint
): number | null {
  _deltaPrev.subVectors(prevPos, cp.position);
  _deltaCurr.subVectors(currPos, cp.position);

  const prevAlong = _deltaPrev.dot(cp.tangent);
  const currAlong = _deltaCurr.dot(cp.tangent);

  // Must cross from behind (<= 0) to ahead (> 0) within a reasonable single-step window
  if (!(prevAlong <= 0 && currAlong > 0 && currAlong - prevAlong < 20)) {
    return null;
  }

  const lateral = Math.abs(_deltaCurr.dot(cp.right));
  const vertical = Math.abs(_deltaCurr.dot(cp.up));

  if (lateral > TRACK_CONFIG.totalHalfWidth + 4.0 || vertical > 8.0) {
    return null;
  }

  const denom = currAlong - prevAlong;
  if (denom <= 1e-6) return 1;
  return THREE.MathUtils.clamp(-prevAlong / denom, 0, 1);
}

/**
 * Checks whether a car moving from prevPos -> currPos crossed the given checkpoint
 * gate in the forward direction (within the track corridor).
 */
export function hasCrossedCheckpoint(
  prevPos: THREE.Vector3,
  currPos: THREE.Vector3,
  cp: TrackCheckpoint
): boolean {
  return getCheckpointCrossingFraction(prevPos, currPos, cp) !== null;
}
