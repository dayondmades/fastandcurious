import * as THREE from 'three';
import { SPLINE_TRACK, TRACK_CONFIG } from '../track/trackData';
import type { AiPersonality, RacerLiveState, RivalConfig } from '../game/raceRegistry';

export interface AiControlOutput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  boost: boolean;
  drift: boolean;
}

interface PersonalityProfile {
  lookaheadBrakeSteps: number;
  cornerSpeedScale: number;
  brakeGain: number;
  steerGain: number;
  launchRampSec: number;
  overtakeShift: number;
}

const PROFILES: Record<AiPersonality, PersonalityProfile> = {
  aggressive: {
    lookaheadBrakeSteps: 16,
    cornerSpeedScale: 0.90,
    brakeGain: 1.15,
    steerGain: 1.85,
    launchRampSec: 1.1,
    overtakeShift: 3.5,
  },
  smooth: {
    lookaheadBrakeSteps: 20,
    cornerSpeedScale: 0.84,
    brakeGain: 0.95,
    steerGain: 1.6,
    launchRampSec: 1.4,
    overtakeShift: 3.1,
  },
  'late-braker': {
    lookaheadBrakeSteps: 13,
    cornerSpeedScale: 0.87,
    brakeGain: 1.35,
    steerGain: 1.75,
    launchRampSec: 1.25,
    overtakeShift: 3.3,
  },
};

export interface AiBrainState {
  smoothLateralOffset: number;
  stuckTimer: number;
}

const _targetPos = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _relOther = new THREE.Vector3();

/**
 * Computes steering, throttle, braking, and mild catch-up for an AI rival
 * following SPLINE_TRACK.aiRacingLine while avoiding & overtaking other cars.
 */
