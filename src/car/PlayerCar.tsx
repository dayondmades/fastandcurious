import { Suspense, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  RigidBody,
  CuboidCollider,
  useRapier,
  useBeforePhysicsStep,
  type RapierRigidBody,
} from '@react-three/rapier';
import * as THREE from 'three';
import { TUNING } from '../game/tuning';
import { useGameStore, type RacePhase } from '../game/store';
import { sampleControls, clearBoostLatch } from './input';
import { playerCarState } from './carState';
import { CarModel, type CarModelHandle } from './CarModel';
import {
  SPLINE_TRACK,
  getCheckpointCrossingFraction,
} from '../track/trackData';
import { PROLOGUE_LESSONS } from '../story/cases/case01/prologue';
import { DARIO_KADE_TUNING } from '../story/cases/case01/chapter01';
import { track } from '../analytics/analytics';
import {
  computeStandings,
  computeTotalProgress,
  findNearestFrameIndex,
  getActivePlayerGridIndex,
  getGridSpawn,
  getRacerById,
  raceRegistry,
  recordCarFinish,
} from '../game/raceRegistry';

const WHEEL_MOUNTS: { name: string; pos: [number, number, number]; isFront: boolean }[] = [
  { name: 'wheel_FL', pos: [TUNING.wheels.halfTrackWidth, TUNING.wheels.connectionY, TUNING.wheels.frontZ], isFront: true },
  { name: 'wheel_FR', pos: [-TUNING.wheels.halfTrackWidth, TUNING.wheels.connectionY, TUNING.wheels.frontZ], isFront: true },
  { name: 'wheel_RL', pos: [TUNING.wheels.halfTrackWidth, TUNING.wheels.connectionY, TUNING.wheels.rearZ], isFront: false },
  { name: 'wheel_RR', pos: [-TUNING.wheels.halfTrackWidth, TUNING.wheels.connectionY, TUNING.wheels.rearZ], isFront: false },
];

const _quat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _currPos = new THREE.Vector3();
const _resetQuat = new THREE.Quaternion();
const _worldUp = new THREE.Vector3(0, 1, 0);

const INITIAL_GRID_SPAWN = getGridSpawn(getActivePlayerGridIndex());
const INITIAL_SPAWN: [number, number, number] = [
  INITIAL_GRID_SPAWN.position.x,
  INITIAL_GRID_SPAWN.position.y,
  INITIAL_GRID_SPAWN.position.z,
];

