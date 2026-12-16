/**
 * Unified input system for Desktop (WASD / Arrows), Mobile Touch (GAS/BRAKE pedals,
 * analog smoothed steering or tilt steering, multi-touch by pointerId),
 * Gamepad (standard mapping), and optional test autopilot.
 */

import { trackControlsUsedOnce } from '../analytics/analytics';

export interface CarControls {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  drift: boolean;
  boost: boolean;
  reset: boolean;
}

export type TouchControlKey = 'left' | 'right' | 'gas' | 'brake' | 'drift' | 'boost';

export interface TouchInputState {
  active: boolean;
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  drift: boolean;
  boost: boolean;
  /** Tap-to-boost latch: tapping BOOST engages boost until drained or tapped again */
  boostLatched: boolean;
  /** Smoothed analog steering value (-1 right .. +1 left) for touch pads / tilt */
  smoothedSteer: number;
  /** Tilt steering state */
  tiltEnabled: boolean;
  tiltSteer: number;
  /** Raw current tilt angle in degrees (used for zero-point calibration) */
  rawTiltDeg: number;
  /** Calibrated neutral offset in degrees */
  tiltZeroOffsetDeg: number;
}

const keyState = {
  up: false,
  down: false,
  left: false,
  right: false,
  drift: false,
  boost: false,
  reset: false,
};

export const touchInput: TouchInputState = {
  active: false,
  left: false,
  right: false,
  gas: false,
  brake: false,
  drift: false,
  boost: false,
  boostLatched: false,
  smoothedSteer: 0,
  tiltEnabled: false,
  tiltSteer: 0,
  rawTiltDeg: 0,
  tiltZeroOffsetDeg: 0,
};

// Multi-touch tracking by pointerId so 3+ simultaneous touches (steer + gas + drift) never clash
const activePointers = new Map<number, TouchControlKey>();

function recomputeTouchFlags() {
  touchInput.left = false;
  touchInput.right = false;
  touchInput.gas = false;
  touchInput.brake = false;
  touchInput.drift = false;
  touchInput.boost = false;

  for (const key of activePointers.values()) {
    touchInput[key] = true;
  }
  touchInput.active = activePointers.size > 0;
}

export function setTouchPointerDown(pointerId: number, key: TouchControlKey) {
  trackControlsUsedOnce('touch');
  activePointers.set(pointerId, key);
  if (key === 'boost') {
    // Tap-to-boost toggles/latches boost cleanly on touch devices
    touchInput.boostLatched = !touchInput.boostLatched;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(key === 'boost' ? 16 : 8);
  }
  recomputeTouchFlags();
}

export function setTouchPointerUp(pointerId: number) {
  if (activePointers.delete(pointerId)) {
    recomputeTouchFlags();
  }
}

export function clearAllTouchPointers() {
  activePointers.clear();
  touchInput.boostLatched = false;
  touchInput.smoothedSteer = 0;
  recomputeTouchFlags();
}

export function clearBoostLatch() {
  touchInput.boostLatched = false;
}

// --- Tilt Steering (DeviceOrientation with iOS permission prompt & zero-point calibration) ---
let tiltListenerAttached = false;
let pendingAutoCalibrate = false;

export function needsIosOrientationPermission(): boolean {
  if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
    return false;
  }
  const DOE = DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  return typeof DOE.requestPermission === 'function';
}

/**
 * Attempts to lock mobile screen orientation to landscape where supported (Android Chrome / PWA).
 * Silently ignored on browsers that restrict orientation lock (e.g. iOS Safari).
 */
export function tryLockLandscapeOrientation() {
  if (typeof window === 'undefined') return;
  try {
    const orient = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (o: string) => Promise<void> })
      | undefined;
    orient?.lock?.('landscape')?.catch(() => {});
  } catch {
    // Ignore unsupported browsers
  }
}

export function calibrateTiltSteering() {
  touchInput.tiltZeroOffsetDeg = touchInput.rawTiltDeg;
  touchInput.tiltSteer = 0;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(12);
  }
}

