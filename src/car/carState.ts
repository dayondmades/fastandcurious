import * as THREE from 'three';
import { PLAYER_GRID_INDEX, getGridSpawn } from '../game/raceRegistry';

const gridSpawn = getGridSpawn(PLAYER_GRID_INDEX);

/**
 * Shared mutable ref for high-frequency (60+ Hz) car state read by the chase camera
 * and automated test hooks without triggering React re-renders.
 */
export const playerCarState = {
  position: gridSpawn.position.clone(),
  quaternion: new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    gridSpawn.yaw
  ),
  forward: gridSpawn.tangent.clone(),
  right: new THREE.Vector3(1, 0, 0),
  velocity: new THREE.Vector3(),
  speedMs: 0,
  forwardSpeedMs: 0,
  lateralSpeedMs: 0,
  steerInput: 0,
  isDrifting: false,
  isBoosting: false,
  isBraking: false,
  boostCharge: 35,
  /** Decaying 1..0 pulse triggered on boost ignition (drives CA pulse + camera kick) */
  boostPulse: 0,
  /** Decaying 1..0 shake spike triggered on impacts / wall scrapes */
  impactShake: 0,
  /** Incremented on sharp impacts for Web Audio thud */
  impactEventNonce: 0,
  impactEventStrength: 0,
  isWallScraping: false,
  scrapeSide: 0, // -1 left, +1 right
  offRoadWheels: false,
  inTunnel: false,
  frameIndex: gridSpawn.frameIndex,
  mass: 0,
  localComY: 0,
  groundedWheels: 0,
  suspensionLengths: [0, 0, 0, 0] as [number, number, number, number],
  lap: 1,
  lapTimeSec: 0,
  bestLapSec: null as number | null,
  nextCheckpoint: 1,
  lastCheckpointIndex: 0,
  positionRank: PLAYER_GRID_INDEX + 1,
};