function formatTimeShort(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${mins}:${rem.toFixed(2).padStart(5, '0')}`;
}

const STUCK_AUTO_RECOVER_SEC = 3.0;

type VehicleController = ReturnType<ReturnType<typeof useRapier>['world']['createVehicleController']>;

export function PlayerCar() {
  const { world } = useRapier();
  const playerPaint = useGameStore((s) => s.playerPaint);
  const chassisRef = useRef<RapierRigidBody | null>(null);
  const vehicleRef = useRef<VehicleController | null>(null);
  const carModelRef = useRef<CarModelHandle | null>(null);

  useEffect(() => {
    getRacerById('player').paintColor = playerPaint;
  }, [playerPaint]);

  // Internal physics simulation state (mutated inside fixed 60 Hz step)
  const sim = useRef({
    currentSteer: 0,
    rearGripFactor: 1.0,
    boostCharge: 35,
    isBoosting: false,
    wasBoosting: false,
    isDrifting: false,
    isBraking: false,
    prevSpeedMs: 0,
    boostPulse: 0,
    impactShake: 0,
    reverseHoldTimer: 0,
    resetKeyWasDown: false,
    badStateTimer: 0,
    stuckTimer: 0,
    isWrongWay: false,
    lastResetNonce: 0,
    lastRaceNonce: 0,
    hudTimer: 0,
    darioGapTimer: 0,
    // Stage 3: full 3-lap race state
    racePhase: 'countdown' as RacePhase,
    countdownSec: 3.2,
    raceTimeSec: 0,
    lockedFinishPosition: null as number | null,
    lockedFinishTimeSec: null as number | null,
    lap: 1,
    lapTimeSec: 0,
    bestLapSec: null as number | null,
    lastLapSec: null as number | null,
    nextCheckpoint: 1,
    lastCheckpointIndex: 0,
    prevPos: INITIAL_GRID_SPAWN.position.clone(),
    bannerText: null as string | null,
    bannerTimer: 0,
    // Story Step 1: Prologue action-gated accumulators
    prologueSteerAccum: 0,
    prologueDriftAccum: 0,
    prologueParkMovedM: 0,
    prologueNitroTopped: false,
  });

  const placeOnGrid = () => {
    const body = chassisRef.current;
    if (!body) return;
    const st = useGameStore.getState();
    const isPrologue = st.gameMode === 'prologue';
    const playerGridIdx = getActivePlayerGridIndex();
    const spawnPos = isPrologue
      ? SPLINE_TRACK.checkpoints[0].spawnPosition
      : getGridSpawn(playerGridIdx).position;
    const spawnYaw = isPrologue
      ? SPLINE_TRACK.checkpoints[0].spawnYaw
      : getGridSpawn(playerGridIdx).yaw;
    _resetQuat.setFromAxisAngle(_worldUp, spawnYaw);

    body.setTranslation(
      { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z },
      true
    );
    body.setRotation(
      { x: _resetQuat.x, y: _resetQuat.y, z: _resetQuat.z, w: _resetQuat.w },
      true
    );
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);

    sim.current.currentSteer = 0;
    sim.current.rearGripFactor = 1.0;
    sim.current.boostCharge = isPrologue ? 45 : 35;
    sim.current.isBoosting = false;
    sim.current.wasBoosting = false;
    sim.current.isDrifting = false;
    sim.current.isBraking = false;
    sim.current.prevSpeedMs = 0;
    sim.current.boostPulse = 0;
    sim.current.impactShake = 0;
    sim.current.reverseHoldTimer = 0;
    sim.current.badStateTimer = 0;
    sim.current.stuckTimer = 0;
    sim.current.isWrongWay = false;
    sim.current.racePhase =
      st.racePhase === 'menu' ? 'menu' : isPrologue ? 'racing' : 'countdown';
    sim.current.countdownSec = isPrologue ? 0 : 3.2;
    sim.current.raceTimeSec = 0;
    sim.current.lockedFinishPosition = null;
    sim.current.lockedFinishTimeSec = null;
    sim.current.lap = 1;
    sim.current.lapTimeSec = 0;
    sim.current.bestLapSec = null;
    sim.current.lastLapSec = null;
    sim.current.nextCheckpoint = 1;
    sim.current.lastCheckpointIndex = 0;
    sim.current.prevPos.copy(spawnPos);
    sim.current.bannerText = null;
    sim.current.bannerTimer = 0;
    sim.current.prologueSteerAccum = 0;
    sim.current.prologueDriftAccum = 0;
    sim.current.prologueParkMovedM = 0;
    sim.current.prologueNitroTopped = false;
  };

  const resetCarToCheckpoint = (checkpointIdx = sim.current.lastCheckpointIndex) => {
    const body = chassisRef.current;
    if (!body) return;
    const cp = SPLINE_TRACK.checkpoints[checkpointIdx] ?? SPLINE_TRACK.checkpoints[0];
    _resetQuat.setFromAxisAngle(_worldUp, cp.spawnYaw);

    body.setTranslation(
      { x: cp.spawnPosition.x, y: cp.spawnPosition.y, z: cp.spawnPosition.z },
      true
    );
    body.setRotation(
      { x: _resetQuat.x, y: _resetQuat.y, z: _resetQuat.z, w: _resetQuat.w },
      true
    );
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    sim.current.prevPos.copy(cp.spawnPosition);
    sim.current.currentSteer = 0;
    sim.current.rearGripFactor = 1.0;
    sim.current.badStateTimer = 0;
    sim.current.stuckTimer = 0;
    sim.current.isWrongWay = false;
    sim.current.reverseHoldTimer = 0;
    sim.current.isDrifting = false;
    sim.current.isBoosting = false;
    sim.current.isBraking = false;
  };

  const recoverOnSpline = (frameIndex: number) => {
    const body = chassisRef.current;
    if (!body) return;
    const N = SPLINE_TRACK.frames.length;
    const lanes = [0, -3.2, 3.2, -1.6, 1.6];
    let safePos: THREE.Vector3 | null = null;
    let safeYaw = 0;

    for (let stepBack = 0; stepBack <= 4 && !safePos; stepBack += 2) {
      const f = SPLINE_TRACK.frames[(frameIndex - stepBack + N) % N];
      for (const lane of lanes) {
        const cand = f.position
          .clone()
          .addScaledVector(f.right, lane)
          .addScaledVector(f.up, 0.95);
        const clear = raceRegistry.every(
          (other) => other.isPlayer || other.position.distanceToSquared(cand) > 36
        );
        if (clear) {
          safePos = cand;
          safeYaw = Math.atan2(f.tangent.x, f.tangent.z);
          break;
        }
      }
    }
    if (!safePos) {
      const f = SPLINE_TRACK.frames[frameIndex];
      safePos = f.position.clone().addScaledVector(f.up, 1.0);
      safeYaw = Math.atan2(f.tangent.x, f.tangent.z);
    }

    _resetQuat.setFromAxisAngle(_worldUp, safeYaw);
    body.setTranslation({ x: safePos.x, y: safePos.y, z: safePos.z }, true);
    body.setRotation(
      { x: _resetQuat.x, y: _resetQuat.y, z: _resetQuat.z, w: _resetQuat.w },
      true
    );
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    sim.current.prevPos.copy(safePos);
    sim.current.currentSteer = 0;
    sim.current.rearGripFactor = 1.0;
    sim.current.badStateTimer = 0;
    sim.current.stuckTimer = 0;
    sim.current.isWrongWay = false;
    sim.current.reverseHoldTimer = 0;
    sim.current.isDrifting = false;
    sim.current.isBoosting = false;
    sim.current.isBraking = false;
  };

  // Initialize Rapier DynamicRayCastVehicleController
  useEffect(() => {
    const body = chassisRef.current;
    if (!body || !world) return;

    body.recomputeMassPropertiesFromColliders();
    const vehicle = world.createVehicleController(body);
    vehicle.indexUpAxis = 1;
    vehicle.setIndexForwardAxis = 2;

    const suspensionDir = { x: 0, y: -1, z: 0 };
    const axleDir = { x: -1, y: 0, z: 0 };

    WHEEL_MOUNTS.forEach((w, idx) => {
      vehicle.addWheel(
        { x: w.pos[0], y: w.pos[1], z: w.pos[2] },
        suspensionDir,
        axleDir,
        TUNING.wheels.suspensionRestLength,
        TUNING.wheels.radius
      );
      vehicle.setWheelSuspensionStiffness(idx, TUNING.wheels.suspensionStiffness);
      vehicle.setWheelSuspensionCompression(idx, TUNING.wheels.suspensionCompression);
      vehicle.setWheelSuspensionRelaxation(idx, TUNING.wheels.suspensionRelaxation);
      vehicle.setWheelMaxSuspensionTravel(idx, TUNING.wheels.maxSuspensionTravel);
      vehicle.setWheelMaxSuspensionForce(idx, TUNING.wheels.maxSuspensionForce);
      vehicle.setWheelFrictionSlip(
        idx,
        w.isFront ? TUNING.wheels.frontFrictionSlip : TUNING.wheels.rearFrictionSlip
      );
      vehicle.setWheelSideFrictionStiffness(idx, TUNING.wheels.sideFrictionStiffness);
    });

    vehicleRef.current = vehicle;
    placeOnGrid();

    return () => {
      if (vehicleRef.current) {
        world.removeVehicleController(vehicleRef.current);
        vehicleRef.current = null;
      }
    };
  }, [world]);

  // Fixed 60 Hz physics step
  useBeforePhysicsStep(() => {
    const body = chassisRef.current;
    const vehicle = vehicleRef.current;
    if (!body || !vehicle) return;

    const dt = 1 / 60;
    const storeState = useGameStore.getState();

    // Instant full race restart or leave-to-menu -> return to starting grid
    if (storeState.raceNonce !== sim.current.lastRaceNonce) {
      sim.current.lastRaceNonce = storeState.raceNonce;
      sim.current.lastResetNonce = storeState.resetNonce;
      placeOnGrid();
      return;
    }

    // Helper to lock the player's finish immediately at the exact interpolated crossing time
    const completePlayerFinish = (crossingFrac: number, stepDt: number) => {
      const exactRaceTime = Math.max(0, sim.current.raceTimeSec - (1 - crossingFrac) * stepDt);
      const exactLapTime = Math.max(0, sim.current.lapTimeSec - (1 - crossingFrac) * stepDt);
      const selfEntry = getRacerById('player');

      sim.current.lastLapSec = exactLapTime;
      selfEntry.lastLapSec = exactLapTime;
      if (sim.current.bestLapSec === null || exactLapTime < sim.current.bestLapSec) {
        sim.current.bestLapSec = exactLapTime;
        selfEntry.bestLapSec = exactLapTime;
      }

      const lockedPos = recordCarFinish('player', exactRaceTime);
      sim.current.lockedFinishPosition = lockedPos;
      sim.current.lockedFinishTimeSec = exactRaceTime;
      sim.current.racePhase = 'finished';
      playerCarState.positionRank = lockedPos;

      const finalStandings = computeStandings();
      if (storeState.gameMode === 'chapter01') {
        useGameStore.getState().completeChapter01Race(lockedPos);
      } else {
        track('race_finish', {
          position: lockedPos,
          lap_time_sec: sim.current.bestLapSec ?? exactLapTime,
          laps: storeState.totalLaps,
        });
      }
      useGameStore.getState().setTelemetry({
        isPaused: false,
        racePhase: 'finished',
        raceTimeSec: exactRaceTime,
        bestLapSec: sim.current.bestLapSec,
        lastLapSec: sim.current.lastLapSec,
        position: lockedPos,
        standings: finalStandings,
        bannerText: null,
      });
    };

    // Edge case: if the player crosses the finish line in the same frame Pause opens, the finish still counts
    if (
      storeState.isPaused &&
      storeState.gameMode !== 'prologue' &&
      sim.current.racePhase === 'racing' &&
      sim.current.lap >= storeState.totalLaps &&
      sim.current.nextCheckpoint === 0
    ) {
      const pNow = body.translation();
      _currPos.set(pNow.x, pNow.y, pNow.z);
      const pauseCrossFrac = getCheckpointCrossingFraction(
        sim.current.prevPos,
        _currPos,
        SPLINE_TRACK.checkpoints[0]
      );
      if (pauseCrossFrac !== null) {
        sim.current.raceTimeSec += dt;
        sim.current.lapTimeSec += dt;
        completePlayerFinish(pauseCrossFrac, dt);
        sim.current.prevPos.copy(_currPos);
        return;
      }
    }

    // Freeze simulation cleanly while paused, on title menu, evidence card open, or held vertically on mobile
    if (
      storeState.isPaused ||
      storeState.isPortraitBlocked ||
      storeState.prologueEvidenceOpen ||
      storeState.racePhase === 'menu'
    ) {
      return;
    }

    // Check HUD reset button trigger -> reset to last passed checkpoint
    if (storeState.resetNonce !== sim.current.lastResetNonce) {
      sim.current.lastResetNonce = storeState.resetNonce;
      if (sim.current.racePhase === 'racing') {
        resetCarToCheckpoint(sim.current.lastCheckpointIndex);
      }
      return;
    }

    const controls = sampleControls(storeState.touchUiVisible, dt);

    // Instant manual reset on R key press -> reset to last passed checkpoint
    if (controls.reset && !sim.current.resetKeyWasDown) {
      sim.current.resetKeyWasDown = true;
      if (sim.current.racePhase === 'racing') {
        resetCarToCheckpoint(sim.current.lastCheckpointIndex);
        return;
      }
    }
    if (!controls.reset) {
      sim.current.resetKeyWasDown = false;
    }

    // Current chassis orientation & velocity
    const rot = body.rotation();
    _quat.set(rot.x, rot.y, rot.z, rot.w);
    _forward.set(0, 0, 1).applyQuaternion(_quat).normalize();
    _right.set(1, 0, 0).applyQuaternion(_quat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_quat).normalize();

    const lv = body.linvel();
    _vel.set(lv.x, lv.y, lv.z);
    const forwardSpeed = _vel.dot(_forward);
    const lateralSpeed = _vel.dot(_right);
    const rawHorizSpeed = Math.hypot(lv.x, lv.z);
    const horizSpeedMs = rawHorizSpeed < 0.15 ? 0 : rawHorizSpeed;

    const pos = body.translation();
    _currPos.set(pos.x, pos.y, pos.z);

    // Countdown phase: hold all cars on the starting grid until GO!
    if (sim.current.racePhase === 'countdown') {
      sim.current.countdownSec = Math.max(0, sim.current.countdownSec - dt);
      if (sim.current.countdownSec <= 0) {
        sim.current.racePhase = 'racing';
        sim.current.bannerText = 'GO!';
        sim.current.bannerTimer = 1.1;
        useGameStore.getState().setTelemetry({
          racePhase: 'racing',
          countdownSec: 0,
          bannerText: 'GO!',
        });
      }

      vehicle.setWheelSteering(0, 0);
      vehicle.setWheelSteering(1, 0);
      for (let i = 0; i < 4; i++) {
        vehicle.setWheelEngineForce(i, 0);
        vehicle.setWheelBrake(i, 120);
      }
      sim.current.isBraking = true;
      sim.current.isBoosting = false;
      sim.current.isDrifting = false;
      vehicle.updateVehicle(dt);
      sim.current.prevPos.copy(_currPos);

      // Keep camera & registry synced on the grid
      const self = getRacerById('player');
      self.position.copy(_currPos);
      self.forward.copy(_forward);
      self.velocity.copy(_vel);
      self.speedMs = 0;

      playerCarState.position.copy(_currPos);
      playerCarState.quaternion.copy(_quat);
      playerCarState.forward.copy(_forward);
      playerCarState.velocity.copy(_vel);
      playerCarState.speedMs = 0;
      playerCarState.forwardSpeedMs = 0;
      playerCarState.steerInput = 0;
      return;
    }

    // Banner decay
    if (sim.current.bannerTimer > 0) {
      sim.current.bannerTimer = Math.max(0, sim.current.bannerTimer - dt);
      if (sim.current.bannerTimer === 0) {
        sim.current.bannerText = null;
      }
    }

    // Auto-reset check (upside down or fallen off-track for 2 seconds -> last checkpoint)
    const isBadState =
      _up.y < TUNING.reset.flippedUpThreshold || pos.y < TUNING.reset.fallOutY;
    if (sim.current.racePhase === 'racing' && isBadState) {
      sim.current.badStateTimer += dt;
      if (sim.current.badStateTimer >= TUNING.reset.autoResetDelaySec) {
        resetCarToCheckpoint(sim.current.lastCheckpointIndex);
        return;
      }
    } else {
      sim.current.badStateTimer = Math.max(0, sim.current.badStateTimer - dt * 2);
    }

    // Race & lap timers
    if (sim.current.racePhase === 'racing') {
      sim.current.raceTimeSec += dt;
      sim.current.lapTimeSec += dt;
    }

    // Update live player entry in shared raceRegistry
    const self = getRacerById('player');
    self.position.copy(_currPos);
    self.forward.copy(_forward);
    self.velocity.copy(_vel);
    self.speedMs = horizSpeedMs;
    self.frameIndex = findNearestFrameIndex(_currPos, self.frameIndex);

    // Wrong-way & stuck-facing-wall detection (especially helpful in Canyon Hairpin)
    const trackTangent = SPLINE_TRACK.frames[self.frameIndex].tangent;
    const headingDot = _forward.dot(trackTangent);
    const isWrongWay =
      sim.current.racePhase === 'racing' &&
      (headingDot < -0.45 || (headingDot < -0.2 && forwardSpeed > 3.0));
    sim.current.isWrongWay = isWrongWay;

    const isWedgedOrFacingWall =
      sim.current.racePhase === 'racing' &&
      sim.current.raceTimeSec > 1.5 &&
      ((headingDot < 0.45 && horizSpeedMs < 3.0) ||
        ((controls.throttle > 0.1 || controls.brake > 0.1) && horizSpeedMs < 1.6));

    if (isWedgedOrFacingWall) {
      sim.current.stuckTimer += dt;
      if (sim.current.stuckTimer >= STUCK_AUTO_RECOVER_SEC) {
        recoverOnSpline(self.frameIndex);
        sim.current.bannerText = 'AUTO-RECOVERED';
        sim.current.bannerTimer = 1.4;
        return;
      }
    } else {
      sim.current.stuckTimer = Math.max(0, sim.current.stuckTimer - dt * 2.5);
    }

    // Ordered checkpoint detection (active in full race & Chapter 1; skipped in Prologue)
    const totalCps = SPLINE_TRACK.checkpoints.length;
    const expectedCp = SPLINE_TRACK.checkpoints[sim.current.nextCheckpoint];
    const raceTotalLaps = storeState.totalLaps;
    const crossingFrac =
      storeState.gameMode !== 'prologue' &&
      sim.current.racePhase === 'racing' &&
      expectedCp
        ? getCheckpointCrossingFraction(sim.current.prevPos, _currPos, expectedCp)
        : null;

    if (crossingFrac !== null && expectedCp) {
      sim.current.lastCheckpointIndex = expectedCp.index;
      if (expectedCp.index === 0) {
        if (sim.current.lap >= raceTotalLaps) {
          // Race complete — lock position & interpolated crossing time immediately at the line!
          completePlayerFinish(crossingFrac, dt);
        } else {
          const finishedTime = Math.max(0, sim.current.lapTimeSec - (1 - crossingFrac) * dt);
          sim.current.lastLapSec = finishedTime;
          self.lastLapSec = finishedTime;
          const isNewBest =
            sim.current.bestLapSec === null || finishedTime < sim.current.bestLapSec;
          if (isNewBest) {
            sim.current.bestLapSec = finishedTime;
            self.bestLapSec = finishedTime;
          }
          sim.current.bannerText = isNewBest
            ? `LAP ${sim.current.lap + 1}/${raceTotalLaps} · BEST ${formatTimeShort(finishedTime)}`
            : `LAP ${sim.current.lap + 1}/${raceTotalLaps} · ${formatTimeShort(finishedTime)}`;
          sim.current.bannerTimer = 2.6;
          sim.current.lap += 1;
          sim.current.lapTimeSec = (1 - crossingFrac) * dt;
          sim.current.nextCheckpoint = 1;
        }
      } else {
        sim.current.bannerText = `CP ${expectedCp.index}/${totalCps - 1} · ${expectedCp.label}`;
        sim.current.bannerTimer = 1.2;
        sim.current.nextCheckpoint = (expectedCp.index + 1) % totalCps;
      }
    }
    self.lap = sim.current.lap;
    self.nextCheckpoint = sim.current.nextCheckpoint;
    if (!self.finished) {
      self.totalProgress = computeTotalProgress(
        self.frameIndex,
        self.lap,
        self.nextCheckpoint
      );
    }
    sim.current.prevPos.copy(_currPos);

    // If race finished, coast and brake gently so the car doesn't impede finishing rivals
    if (sim.current.racePhase === 'finished') {
      vehicle.setWheelSteering(0, 0);
      vehicle.setWheelSteering(1, 0);
      for (let i = 0; i < 4; i++) {
        vehicle.setWheelEngineForce(i, 0);
        vehicle.setWheelBrake(i, horizSpeedMs > 1 ? 45 : 25);
      }
      sim.current.isBraking = horizSpeedMs > 1;
      sim.current.isBoosting = false;
      sim.current.isDrifting = false;
      vehicle.updateVehicle(dt);
      playerCarState.position.copy(_currPos);
      playerCarState.quaternion.copy(_quat);
      playerCarState.forward.copy(_forward);
      playerCarState.velocity.copy(_vel);
      playerCarState.speedMs = horizSpeedMs;
      return;
    }

    // Speed-sensitive steering angle
    const speedNorm = THREE.MathUtils.clamp(
      Math.abs(forwardSpeed) / TUNING.steering.highSpeedThresholdMs,
      0,
      1
    );
    const maxSteerAngle = THREE.MathUtils.lerp(
      TUNING.steering.lowSpeedAngle,
      TUNING.steering.highSpeedAngle,
      speedNorm
    );
    const targetSteer = controls.steer * maxSteerAngle;
    const steerRate =
      Math.abs(controls.steer) > 0.01
        ? TUNING.steering.steerResponse
        : TUNING.steering.steerReturnSpeed;
    sim.current.currentSteer = THREE.MathUtils.lerp(
      sim.current.currentSteer,
      targetSteer,
      Math.min(1, steerRate * dt)
    );

    // Drifting logic
    const wantsDrift =
      controls.drift &&
      forwardSpeed > TUNING.drift.minSpeedMs &&
      (Math.abs(controls.steer) > 0.1 || Math.abs(lateralSpeed) > TUNING.drift.minSlipSpeedMs);

    if (wantsDrift) {
      sim.current.rearGripFactor = THREE.MathUtils.lerp(
        sim.current.rearGripFactor,
        TUNING.drift.rearGripMultiplier,
        Math.min(1, 9.0 * dt)
      );
      sim.current.isDrifting = true;

      if (Math.abs(controls.steer) > 0.1) {
        body.applyTorqueImpulse(
          { x: 0, y: controls.steer * TUNING.drift.yawAssistTorque * dt, z: 0 },
          true
        );
      }

      if (Math.abs(lateralSpeed) >= TUNING.drift.minSlipSpeedMs) {
        sim.current.boostCharge = Math.min(
          100,
          sim.current.boostCharge + TUNING.drift.boostChargePerSec * dt
        );
      }
    } else {
      sim.current.rearGripFactor = Math.min(
        1.0,
        sim.current.rearGripFactor + TUNING.drift.gripRecoveryRate * dt
      );
      sim.current.isDrifting = false;
    }

    const frontGrip =
      TUNING.wheels.frontFrictionSlip *
      (sim.current.isDrifting ? TUNING.drift.frontGripMultiplier : 1.0);
    const rearGrip = TUNING.wheels.rearFrictionSlip * sim.current.rearGripFactor;
    vehicle.setWheelFrictionSlip(0, frontGrip);
    vehicle.setWheelFrictionSlip(1, frontGrip);
    vehicle.setWheelFrictionSlip(2, rearGrip);
    vehicle.setWheelFrictionSlip(3, rearGrip);

    // Boost logic
    const canBoost = sim.current.isBoosting
      ? sim.current.boostCharge > 0.5
      : sim.current.boostCharge >= TUNING.boost.minChargeToStart;

    if (controls.boost && canBoost) {
      if (!sim.current.wasBoosting) {
        sim.current.boostPulse = 1.0;
      }
      sim.current.isBoosting = true;
      sim.current.wasBoosting = true;
      sim.current.boostCharge = Math.max(
        0,
        sim.current.boostCharge - TUNING.boost.drainPerSec * dt
      );
      if (sim.current.boostCharge <= 0.5) {
        clearBoostLatch();
      }
    } else {
      sim.current.isBoosting = false;
      sim.current.wasBoosting = false;
      if (!canBoost) {
        clearBoostLatch();
      }
    }
    sim.current.boostPulse = Math.max(0, sim.current.boostPulse - dt * 2.2);

    // Engine, progressive braking, and capped reverse (~30 km/h)
    const currentTopSpeed = sim.current.isBoosting
      ? TUNING.engine.boostMaxSpeedMs
      : TUNING.engine.maxSpeedMs;

    let perWheelEngine = 0;
    let perWheelBrake = 0;
    sim.current.isBraking = false;

    if (controls.throttle > 0 && controls.brake === 0) {
      sim.current.reverseHoldTimer = 0;
      if (forwardSpeed < -1.0) {
        perWheelBrake = controls.throttle * TUNING.engine.perWheelBrakeForce;
        sim.current.isBraking = true;
      } else if (forwardSpeed < currentTopSpeed) {
        const driftMult = sim.current.isDrifting ? TUNING.drift.driftDriveBonus : 1.0;
        perWheelEngine = controls.throttle * TUNING.engine.perWheelEngineForce * driftMult;
      }
    } else if (controls.brake > 0) {
      if (forwardSpeed > 0.8) {
        perWheelBrake = controls.brake * TUNING.engine.perWheelBrakeForce;
        sim.current.reverseHoldTimer = 0;
        sim.current.isBraking = true;
      } else if (
        forwardSpeed >= -0.2 &&
        sim.current.reverseHoldTimer < TUNING.engine.reverseEngageDelaySec
      ) {
        perWheelBrake = TUNING.engine.perWheelBrakeForce * 0.6;
        sim.current.reverseHoldTimer += dt;
        sim.current.isBraking = true;
      } else {
        if (forwardSpeed > -TUNING.engine.reverseMaxSpeedMs) {
          perWheelEngine = -controls.brake * TUNING.engine.perWheelReverseForce;
        } else {
          perWheelBrake = TUNING.engine.perWheelBrakeForce * 0.25;
        }
      }
    } else {
      sim.current.reverseHoldTimer = 0;
      if (horizSpeedMs < 0.35) {
        perWheelBrake = 25;
      }
    }

    vehicle.setWheelSteering(0, sim.current.currentSteer);
    vehicle.setWheelSteering(1, sim.current.currentSteer);
    for (let i = 0; i < 4; i++) {
      vehicle.setWheelEngineForce(i, perWheelEngine);
      vehicle.setWheelBrake(i, perWheelBrake);
    }

    vehicle.updateVehicle(dt);

    // Boost forward thrust
    if (sim.current.isBoosting && forwardSpeed < TUNING.engine.boostMaxSpeedMs) {
      const fx = _forward.x * TUNING.boost.force * dt;
      const fz = _forward.z * TUNING.boost.force * dt;
      body.applyImpulse({ x: fx, y: 0, z: fz }, true);
    }

    // Gentle high-speed downforce & aerodynamic drag
    if (horizSpeedMs > 2) {
      const downforce = -TUNING.engine.downforceCoeff * horizSpeedMs * horizSpeedMs * dt;
      body.applyImpulse({ x: 0, y: downforce, z: 0 }, true);

      const mass = body.mass();
      const dragScale = -TUNING.engine.dragCoeff * mass * horizSpeedMs * dt;
      body.applyImpulse({ x: lv.x * dragScale, y: 0, z: lv.z * dragScale }, true);
    }

    // Forgiving wall stabilization
    const av = body.angvel();
    const maxYaw = TUNING.walls.maxYawRateRadPerSec;
    if (Math.abs(av.x) > 0.05 || Math.abs(av.z) > 0.05 || Math.abs(av.y) > maxYaw) {
      body.setAngvel(
        {
          x: Math.max(-1.0, Math.min(1.0, av.x * 0.85)),
          y: Math.max(-maxYaw, Math.min(maxYaw, av.y)),
          z: Math.max(-1.0, Math.min(1.0, av.z * 0.85)),
        },
        true
      );
    }

    // Count grounded wheels & record telemetry
    let grounded = 0;
    for (let i = 0; i < 4; i++) {
      if (vehicle.wheelIsInContact(i)) grounded++;
      playerCarState.suspensionLengths[i] = vehicle.wheelSuspensionLength(i) ?? 0;
    }

    // Detect impacts, wall scrapes, shoulder dust, and tunnel zone for Stage 5 FX & Audio
    const speedDrop = sim.current.prevSpeedMs - horizSpeedMs;
    sim.current.prevSpeedMs = horizSpeedMs;

    const frame = SPLINE_TRACK.frames[self.frameIndex];
    const lateralOnRoad =
      (pos.x - frame.position.x) * frame.right.x +
      (pos.z - frame.position.z) * frame.right.z;
    const absLat = Math.abs(lateralOnRoad);
    const isWallScraping = absLat > 7.65 && horizSpeedMs > 6.0;
    const offRoadWheels = absLat > 7.15 && horizSpeedMs > 5.0;
    const inTunnel = frame.u >= 0.355 && frame.u <= 0.445;

    if (speedDrop > 3.2 && !sim.current.isBraking) {
      const strength = Math.min(1, (speedDrop - 2.5) / 14);
      sim.current.impactShake = Math.max(sim.current.impactShake, strength);
      playerCarState.impactEventNonce += 1;
      playerCarState.impactEventStrength = strength;
    } else if (isWallScraping) {
      sim.current.impactShake = Math.max(sim.current.impactShake, 0.22);
    }
    sim.current.impactShake = Math.max(0, sim.current.impactShake - dt * 3.4);

    // Story Step 1: Prologue "Dusk" action-gated lesson progression (never timer-based!)
    if (storeState.gameMode === 'prologue' && !storeState.prologueEvidenceOpen) {
      const lessonIdx = storeState.storySave.prologueLessonIndex;
      const lesson = PROLOGUE_LESSONS[lessonIdx];
      if (lesson) {
        if (lesson.id === 'gas') {
          if (controls.throttle > 0.25 && forwardSpeed > 7.5) {
            storeState.advancePrologueLesson();
          }
        } else if (lesson.id === 'steer') {
          if (Math.abs(controls.steer) > 0.3 && horizSpeedMs > 4.0) {
            sim.current.prologueSteerAccum += dt;
            if (sim.current.prologueSteerAccum >= 0.45) {
              sim.current.prologueSteerAccum = 0;
              storeState.advancePrologueLesson();
            }
          }
        } else if (lesson.id === 'brake_reverse') {
          if (controls.brake > 0.25 && forwardSpeed < -2.0) {
            storeState.advancePrologueLesson();
          }
        } else if (lesson.id === 'drift') {
          if (sim.current.isDrifting && Math.abs(lateralSpeed) >= 1.6) {
            sim.current.prologueDriftAccum += dt;
            if (sim.current.prologueDriftAccum >= 0.35) {
              sim.current.prologueDriftAccum = 0;
              storeState.advancePrologueLesson();
            }
          }
        } else if (lesson.id === 'nitro') {
          if (!sim.current.prologueNitroTopped) {
            sim.current.boostCharge = Math.max(sim.current.boostCharge, 55);
            sim.current.prologueNitroTopped = true;
          }
          if (sim.current.isBoosting && horizSpeedMs > 8.0) {
            sim.current.prologueParkMovedM = 0;
            storeState.advancePrologueLesson();
          }
        } else if (lesson.id === 'park') {
          sim.current.prologueParkMovedM += horizSpeedMs * dt;
          if (
            sim.current.prologueParkMovedM >= 15 &&
            horizSpeedMs < 0.55 &&
            controls.throttle === 0
          ) {
            storeState.triggerPrologueEvidence();
          }
        }
      }
    }

    const com = body.localCom();
    playerCarState.position.set(pos.x, pos.y, pos.z);
    playerCarState.quaternion.copy(_quat);
    playerCarState.forward.copy(_forward);
    playerCarState.right.copy(_right);
    playerCarState.velocity.copy(_vel);
    playerCarState.speedMs = horizSpeedMs;
    playerCarState.forwardSpeedMs = forwardSpeed;
    playerCarState.lateralSpeedMs = lateralSpeed;
    playerCarState.steerInput = controls.steer;
    playerCarState.isDrifting = sim.current.isDrifting;
    playerCarState.isBoosting = sim.current.isBoosting;
    playerCarState.isBraking = sim.current.isBraking;
    playerCarState.boostCharge = sim.current.boostCharge;
    playerCarState.boostPulse = sim.current.boostPulse;
    playerCarState.impactShake = sim.current.impactShake;
    playerCarState.isWallScraping = isWallScraping;
    playerCarState.scrapeSide = lateralOnRoad >= 0 ? 1 : -1;
    playerCarState.offRoadWheels = offRoadWheels;
    playerCarState.inTunnel = inTunnel;
    playerCarState.frameIndex = self.frameIndex;
    playerCarState.mass = body.mass();
    playerCarState.localComY = com.y;
    playerCarState.groundedWheels = grounded;
    playerCarState.lap = sim.current.lap;
    playerCarState.lapTimeSec = sim.current.lapTimeSec;
    playerCarState.bestLapSec = sim.current.bestLapSec;
    playerCarState.nextCheckpoint = sim.current.nextCheckpoint;
    playerCarState.lastCheckpointIndex = sim.current.lastCheckpointIndex;
  });

  // Visual sync (GLB wheels, lights, throttled HUD telemetry)
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const vehicle = vehicleRef.current;
    const model = carModelRef.current;

    if (vehicle && model) {
      const susp: [number, number, number, number] = [
        vehicle.wheelSuspensionLength(0) ?? TUNING.wheels.suspensionRestLength,
        vehicle.wheelSuspensionLength(1) ?? TUNING.wheels.suspensionRestLength,
        vehicle.wheelSuspensionLength(2) ?? TUNING.wheels.suspensionRestLength,
        vehicle.wheelSuspensionLength(3) ?? TUNING.wheels.suspensionRestLength,
      ];
      const steer: [number, number, number, number] = [
        vehicle.wheelSteering(0) ?? 0,
        vehicle.wheelSteering(1) ?? 0,
        0,
        0,
      ];
      const rot: [number, number, number, number] = [
        vehicle.wheelRotation(0) ?? 0,
        vehicle.wheelRotation(1) ?? 0,
        vehicle.wheelRotation(2) ?? 0,
        vehicle.wheelRotation(3) ?? 0,
      ];
      model.syncVisuals(
        susp,
        steer,
        rot,
        sim.current.isBraking || sim.current.isDrifting,
        sim.current.isBoosting
      );
    }

    // Throttle HUD store updates to ~20 Hz
    sim.current.hudTimer += dt;
    sim.current.darioGapTimer += dt;
    if (sim.current.hudTimer >= 0.05) {
      sim.current.hudTimer = 0;
      const standings = computeStandings();
      // Once the player crosses the line, freeze HUD position & finish time at the locked values
      const liveRank = standings.find((s) => s.isPlayer)?.position ?? 6;
      const myRank = sim.current.lockedFinishPosition ?? liveRank;
      playerCarState.positionRank = myRank;

      // Update Dario Kade time gap ~2x/sec in Chapter 1 only using fixed reference lap speed
      // (distance / reference speed so gap never balloons when player slows down or spins)
      const st = useGameStore.getState();
      let nextDarioGap = st.darioGapSec;
      if (st.gameMode === 'chapter01' && sim.current.darioGapTimer >= 0.5) {
        sim.current.darioGapTimer = 0;
        const playerEntry = raceRegistry.find((r) => r.isPlayer);
        const darioEntry = raceRegistry.find((r) => r.name === DARIO_KADE_TUNING.name);
        if (playerEntry && darioEntry) {
          const distDiffM =
            (darioEntry.totalProgress - playerEntry.totalProgress) * SPLINE_TRACK.totalLength;
          // Reference lap = 56.5s -> refSpeedMs = trackLength / 56.5 (~constant ~48-50 m/s)
          const refSpeedMs = SPLINE_TRACK.totalLength / 56.5;
          nextDarioGap = Math.round((distDiffM / refSpeedMs) * 10) / 10;
        }
      }

      st.setTelemetry({
        darioGapSec: st.gameMode === 'chapter01' ? nextDarioGap : null,
        speedKmh: playerCarState.speedMs * 3.6,
        forwardSpeedKmh: playerCarState.forwardSpeedMs * 3.6,
        steerVisual: playerCarState.steerInput,
        boost: sim.current.boostCharge,
        isDrifting: sim.current.isDrifting,
        isBoosting: sim.current.isBoosting,
        isAirborne: playerCarState.groundedWheels === 0,
        autoResetCountdown: sim.current.badStateTimer,
        isWrongWay: sim.current.isWrongWay,
        stuckCountdown: sim.current.stuckTimer,
        racePhase:
          useGameStore.getState().racePhase === 'menu' ? 'menu' : sim.current.racePhase,
        countdownSec: sim.current.countdownSec,
        raceTimeSec: sim.current.lockedFinishTimeSec ?? sim.current.raceTimeSec,
        position: myRank,
        lap: sim.current.lap,
        lapTimeSec: sim.current.lapTimeSec,
        bestLapSec: sim.current.bestLapSec,
        lastLapSec: sim.current.lastLapSec,
        nextCheckpoint: sim.current.nextCheckpoint,
        totalCheckpoints: SPLINE_TRACK.checkpoints.length,
        lastCheckpointIndex: sim.current.lastCheckpointIndex,
        bannerText: sim.current.bannerText,
        standings,
      });
    }
  });

  return (
    <RigidBody
      ref={chassisRef}
      colliders={false}
      position={INITIAL_SPAWN}
      linearDamping={TUNING.chassis.linearDamping}
      angularDamping={TUNING.chassis.angularDamping}
      canSleep={false}
    >
      {/* Upper chassis collider (450 kg at y=+0.16, 2.0m wide per CAR_SPEC.md) */}
      <CuboidCollider
        args={[
          TUNING.chassis.width / 2,
          TUNING.chassis.height / 2,
          TUNING.chassis.length / 2,
        ]}
        position={[0, TUNING.chassis.bodyColliderY, 0]}
        mass={TUNING.chassis.bodyMass}
        friction={0.08}
        restitution={0.15}
      />

      {/* Low underbody ballast collider (700 kg at y=-0.22 -> lowers CoM to -0.071m) */}
      <CuboidCollider
        args={[0.75, 0.08, 1.5]}
        position={[0, TUNING.chassis.ballastColliderY, 0]}
        mass={TUNING.chassis.ballastMass}
        friction={0.08}
        restitution={0.15}
      />

      {/* Hero GLB car model with player's chosen showcase paint */}
      <Suspense fallback={null}>
        <CarModel ref={carModelRef} paintColor={playerPaint} />
      </Suspense>
    </RigidBody>
  );
}