function handleDeviceOrientation(e: DeviceOrientationEvent) {
  const beta = e.beta ?? 0; // front-back tilt (becomes left-right in landscape)
  const gamma = e.gamma ?? 0; // left-right tilt in portrait

  // Determine screen orientation angle (0, 90, -90/270, 180)
  const orientAngle =
    typeof window !== 'undefined' && window.screen?.orientation
      ? window.screen.orientation.angle
      : typeof window !== 'undefined' && typeof (window as unknown as { orientation?: number }).orientation === 'number'
        ? (window as unknown as { orientation: number }).orientation
        : 0;

  let rawTiltDeg = 0;
  if (orientAngle === 90) {
    // Landscape-left: tilting left gives negative beta -> we want +1 for left
    rawTiltDeg = -beta;
  } else if (orientAngle === 270 || orientAngle === -90) {
    // Landscape-right: tilting left gives positive beta -> +1 for left
    rawTiltDeg = beta;
  } else {
    // Portrait: tilting left gives negative gamma -> +1 for left
    rawTiltDeg = -gamma;
  }

  touchInput.rawTiltDeg = rawTiltDeg;

  if (!touchInput.tiltEnabled) {
    touchInput.tiltSteer = 0;
    return;
  }

  if (pendingAutoCalibrate) {
    touchInput.tiltZeroOffsetDeg = rawTiltDeg;
    pendingAutoCalibrate = false;
  }

  const effectiveTilt = rawTiltDeg - touchInput.tiltZeroOffsetDeg;

  // 3.5 deg inner deadzone (eliminates hand tremor), progressive curve to 28 deg full lock
  const deadzoneDeg = 3.5;
  const maxTiltDeg = 28.0;
  if (Math.abs(effectiveTilt) < deadzoneDeg) {
    touchInput.tiltSteer = 0;
  } else {
    const sign = Math.sign(effectiveTilt);
    const linear = Math.min(
      1,
      (Math.abs(effectiveTilt) - deadzoneDeg) / (maxTiltDeg - deadzoneDeg)
    );
    touchInput.tiltSteer = sign * Math.pow(linear, 1.3);
  }
}

/**
 * Enables or disables tilt steering. Must be called from a user tap/click handler
 * so iOS Safari's DeviceOrientationEvent.requestPermission() prompt succeeds.
 */
export async function setTiltSteeringEnabled(enabled: boolean): Promise<boolean> {
  if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
    touchInput.tiltEnabled = false;
    touchInput.tiltSteer = 0;
    return false;
  }

  if (!enabled) {
    touchInput.tiltEnabled = false;
    touchInput.tiltSteer = 0;
    return false;
  }

  const DOE = DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  if (typeof DOE.requestPermission === 'function') {
    try {
      const res = await DOE.requestPermission();
      if (res !== 'granted') {
        touchInput.tiltEnabled = false;
        return false;
      }
    } catch {
      touchInput.tiltEnabled = false;
      return false;
    }
  }

  if (!tiltListenerAttached) {
    window.addEventListener('deviceorientation', handleDeviceOrientation);
    tiltListenerAttached = true;
  }
  pendingAutoCalibrate = true;
  touchInput.tiltEnabled = true;
  return true;
}

let autopilotOverride: Partial<CarControls> | null = null;
let listenersAttached = false;

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== 'string') return false;
  const tag = (target as HTMLElement).tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || (target as HTMLElement).isContentEditable === true;
}

function handleKey(e: KeyboardEvent, isDown: boolean) {
  if (isDown && isTextEntryTarget(e.target)) {
    return;
  }
  let isDrivingKey = true;
  switch (e.code) {
    case 'KeyW':
    case 'ArrowUp':
      keyState.up = isDown;
      break;
    case 'KeyS':
    case 'ArrowDown':
      keyState.down = isDown;
      break;
    case 'KeyA':
    case 'ArrowLeft':
      keyState.left = isDown;
      break;
    case 'KeyD':
    case 'ArrowRight':
      keyState.right = isDown;
      break;
    case 'Space':
      keyState.drift = isDown;
      if (isDown) e.preventDefault();
      break;
    case 'ShiftLeft':
    case 'ShiftRight':
      keyState.boost = isDown;
      break;
    case 'KeyR':
      keyState.reset = isDown;
      break;
    default:
      isDrivingKey = false;
      break;
  }
  if (isDown && isDrivingKey) {
    trackControlsUsedOnce('keyboard');
  }
}

