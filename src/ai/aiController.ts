import * as THREE from 'three';
import { SPLINE_TRACK, TRACK_CONFIG } from '../track/trackData';
import type { AiPersonality, RacerLiveState, RivalConfig } from '../game/raceRegistry';
import { STORY_RIVAL_TUNING } from '../story/storyRivalTuning';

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
  /** Dario Kade (Chapter 1 only) racecraft timers */
  wasAheadOfPlayer?: boolean;
  fightBackTimer?: number;
  fightBackCooldown?: number;
  nitroBurstTimer?: number;
  nitroCooldownTimer?: number;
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
  const isDario = cfg.isDarioBoss === true;
  const isStory = cfg.isStoryRival === true || isDario;
  const darioCfg = STORY_RIVAL_TUNING.dario;
  const storyPackCfg = STORY_RIVAL_TUNING.packRacecraft;
  const profile = isStory
    ? STORY_RIVAL_TUNING.personalities[cfg.personality]
    : PROFILES[cfg.personality];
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
  const brakeLookahead = isDario ? darioCfg.lookaheadBrakeSteps : profile.lookaheadBrakeSteps;
  let minCornerSpeed = 55;
  for (let k = 2; k <= brakeLookahead; k++) {
    const wp = aiLine[(idx + k) % N];
    if (wp.targetSpeedMs < minCornerSpeed) {
      minCornerSpeed = wp.targetSpeedMs;
    }
  }

  // 3. Pace scaling & catch-up
  const player = allRacers.find((r) => r.isPlayer);
  let catchupScale = 1.0;
  let cornerScale = isDario ? darioCfg.cornerSpeedScale : profile.cornerSpeedScale;
  let fightBackActive = false;

  if (isDario) {
    // Dario Kade (Chapter 1 ONLY): NO behind rubber-banding, light lead-only ease-off > 6s,
    // plus 15s fight-back determination if the player passes him.
    brain.fightBackTimer = Math.max(0, (brain.fightBackTimer ?? 0) - dt);
    brain.fightBackCooldown = Math.max(0, (brain.fightBackCooldown ?? 0) - dt);

    if (player && !self.finished) {
      const darioAhead = self.totalProgress >= player.totalProgress;
      if (
        brain.wasAheadOfPlayer &&
        !darioAhead &&
        raceTimeSec > 4.0 &&
        (brain.fightBackCooldown ?? 0) <= 0
      ) {
        brain.fightBackTimer = darioCfg.fightBackDurationSec;
        brain.fightBackCooldown = darioCfg.fightBackDurationSec + darioCfg.fightBackCooldownSec;
      }
      brain.wasAheadOfPlayer = darioAhead;

      // Light ease-off ONLY when > 6s ahead of player (never boosts from behind)
      const leadMeters = (self.totalProgress - player.totalProgress) * SPLINE_TRACK.totalLength;
      const leadSec = leadMeters / Math.max(28, self.speedMs);
      if (leadSec > darioCfg.leadEaseThresholdSec) {
        const excess = Math.min(1, (leadSec - darioCfg.leadEaseThresholdSec) / 4.0);
        catchupScale = 1.0 - excess * darioCfg.leadEaseMaxDrop;
      }
    }

    if ((brain.fightBackTimer ?? 0) > 0) {
      fightBackActive = true;
      catchupScale += darioCfg.fightBackPaceBonus;
      cornerScale += darioCfg.fightBackCornerBonus;
    }
  } else if (isStory) {
    // Story pack rivals: ZERO rubber-banding and ZERO speed boost when player is close
    catchupScale = 1.0;
  } else if (player && !self.finished) {
    // Quick Race rivals: completely unchanged mild ±4–6% band
    const progressDiff = player.totalProgress - self.totalProgress;
    catchupScale = 1.0 + THREE.MathUtils.clamp(progressDiff * 1.1, -0.04, 0.06);
  }

  const desiredSpeedMs = THREE.MathUtils.clamp(
    minCornerSpeed * cornerScale * cfg.basePace * catchupScale,
    18,
    54 * cfg.basePace * catchupScale
  );

  // 4. Obstacle avoidance, overtaking, and Story inside-line corner defence (player AND rivals)
  const maxSafeOffset = TRACK_CONFIG.roadHalfWidth - 2.35;
  const selfLatOnRoad = _relOther
    .subVectors(self.position, frames[idx].position)
    .dot(frames[idx].right);

  let desiredAvoidOffset = 0;
  let closestAheadDist = Infinity;
  let defendOffset = 0;
  let defending = false;
  let carAlongside = false;

  const sideClearance = isDario
    ? darioCfg.defendSideClearanceM
    : storyPackCfg.defendSideClearanceM;
  const defendTriggerDist = isDario
    ? darioCfg.defendTriggerDistM
    : storyPackCfg.defendTriggerDistM;
  const defendLookahead = isDario
    ? darioCfg.defendCornerLookaheadSteps
    : storyPackCfg.defendCornerLookaheadSteps;
  const defendInsideOffset = isDario
    ? darioCfg.defendInsideOffsetM
    : storyPackCfg.defendInsideOffsetM;

  for (const other of allRacers) {
    if (other.id === self.id) continue;
    _relOther.subVectors(other.position, self.position);
    const distSq = _relOther.lengthSq();
    if (distSq > 26 * 26) continue;

    const along = _relOther.dot(self.forward);
    const rightVec = frames[idx].right;
    const lateral = _relOther.dot(rightVec);

    if (isStory && Math.abs(along) <= sideClearance) {
      carAlongside = true;
    }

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
        desiredAvoidOffset =
          passDir * (isDario ? darioCfg.overtakeShift : profile.overtakeShift);
      }
    } else if (Math.abs(along) <= 4.6 && Math.abs(lateral) < 3.1) {
      // Side-by-side wheel-to-wheel separation
      const pushDir = lateral >= 0 ? -1 : 1;
      desiredAvoidOffset += pushDir * (3.1 - Math.abs(lateral)) * 0.9;
    } else if (
      isStory &&
      !carAlongside &&
      !defending &&
      along < -sideClearance &&
      along > -defendTriggerDist
    ) {
      // Any car (player or rival) close behind -> smoothly claim inside line of next corner
      let signedTurnSum = 0;
      for (let k = 3; k <= defendLookahead; k++) {
        const fA = frames[(idx + k) % N];
        const fB = frames[(idx + k + 1) % N];
        const dtx = fB.tangent.x - fA.tangent.x;
        const dtz = fB.tangent.z - fA.tangent.z;
        signedTurnSum += dtx * fA.right.x + dtz * fA.right.z;
      }
      if (Math.abs(signedTurnSum) > 0.06) {
        const insideSign = signedTurnSum >= 0 ? 1 : -1;
        defendOffset = insideSign * defendInsideOffset;
        defending = true;
      }
    }
  }

  // Smooth lateral offset to keep steering natural (never swerves when a car is alongside)
  const baseLineOffset =
    defending && !carAlongside && closestAheadDist > 12
      ? defendOffset
      : targetWp.lateralOffset + cfg.laneBias * 0.65;
  const targetOffset = THREE.MathUtils.clamp(
    baseLineOffset + desiredAvoidOffset,
    -maxSafeOffset,
    maxSafeOffset
  );
  const lateralRate = defending
    ? isDario
      ? darioCfg.defendLateralLerp
      : storyPackCfg.defendLateralLerp
    : 4.5;
  brain.smoothLateralOffset = THREE.MathUtils.lerp(
    brain.smoothLateralOffset,
    targetOffset,
    Math.min(1, lateralRate * dt)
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
  const steerGain = isDario ? darioCfg.steerGain : profile.steerGain;
  const steer = THREE.MathUtils.clamp(angleToTarget * steerGain, -1, 1);

  // If the car is misaligned with the road (e.g. after a bump), ease throttle so it straightens cleanly
  const headingDot = self.forward.dot(frames[idx].tangent);
  const alignmentFactor = headingDot < 0.7 ? 0.45 : 1.0;

  // 6. Throttle, braking & launch off the grid
  const launchInit = isDario
    ? darioCfg.launchInitialThrottle
    : isStory
      ? STORY_RIVAL_TUNING.personalities[cfg.personality].launchInitialThrottle
      : 0.55;
  const launchRamp = isDario ? darioCfg.launchRampSec : profile.launchRampSec;
  const launchFactor = THREE.MathUtils.clamp(
    launchInit + (raceTimeSec / launchRamp) * (1.0 - launchInit),
    launchInit,
    1.0
  );

  const brakeGain = isDario ? darioCfg.brakeGain : profile.brakeGain;
  let throttle = 0;
  let brake = 0;
  if (self.speedMs > desiredSpeedMs + 1.8) {
    brake = THREE.MathUtils.clamp(
      ((self.speedMs - desiredSpeedMs) / 11) * brakeGain,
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

  // 7. Straight-line nitro
  let boost = false;
  if (isStory) {
    brain.nitroBurstTimer = Math.max(0, (brain.nitroBurstTimer ?? 0) - dt);
    brain.nitroCooldownTimer = Math.max(0, (brain.nitroCooldownTimer ?? 0) - dt);

    const curvMax = isDario
      ? darioCfg.nitroStraightCurvatureMax
      : storyPackCfg.nitroStraightCurvatureMax;
    const minSpeed = isDario ? darioCfg.nitroMinSpeedMs : storyPackCfg.nitroMinSpeedMs;
    const maxRatio = isDario ? darioCfg.nitroMaxSpeedRatio : storyPackCfg.nitroMaxSpeedRatio;
    const startDelay = isDario ? darioCfg.nitroStartDelaySec : storyPackCfg.nitroStartDelaySec;
    const burstDur = isDario ? darioCfg.nitroBurstDurationSec : storyPackCfg.nitroBurstDurationSec;
    const cooldownDur = isDario
      ? fightBackActive
        ? darioCfg.nitroFightBackCooldownSec
        : darioCfg.nitroCooldownSec
      : storyPackCfg.nitroCooldownSec;

    const onStraight = Math.abs(frames[idx].curvature) < curvMax && Math.abs(steer) < 0.14;

    if ((brain.nitroBurstTimer ?? 0) > 0 && onStraight && brake === 0) {
      boost = self.speedMs < desiredSpeedMs * maxRatio;
    } else if (
      onStraight &&
      brake === 0 &&
      raceTimeSec > startDelay &&
      (brain.nitroCooldownTimer ?? 0) <= 0 &&
      self.speedMs > minSpeed &&
      self.speedMs < desiredSpeedMs * maxRatio
    ) {
      brain.nitroBurstTimer = burstDur;
      brain.nitroCooldownTimer = burstDur + cooldownDur;
      boost = true;
    }
  } else {
    // Quick Race rivals: unchanged
    const onStraight = Math.abs(frames[idx].curvature) < 0.004 && Math.abs(steer) < 0.15;
    boost =
      cfg.personality === 'aggressive' &&
      onStraight &&
      raceTimeSec > 4.0 &&
      catchupScale > 1.02 &&
      self.speedMs > 30 &&
      self.speedMs < desiredSpeedMs + 4;
  }

  return {
    throttle,
    brake,
    steer,
    boost,
    drift: false,
  };
}
