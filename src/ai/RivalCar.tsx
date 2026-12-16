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
import { useGameStore } from '../game/store';
import { CarModel, type CarModelHandle } from '../car/CarModel';
import { SPLINE_TRACK, hasCrossedCheckpoint } from '../track/trackData';
import {
  computeTotalProgress,
  findNearestFrameIndex,
  getGridSpawn,
  getRacerById,
  raceRegistry,
  type RivalConfig,
} from '../game/raceRegistry';
import { computeAiControls, type AiBrainState } from './aiController';

const WHEEL_MOUNTS: { pos: [number, number, number]; isFront: boolean }[] = [
  { pos: [TUNING.wheels.halfTrackWidth, TUNING.wheels.connectionY, TUNING.wheels.frontZ], isFront: true },
  { pos: [-TUNING.wheels.halfTrackWidth, TUNING.wheels.connectionY, TUNING.wheels.frontZ], isFront: true },
  { pos: [TUNING.wheels.halfTrackWidth, TUNING.wheels.connectionY, TUNING.wheels.rearZ], isFront: false },
  { pos: [-TUNING.wheels.halfTrackWidth, TUNING.wheels.connectionY, TUNING.wheels.rearZ], isFront: false },
];

const _quat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _up = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _currPos = new THREE.Vector3();
const _resetQuat = new THREE.Quaternion();
const _worldUp = new THREE.Vector3(0, 1, 0);

type VehicleController = ReturnType<ReturnType<typeof useRapier>['world']['createVehicleController']>;

interface RivalCarProps {
  config: RivalConfig;
}