export function computeAiControls(
  cfg: RivalConfig,
  self: RacerLiveState,
  allRacers: readonly RacerLiveState[],
  brain: AiBrainState,
  raceTimeSec: number,
  dt: number
): AiControlOutput {
  const profile = PROFILES[cfg.personality];
  const frames = SPLINE_TRACK.frames;
  const aiLine = SPLINE_TRACK.aiRacingLine;
  const N = frames.length;
  const idx = self.frameIndex;

  // 1. Speed-scaled lookahead along aiRacingLine
  const lookSteps = Math.round(THREE.MathUtils.clamp(4 + self.speedMs * 0.08, 4, 8));
  const targetIdx = (idx + lookSteps) % N;
  const targetFrame = frames[targetIdx];
  const targetWp = aiLine[targetIdx];

  // 2. Scan upcoming corners for braking speed target
  let minCornerSpeed = 55;
  for (let k = 2; k <= profile.lookaheadBrakeSteps; k++) {
    const wp = aiLine[(idx + k) % N];
    if (wp.targetSpeedMs < minCornerSpeed) {
      minCornerSpeed = wp.targetSpeedMs;
    }
  }

  // 3. Mild catch-up relative to player (subtle ±4-6% band so races stay close without feeling fake)
  const player = allRacers.find((r) => r.isPlayer);
  let catchupScale = 1.0;
  if (player && !self.finished) {
    const progressDiff = player.totalProgress - self.totalProgress; // >0 if player is ahead
    catchupScale = 1.0 + THREE.MathUtils.clamp(progressDiff * 1.1, -0.04, 0.06);
  }

  const desiredSpeedMs = THREE.MathUtils.clamp(
    minCornerSpeed * profile.cornerSpeedScale * cfg.basePace * catchupScale,
    18,
    54 * cfg.basePace * catchupScale
  );

  // 4. Obstacle avoidance & overtaking against all other cars
  const maxSafeOffset = TRACK_CONFIG.roadHalfWidth - 2.35;
  const selfLatOnRoad = _relOther
    .subVectors(self.position, frames[idx].position)
    .dot(frames[idx].right);

  let desiredAvoidOffset = 0;
  let closestAheadDist = Infinity;

  for (const other of allRacers) {
    if (other.id === self.id) continue;
    _relOther.subVectors(other.position, self.position);
    const distSq = _relOther.lengthSq();
    if (distSq > 26 * 26) continue;

    const along = _relOther.dot(self.forward);
    const rightVec = frames[idx].right;
    const lateral = _relOther.dot(rightVec);

    // Car ahead in our path -> pick the side with more asphalt room to overtake
    if (along > 1.0 && along < 24.0 && Math.abs(lateral) < 3.6) {
      if (along < closestAheadDist) {
        closestAheadDist = along;
        const otherRoadLat = _relOther
          .subVectors(other.position, frames[idx].position)
          .dot(rightVec);
        const spaceRight = maxSafeOffset - otherRoadLat;
        const spaceLeft = maxSafeOffset + otherRoadLat;
        const passDir = spaceRight >= spaceLeft ? 1 : -1;
        desiredAvoidOffset = passDir * profile.overtakeShift;
      }
    } else if (Math.abs(along) <= 4.6 && Math.abs(lateral) < 3.1) {
      // Side-by-side wheel-to-wheel separation
      const pushDir = lateral >= 0 ? -1 : 1;
      desiredAvoidOffset += pushDir * (3.1 - Math.abs(lateral)) * 0.9;
    }
  }

  // Smooth lateral offset to keep steering natural
  const targetOffset = THREE.MathUtils.clamp(
    targetWp.lateralOffset + cfg.laneBias * 0.65 + desiredAvoidOffset,
    -maxSafeOffset,
    maxSafeOffset
  );
  brain.smoothLateralOffset = THREE.MathUtils.lerp(
    brain.smoothLateralOffset,
    targetOffset,
    Math.min(1, 4.5 * dt)
  );

  // Guard against getting too close to walls by pulling back toward center if near edge
  const clampedOffset = THREE.MathUtils.clamp(
    brain.smoothLateralOffset,
    -maxSafeOffset,
    maxSafeOffset
  );

  _targetPos
    .copy(targetFrame.position)
    .addScaledVector(targetFrame.right, clampedOffset);

  // 5. Pure-pursuit steering angle -> normalized [-1, +1] (+1 = left, -1 = right)
  _toTarget.subVectors(_targetPos, self.position);
  const localForward = Math.max(1.5, _toTarget.dot(self.forward));
  // Local left = up x forward (in Three.js right-handed, car +X is left)
  const leftX = self.forward.z;
  const leftZ = -self.forward.x;
  const localLeft = _toTarget.x * leftX + _toTarget.z * leftZ;
  const angleToTarget = Math.atan2(localLeft, localForward);
  const steer = THREE.MathUtils.clamp(angleToTarget * profile.steerGain, -1, 1);

  // If the car is misaligned with the road (e.g. after a bump), ease throttle so it straightens cleanly
  const headingDot = self.forward.dot(frames[idx].tangent);
  const alignmentFactor = headingDot < 0.7 ? 0.45 : 1.0;

  // 6. Throttle, braking & gentle launch ramp off the grid
  const launchFactor = THREE.MathUtils.clamp(
    0.55 + (raceTimeSec / profile.launchRampSec) * 0.45,
    0.55,
    1.0
  );

  let throttle = 0;
  let brake = 0;
  if (self.speedMs > desiredSpeedMs + 1.8) {
    brake = THREE.MathUtils.clamp(
      ((self.speedMs - desiredSpeedMs) / 11) * profile.brakeGain,
      0.25,
      1.0
    );
  } else if (self.speedMs < desiredSpeedMs) {
    throttle = launchFactor * alignmentFactor;
  }

  // Mildly ease throttle if right behind another car and still shifting out to pass
  if (closestAheadDist < 6.5 && Math.abs(selfLatOnRoad - clampedOffset) > 1.2) {
    throttle *= 0.7;
  }

  // Aggressive & late-braker rivals occasionally use boost on long straights when behind
  const onStraight = Math.abs(frames[idx].curvature) < 0.004 && Math.abs(steer) < 0.15;
  const boost =
    cfg.personality === 'aggressive' &&
    onStraight &&
    raceTimeSec > 4.0 &&
    catchupScale > 1.02 &&
    self.speedMs > 30 &&
    self.speedMs < desiredSpeedMs + 4;

  return {
    throttle,
    brake,
    steer,
    boost,
    drift: false,
  };
}
