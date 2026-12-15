/**
 * Apex Dusk — Centralized Tuning File
 * Change handling, drift, boost, camera, and reset feel here in one place.
 */

export const TUNING = {
  // --- Car chassis & mass ---
  chassis: {
    width: 2.0,
    height: 0.48,
    length: 4.16,
    /** Upper body collider mass (kg) placed at +0.16m */
    bodyMass: 450,
    bodyColliderY: 0.16,
    /** Low underbody ballast mass (kg) placed at -0.22m to genuinely lower CoM to -0.071m */
    ballastMass: 700,
    ballastColliderY: -0.22,
    linearDamping: 0.06,
    angularDamping: 2.4,
  },

  // --- Wheels & suspension ---
  wheels: {
    radius: 0.38,
    width: 0.28,
    frontZ: 1.38,
    rearZ: -1.35,
    halfTrackWidth: 0.92,
    connectionY: -0.02,
    suspensionRestLength: 0.34,
    suspensionStiffness: 32,
    suspensionCompression: 4.6,
    suspensionRelaxation: 5.2,
    maxSuspensionTravel: 0.24,
    maxSuspensionForce: 32000,
    frontFrictionSlip: 3.4,
    rearFrictionSlip: 3.2,
    sideFrictionStiffness: 1.5,
  },

  // --- Engine, speed, braking & aero ---
  engine: {
    /** Per-wheel drive force (N) — 4200 * 4 = 16,800 N total AWD */
    perWheelEngineForce: 4200,
    /** Per-wheel reverse force (N) */
    perWheelReverseForce: 2200,
    /** Per-wheel brake force (108 km/h -> 0 in ~1.4s) */
    perWheelBrakeForce: 160,
    /** Normal top speed in m/s (198 km/h) */
    maxSpeedMs: 55,
    /** Boost top speed in m/s (252 km/h) */
    boostMaxSpeedMs: 70,
    /** Reverse top speed in m/s (~30 km/h) */
    reverseMaxSpeedMs: 8.33,
    /** Brief pause at standstill before holding S engages reverse (seconds) */
    reverseEngageDelaySec: 0.35,
    /** Gentle downforce proportional to v^2 (keeps 4 wheels planted without bottoming out) */
    downforceCoeff: 0.6,
    /** Aerodynamic drag coefficient (multiplied by mass-scaled velocity) */
    dragCoeff: 0.00025,
  },

  // --- Steering ---
  steering: {
    /** Max front wheel steer angle (radians) at low speed */
    lowSpeedAngle: 0.54,
    /** Max front wheel steer angle (radians) at high speed */
    highSpeedAngle: 0.19,
    /** Speed (m/s) where steering reaches its high-speed limit */
    highSpeedThresholdMs: 48,
    /** How fast the wheels turn toward the target steer angle (rad/s) */
    steerResponse: 7.5,
    /** How fast the wheels return to center (rad/s) */
    steerReturnSpeed: 10.0,
  },

  // --- Drifting ---
  drift: {
    /** Minimum speed (m/s) required to initiate/sustain a drift */
    minSpeedMs: 11,
    /** Rear lateral grip multiplier while actively drifting (lower = wider slide) */
    rearGripMultiplier: 0.38,
    /** Front grip multiplier while drifting (keeps nose responsive) */
    frontGripMultiplier: 0.94,
    /** How quickly rear grip recovers after releasing drift (units/sec) */
    gripRecoveryRate: 2.8,
    /** Gentle arcade yaw assist while drifting into a turn */
    yawAssistTorque: 4200,
    /** Extra forward push while drifting so you don't bog down */
    driftDriveBonus: 1.08,
    /** Boost meter gained per second of clean drifting (0..100 scale) */
    boostChargePerSec: 26,
    /** Minimum lateral slip speed (m/s) to count as a clean drift */
    minSlipSpeedMs: 2.2,
  },

  // --- Boost ---
  boost: {
    /** Extra forward force (N) applied during boost */
    force: 14000,
    /** Boost meter consumed per second (0..100 scale) */
    drainPerSec: 32,
    /** Minimum boost meter required to start a boost */
    minChargeToStart: 12,
    /** Camera shake amplitude while boosting */
    cameraShake: 0.11,
  },

  // --- Forgiving walls ---
  walls: {
    friction: 0.06,
    restitution: 0.18,
    /** Caps spin rate so wall scrapes never spin the car out wildly */
    maxYawRateRadPerSec: 2.6,
  },

  // --- Auto-reset ---
  reset: {
    /** Seconds upside down or off-track before auto-reset */
    autoResetDelaySec: 2.0,
    /** Up-vector Y dot threshold below which the car counts as flipped */
    flippedUpThreshold: 0.35,
    /** Y height below which the car counts as off-track */
    fallOutY: -5,
    /** Spawn position & yaw (radians) on the Stage 1 test track */
    spawnPosition: [0, 0.85, 58] as [number, number, number],
    spawnYaw: -Math.PI / 2,
  },

  // --- Chase camera ---
  camera: {
    /** Base distance behind the car (meters) */
    baseDistance: 6.4,
    /** Extra pull-back distance at max speed / boost (meters) */
    speedPullback: 1.9,
    /** Camera height above chassis */
    height: 2.55,
    /** Look-at target height above chassis */
    lookAtHeight: 0.95,
    /** Look-ahead distance in front of the car */
    lookAheadDistance: 4.5,
    /** Sideways look-into-corner offset when steering */
    cornerLookIn: 1.6,
    /** Position follow smoothing (higher = tighter) */
    positionDamping: 8.5,
    /** Look-at target smoothing */
    lookAtDamping: 11.0,
    /** Field of view at rest (degrees) */
    restFov: 60,
    /** Field of view at normal top speed (degrees) */
    topSpeedFov: 72,
    /** Field of view during boost (degrees) */
    boostFov: 80,
    /** FOV interpolation speed */
    fovDamping: 6.0,
  },
} as const;