export function attachInputListeners(): () => void {
  if (listenersAttached || typeof window === 'undefined') {
    return () => {};
  }
  listenersAttached = true;

  const onDown = (e: KeyboardEvent) => handleKey(e, true);
  const onUp = (e: KeyboardEvent) => handleKey(e, false);
  const onBlur = () => {
    keyState.up = false;
    keyState.down = false;
    keyState.left = false;
    keyState.right = false;
    keyState.drift = false;
    keyState.boost = false;
    keyState.reset = false;
    clearAllTouchPointers();
  };
  const onPreventGesture = (e: Event) => {
    e.preventDefault();
  };
  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  window.addEventListener('keydown', onDown);
  window.addEventListener('keyup', onUp);
  window.addEventListener('blur', onBlur);
  // Block iOS Safari pinch-zoom & long-press context menus while playing
  document.addEventListener('gesturestart', onPreventGesture, { passive: false });
  document.addEventListener('gesturechange', onPreventGesture, { passive: false });
  document.addEventListener('gestureend', onPreventGesture, { passive: false });
  window.addEventListener('contextmenu', onContextMenu);

  return () => {
    listenersAttached = false;
    window.removeEventListener('keydown', onDown);
    window.removeEventListener('keyup', onUp);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('gesturestart', onPreventGesture);
    document.removeEventListener('gesturechange', onPreventGesture);
    document.removeEventListener('gestureend', onPreventGesture);
    window.removeEventListener('contextmenu', onContextMenu);
  };
}

export function setAutopilotOverride(override: Partial<CarControls> | null) {
  autopilotOverride = override;
}

const DEADZONE = 0.14;

function applyDeadzone(value: number): number {
  if (Math.abs(value) < DEADZONE) return 0;
  return (value - Math.sign(value) * DEADZONE) / (1 - DEADZONE);
}

export function sampleControls(touchModeEnabled: boolean, dt = 1 / 60): CarControls {
  // 1. Keyboard (unchanged on desktop)
  let throttle = keyState.up ? 1 : 0;
  let brake = keyState.down ? 1 : 0;
  let steer = (keyState.left ? 1 : 0) - (keyState.right ? 1 : 0);
  let drift = keyState.drift;
  let boost = keyState.boost;
  let reset = keyState.reset;

  // 2. Touch controls — NO auto-accelerate! Throttle comes strictly from the GAS pedal.
  if (touchModeEnabled) {
    if (touchInput.gas) throttle = Math.max(throttle, 1);
    if (touchInput.brake) brake = Math.max(brake, 1);

    // Analog smoothed steering (pad ramp or tilt steering)
    const padSteerTarget = (touchInput.left ? 1 : 0) - (touchInput.right ? 1 : 0);
    const rawTouchSteer =
      padSteerTarget !== 0
        ? padSteerTarget
        : touchInput.tiltEnabled
          ? touchInput.tiltSteer
          : 0;

    const steerSmoothRate = Math.abs(rawTouchSteer) > 0.01 ? 6.8 : 9.5;
    touchInput.smoothedSteer +=
      (rawTouchSteer - touchInput.smoothedSteer) * Math.min(1, steerSmoothRate * dt);
    if (Math.abs(touchInput.smoothedSteer) < 0.005 && rawTouchSteer === 0) {
      touchInput.smoothedSteer = 0;
    }

    if (Math.abs(touchInput.smoothedSteer) > 0.005) {
      steer = touchInput.smoothedSteer;
    }

    if (touchInput.drift) drift = true;
    if (touchInput.boost || touchInput.boostLatched) boost = true;
  } else {
    touchInput.smoothedSteer = 0;
  }

  // 3. Gamepad (standard mapping)
  if (typeof navigator !== 'undefined' && navigator.getGamepads) {
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const stickX = applyDeadzone(pad.axes[0] ?? 0);
      const dpadLeft = pad.buttons[14]?.pressed ? 1 : 0;
      const dpadRight = pad.buttons[15]?.pressed ? 1 : 0;
      const padSteer = stickX !== 0 ? -stickX : dpadLeft - dpadRight;
      if (Math.abs(padSteer) > 0.01) steer = padSteer;

      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      const btnA = pad.buttons[0]?.pressed ? 1 : 0;
      const btnB = pad.buttons[1]?.pressed ? 1 : 0;
      const btnX = pad.buttons[2]?.pressed ?? false;
      const btnRB = pad.buttons[5]?.pressed ?? false;
      const btnY = pad.buttons[3]?.pressed ?? false;

      throttle = Math.max(throttle, rt, btnA);
      brake = Math.max(brake, lt);
      if (btnB || lt > 0.35) drift = true;
      if (btnX || btnRB) boost = true;
      if (btnY) reset = true;
      break;
    }
  }

  // 4. Optional autopilot override (for automated tests)
  if (autopilotOverride) {
    return {
      throttle: autopilotOverride.throttle ?? throttle,
      brake: autopilotOverride.brake ?? brake,
      steer: autopilotOverride.steer ?? steer,
      drift: autopilotOverride.drift ?? drift,
      boost: autopilotOverride.boost ?? boost,
      reset: autopilotOverride.reset ?? reset,
    };
  }

  return { throttle, brake, steer, drift, boost, reset };
}
