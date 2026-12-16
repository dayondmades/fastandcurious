import { TUNING } from './tuning';

/**
 * Single source of truth for the game title — change it here to update everywhere.
 */
export const GAME_TITLE = 'FAST AND CURIOUS';

export const HERO_CAR_NAME = 'APEX GT-S';

export interface PaintSwatch {
  id: string;
  name: string;
  hex: string;
}

export const PLAYER_PAINT_SWATCHES: PaintSwatch[] = [
  { id: 'sodium-ember', name: 'Sodium Ember', hex: '#e8502e' },
  { id: 'brass-gold', name: 'Brass Gold', hex: '#d4a24c' },
  { id: 'cold-cyan', name: 'Cold Cyan', hex: '#0ea5e9' },
  { id: 'midnight-navy', name: 'Midnight Navy', hex: '#2563eb' },
  { id: 'crimson-dusk', name: 'Crimson Dusk', hex: '#be123c' },
  { id: 'carbon-pearl', name: 'Carbon Pearl', hex: '#e2e8f0' },
];

export const LOADING_TIPS: string[] = [
  'Drift through corners to charge your Nitro bar.',
  'Brake before the 100m board entering Canyon Hairpin.',
  'Press C or tap Camera to switch between 1st-person Hood and 3rd-person Chase.',
  'Tilt steering auto-calibrates — tap Recenter anytime to adjust your grip.',
  'Use Nitro on the Start Straight and Fast Finish to pass rivals.',
];

export interface CarStatBar {
  label: string;
  valuePct: number; // 0..100
  display: string;
}

/**
 * Computes showcase stat bars directly from TUNING so they always reflect real physics.
 */
export function getHeroCarStats(): CarStatBar[] {
  const topKmh = Math.round(TUNING.engine.maxSpeedMs * 3.6);
  const boostKmh = Math.round(TUNING.engine.boostMaxSpeedMs * 3.6);
  const totalMass = TUNING.chassis.bodyMass + TUNING.chassis.ballastMass;
  const accelMs2 = (TUNING.engine.perWheelEngineForce * 4) / totalMass;
  const avgGrip = (TUNING.wheels.frontFrictionSlip + TUNING.wheels.rearFrictionSlip) * 0.5;

  return [
    {
      label: 'SPEED',
      valuePct: Math.min(100, Math.round((topKmh / 240) * 100)),
      display: `${topKmh} KM/H`,
    },
    {
      label: 'ACCELERATION',
      valuePct: Math.min(100, Math.round((accelMs2 / 18) * 100)),
      display: `${accelMs2.toFixed(1)} M/S²`,
    },
    {
      label: 'HANDLING',
      valuePct: Math.min(100, Math.round((avgGrip / 4.0) * 100)),
      display: `${avgGrip.toFixed(1)} G`,
    },
    {
      label: 'NITRO',
      valuePct: Math.min(100, Math.round((boostKmh / 270) * 100)),
      display: `${boostKmh} KM/H`,
    },
  ];
}