export function RivalCar({ config }: RivalCarProps) {
  const { world } = useRapier();
  const chassisRef = useRef<RapierRigidBody | null>(null);
  const vehicleRef = useRef<VehicleController | null>(null);
  const carModelRef = useRef<CarModelHandle | null>(null);

  const initialSpawn = getGridSpawn(config.gridIndex);

  const sim = useRef({
    currentSteer: 0,
    isBraking: false,
    isBoosting: false,
    lastRaceNonce: 0,
    lap: 1,
    lapStartTimeSec: 0,
    nextCheckpoint: 1,
    prevPos: initialSpawn.position.clone(),
    brain: {
      smoothLateralOffset: config.laneBias,
      stuckTimer: 0,
    } as AiBrainState,
  });

  const placeOnGrid = () => {
    const body = chassisRef.current;
    if (!body) return;
    const spawn = getGridSpawn(config.gridIndex);
    _resetQuat.setFromAxisAngle(_worldUp, spawn.yaw);
    body.setTranslation(
      { x: spawn.position.x, y: spawn.position.y, z: spawn.position.z },
      true
    );
    body.setRotation(
      { x: _resetQuat.x, y: _resetQuat.y, z: _resetQuat.z, w: _resetQuat.w },
      true
    );
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);

    sim.current.currentSteer = 0;
    sim.current.isBraking = false;
    sim.current.isBoosting = false;
    sim.current.lap = 1;
    sim.current.lapStartTimeSec = 0;
    sim.current.nextCheckpoint = 1;
    sim.current.prevPos.copy(spawn.position);
    sim.current.brain.smoothLateralOffset = config.laneBias;
    sim.current.brain.stuckTimer = 0;
  };

  const recoverOnSpline = (frameIndex: number) => {
    const body = chassisRef.current;
    if (!body) return;
    const N = SPLINE_TRACK.frames.length;
    const candidateLanes = [0, -3.5, 3.5, -1.8, 1.8];
    let safePos: THREE.Vector3 | null = null;
    let safeYaw = 0;

    for (let stepBack = 0; stepBack <= 6 && !safePos; stepBack += 2) {
      const f = SPLINE_TRACK.frames[(frameIndex - stepBack + N) % N];
      for (const lane of candidateLanes) {
        const cand = f.position
          .clone()
          .addScaledVector(f.right, lane)
          .addScaledVector(f.up, 0.95);
        const clear = raceRegistry.every(
          (other) => other.id === config.id || other.position.distanceToSquared(cand) > 36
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
    sim.current.brain.stuckTimer = 0;
  };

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

  useBeforePhysicsStep(() => {
    const body = chassisRef.current;
    const vehicle = vehicleRef.current;
    if (!body || !vehicle) return;

    const dt = 1 / 60;
    const storeState = useGameStore.getState();

    // Instant race restart or leave-to-menu -> return cleanly to starting grid
    if (storeState.raceNonce !== sim.current.lastRaceNonce) {
      sim.current.lastRaceNonce = storeState.raceNonce;
      placeOnGrid();
      return;
    }

    if (storeState.isPaused || storeState.isPortraitBlocked || storeState.racePhase === 'menu') {
      return;
    }

    const pos = body.translation();
    _currPos.set(pos.x, pos.y, pos.z);
    const rot = body.rotation();
    _quat.set(rot.x, rot.y, rot.z, rot.w);
    _forward.set(0, 0, 1).applyQuaternion(_quat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_quat).normalize();
    const lv = body.linvel();
    _vel.set(lv.x, lv.y, lv.z);
    const horizSpeedMs = Math.hypot(lv.x, lv.z);

    // Update live race registry entry
    const self = getRacerById(config.id);
    self.position.copy(_currPos);
    self.forward.copy(_forward);
    self.velocity.copy(_vel);
    self.speedMs = horizSpeedMs;
    self.frameIndex = findNearestFrameIndex(_currPos, self.frameIndex);

    // Hold brakes during 3-2-1 countdown
    if (storeState.racePhase === 'countdown') {
      vehicle.setWheelSteering(0, 0);
      vehicle.setWheelSteering(1, 0);
      for (let i = 0; i < 4; i++) {
        vehicle.setWheelEngineForce(i, 0);
        vehicle.setWheelBrake(i, 120);
      }
      sim.current.isBraking = true;
      sim.current.isBoosting = false;
      vehicle.updateVehicle(dt);
      sim.current.prevPos.copy(_currPos);
      return;
    }

    // Stuck / flipped recovery so no AI car ever gets stuck
    const isFlippedOrFallen =
      _up.y < TUNING.reset.flippedUpThreshold || pos.y < TUNING.reset.fallOutY;
    if (!self.finished && (isFlippedOrFallen || horizSpeedMs < 2.2)) {
      sim.current.brain.stuckTimer += dt;
      if (sim.current.brain.stuckTimer >= 2.2) {
        recoverOnSpline(self.frameIndex);
        return;
      }
    } else {
      sim.current.brain.stuckTimer = 0;
    }

    // Ordered checkpoint & lap progression for AI
    const totalCps = SPLINE_TRACK.checkpoints.length;
    const raceTotalLaps = storeState.totalLaps;
    const expectedCp = SPLINE_TRACK.checkpoints[sim.current.nextCheckpoint];
    if (!self.finished && expectedCp && hasCrossedCheckpoint(sim.current.prevPos, _currPos, expectedCp)) {
      if (expectedCp.index === 0) {
        const lapDuration = storeState.raceTimeSec - sim.current.lapStartTimeSec;
        if (self.bestLapSec === null || lapDuration < self.bestLapSec) {
          self.bestLapSec = lapDuration;
        }
        sim.current.lapStartTimeSec = storeState.raceTimeSec;
        if (sim.current.lap >= raceTotalLaps) {
          self.finished = true;
          self.finishTimeSec = storeState.raceTimeSec;
        } else {
          sim.current.lap += 1;
          sim.current.nextCheckpoint = 1;
        }
      } else {
        sim.current.nextCheckpoint = (expectedCp.index + 1) % totalCps;
      }
    }
    self.lap = sim.current.lap;
    self.nextCheckpoint = sim.current.nextCheckpoint;
    self.totalProgress = self.finished
      ? raceTotalLaps + 1
      : computeTotalProgress(self.frameIndex, self.lap, self.nextCheckpoint);
    sim.current.prevPos.copy(_currPos);

    // Compute AI controls (apply Quick Race difficulty multiplier cleanly)
    const effectiveConfig: RivalConfig =
      storeState.aiPaceMultiplier === 1
        ? config
        : { ...config, basePace: config.basePace * storeState.aiPaceMultiplier };
    const ai = computeAiControls(
      effectiveConfig,
      self,
      raceRegistry,
      sim.current.brain,
      storeState.raceTimeSec,
      dt
    );

    const speedNorm = THREE.MathUtils.clamp(
      horizSpeedMs / TUNING.steering.highSpeedThresholdMs,
      0,
      1
    );
    const maxSteerAngle = THREE.MathUtils.lerp(
      TUNING.steering.lowSpeedAngle,
      TUNING.steering.highSpeedAngle,
      speedNorm
    );
    const targetSteer = ai.steer * maxSteerAngle;
    sim.current.currentSteer = THREE.MathUtils.lerp(
      sim.current.currentSteer,
      targetSteer,
      Math.min(1, TUNING.steering.steerResponse * dt)
    );

    const perWheelEngine = self.finished
      ? horizSpeedMs < 22
        ? TUNING.engine.perWheelEngineForce * 0.45
        : 0
      : ai.throttle * TUNING.engine.perWheelEngineForce;
    const perWheelBrake = ai.brake * TUNING.engine.perWheelBrakeForce;

    sim.current.isBraking = ai.brake > 0.1;
    sim.current.isBoosting = !self.finished && ai.boost;

    vehicle.setWheelSteering(0, sim.current.currentSteer);
    vehicle.setWheelSteering(1, sim.current.currentSteer);
    for (let i = 0; i < 4; i++) {
      vehicle.setWheelEngineForce(i, perWheelEngine);
      vehicle.setWheelBrake(i, perWheelBrake);
    }

    vehicle.updateVehicle(dt);

    // Optional mild boost thrust for aggressive rivals
    if (sim.current.isBoosting && horizSpeedMs < TUNING.engine.maxSpeedMs * 1.05) {
      const fx = _forward.x * TUNING.boost.force * 0.55 * dt;
      const fz = _forward.z * TUNING.boost.force * 0.55 * dt;
      body.applyImpulse({ x: fx, y: 0, z: fz }, true);
    }

    // Same downforce, drag, and forgiving wall stabilization as PlayerCar
    if (horizSpeedMs > 2) {
      const downforce = -TUNING.engine.downforceCoeff * horizSpeedMs * horizSpeedMs * dt;
      body.applyImpulse({ x: 0, y: downforce, z: 0 }, true);

      const mass = body.mass();
      const dragScale = -TUNING.engine.dragCoeff * mass * horizSpeedMs * dt;
      body.applyImpulse({ x: lv.x * dragScale, y: 0, z: lv.z * dragScale }, true);
    }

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
  });

  useFrame(() => {
    const vehicle = vehicleRef.current;
    const model = carModelRef.current;
    if (!vehicle || !model) return;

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

    model.syncVisuals(susp, steer, rot, sim.current.isBraking, sim.current.isBoosting);
  });

  return (
    <RigidBody
      ref={chassisRef}
      colliders={false}
      position={[
        initialSpawn.position.x,
        initialSpawn.position.y,
        initialSpawn.position.z,
      ]}
      linearDamping={TUNING.chassis.linearDamping}
      angularDamping={TUNING.chassis.angularDamping}
      canSleep={false}
    >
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
      <CuboidCollider
        args={[0.75, 0.08, 1.5]}
        position={[0, TUNING.chassis.ballastColliderY, 0]}
        mass={TUNING.chassis.ballastMass}
        friction={0.08}
        restitution={0.15}
      />

      <Suspense fallback={null}>
        <CarModel ref={carModelRef} paintColor={config.paintColor} />
      </Suspense>
    </RigidBody>
  );
}
