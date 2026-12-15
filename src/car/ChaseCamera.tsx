import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { TUNING } from '../game/tuning';
import { useGameStore } from '../game/store';
import { SPLINE_TRACK, TRACK_CONFIG } from '../track/trackData';
import { playerCarState } from './carState';

const _desiredPos = new THREE.Vector3();
const _desiredLookAt = new THREE.Vector3();
const _right = new THREE.Vector3();
const _flatForward = new THREE.Vector3();
const _localOffset = new THREE.Vector3();
const _camRelFrame = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

// Stage 5 Movie FOV curve: 60° at rest -> 85° at top speed -> +8° kick during boost (93° peak)
const REST_FOV = 60;
const TOP_SPEED_FOV = 85;
const BOOST_FOV_KICK = 8;

export function ChaseCamera() {
  const { camera } = useThree();
  const initialized = useRef(false);
  const lastMode = useRef<'third' | 'first'>('third');
  const smoothHeading = useRef(playerCarState.forward.clone());
  const smoothPos = useRef(
    playerCarState.position
      .clone()
      .addScaledVector(playerCarState.forward, -TUNING.camera.baseDistance)
      .add(new THREE.Vector3(0, TUNING.camera.height, 0))
  );
  const smoothLookAt = useRef(playerCarState.position.clone());
  const currentFov = useRef<number>(REST_FOV);
  const tunnelFactor = useRef(0);
  const driftSwing = useRef(0);
  const shakeTime = useRef(0);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const camCfg = TUNING.camera;
    const mode = useGameStore.getState().cameraMode;

    // Flatten car forward onto XZ plane
    _flatForward.copy(playerCarState.forward);
    _flatForward.y = 0;
    if (_flatForward.lengthSq() < 0.0001) {
      _flatForward.set(0, 0, -1);
    } else {
      _flatForward.normalize();
    }

    // Smoothly lag chase heading slightly behind sharp corners & drifts
    const headingLag = playerCarState.isDrifting ? 3.8 : 6.4;
    if (!initialized.current) {
      smoothHeading.current.copy(_flatForward);
    } else {
      smoothHeading.current.lerp(_flatForward, 1 - Math.exp(-headingLag * dt)).normalize();
    }

    _right.crossVectors(smoothHeading.current, _up).normalize();

    const speedRatio = THREE.MathUtils.clamp(
      playerCarState.speedMs / TUNING.engine.maxSpeedMs,
      0,
      1.25
    );

    // Smoothly pull camera closer inside the Canyon Tunnel so it never clips the arch
    const targetTunnel = playerCarState.inTunnel ? 1 : 0;
    tunnelFactor.current += (targetTunnel - tunnelFactor.current) * Math.min(1, 5.5 * dt);

    if (mode === 'first') {
      // First-person Hood / Bonnet camera
      _localOffset.set(0, 0.84, 0.42).applyQuaternion(playerCarState.quaternion);
      _desiredPos.copy(playerCarState.position).add(_localOffset);

      const cornerOffset =
        -playerCarState.steerInput * 0.9 * Math.min(speedRatio * 1.2, 1);
      _desiredLookAt
        .copy(_desiredPos)
        .addScaledVector(playerCarState.forward, 24)
        .addScaledVector(_right, cornerOffset)
        .addScaledVector(_up, -0.35);

      if (!initialized.current || lastMode.current !== 'first') {
        smoothPos.current.copy(_desiredPos);
        smoothLookAt.current.copy(_desiredLookAt);
      } else {
        smoothPos.current.copy(_desiredPos);
        smoothLookAt.current.lerp(_desiredLookAt, 1 - Math.exp(-26 * dt));
      }
    } else {
      // Third-person Chase camera with drift swing-out & tunnel pull-in
      const targetSwing = playerCarState.isDrifting
        ? THREE.MathUtils.clamp(-playerCarState.lateralSpeedMs * 0.22, -2.1, 2.1)
        : 0;
      driftSwing.current += (targetSwing - driftSwing.current) * Math.min(1, 4.5 * dt);

      const pullback =
        camCfg.speedPullback * Math.min(speedRatio, 1) +
        (playerCarState.isBoosting ? 1.15 : 0);
      const baseDist = camCfg.baseDistance + pullback;
      // Pull camera closer & lower in tunnels so it never clips the 9.4 m arch
      const distance = THREE.MathUtils.lerp(baseDist, baseDist * 0.66, tunnelFactor.current);
      const height = THREE.MathUtils.lerp(camCfg.height, 1.85, tunnelFactor.current);

      _desiredPos
        .copy(playerCarState.position)
        .addScaledVector(smoothHeading.current, -distance)
        .addScaledVector(_right, driftSwing.current)
        .addScaledVector(_up, height);

      // Anti-wall-clipping: keep chase camera strictly inside the track barrier corridor
      const frame = SPLINE_TRACK.frames[playerCarState.frameIndex];
      if (frame) {
        _camRelFrame.subVectors(_desiredPos, frame.position);
        const lat = _camRelFrame.dot(frame.right);
        const maxCamLat = TRACK_CONFIG.totalHalfWidth - 1.25;
        if (Math.abs(lat) > maxCamLat) {
          const clampedLat = Math.sign(lat) * maxCamLat;
          _desiredPos.addScaledVector(frame.right, clampedLat - lat);
        }
        // Keep camera safely above road deck and below tunnel ceiling
        const minY = frame.position.y + 1.1;
        if (_desiredPos.y < minY) _desiredPos.y = minY;
        if (playerCarState.inTunnel) {
          const maxTunnelY = frame.position.y + 6.2;
          if (_desiredPos.y > maxTunnelY) _desiredPos.y = maxTunnelY;
        }
      }

      const cornerOffset =
        -playerCarState.steerInput *
        camCfg.cornerLookIn *
        Math.min(speedRatio * 1.4, 1);

      _desiredLookAt
        .copy(playerCarState.position)
        .addScaledVector(_flatForward, camCfg.lookAheadDistance)
        .addScaledVector(_right, cornerOffset)
        .addScaledVector(_up, camCfg.lookAtHeight);

      if (!initialized.current || lastMode.current !== 'third') {
        smoothPos.current.copy(_desiredPos);
        smoothLookAt.current.copy(_desiredLookAt);
      } else {
        const posAlpha = 1 - Math.exp(-camCfg.positionDamping * dt);
        const lookAlpha = 1 - Math.exp(-camCfg.lookAtDamping * dt);
        smoothPos.current.lerp(_desiredPos, posAlpha);
        smoothLookAt.current.lerp(_desiredLookAt, lookAlpha);
      }
    }

    initialized.current = true;
    lastMode.current = mode;

    // Multi-layered camera shake: subtle speed rumble + boost ignition spike + impact jolt
    camera.position.copy(smoothPos.current);
    const speedShake =
      playerCarState.speedMs > 24
        ? ((playerCarState.speedMs - 24) / 46) * 0.028
        : 0;
    const boostShake =
      (playerCarState.isBoosting ? 0.07 : 0) + playerCarState.boostPulse * 0.14;
    const impactShake = playerCarState.impactShake * 0.24;
    const totalAmp =
      (speedShake + boostShake + impactShake) * (mode === 'first' ? 0.5 : 1.0);

    if (totalAmp > 0.002) {
      shakeTime.current += dt * 48;
      camera.position.x += Math.sin(shakeTime.current * 1.7) * totalAmp;
      camera.position.y += Math.cos(shakeTime.current * 2.3) * totalAmp * 0.72;
    }

    camera.lookAt(smoothLookAt.current);

    // Dynamic Movie FOV: 60° at rest -> 85° at top speed -> +8° kick during boost
    const speedFov = THREE.MathUtils.lerp(
      REST_FOV,
      TOP_SPEED_FOV,
      Math.min(speedRatio, 1)
    );
    const boostKick = playerCarState.isBoosting
      ? BOOST_FOV_KICK + playerCarState.boostPulse * 3.0
      : 0;
    const firstPersonBonus = mode === 'first' ? 4 : 0;
    const targetFov = speedFov + boostKick + firstPersonBonus;

    const fovRate = playerCarState.isBoosting ? 9.0 : 5.5;
    const fovAlpha = 1 - Math.exp(-fovRate * dt);
    currentFov.current = THREE.MathUtils.lerp(currentFov.current, targetFov, fovAlpha);

    if (camera instanceof THREE.PerspectiveCamera) {
      if (Math.abs(camera.fov - currentFov.current) > 0.02) {
        camera.fov = currentFov.current;
        camera.updateProjectionMatrix();
      }
    }
  });

  return null;
}
