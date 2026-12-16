import type { AiPersonality } from '../game/raceRegistry';

export interface StoryRivalEntry {
  id: string;
  name: string;
  paintColor: string;
  personality: AiPersonality;
  basePace: number;
  laneBias: number;
}

export interface StoryPersonalityTuning {
  lookaheadBrakeSteps: number;
  cornerSpeedScale: number;
  brakeGain: number;
  steerGain: number;
  launchRampSec: number;
  launchInitialThrottle: number;
  overtakeShift: number;
}

/**
 * Shared Story Mode Rival Tuning (Chapter 1 & future Story chapters).
 * NEVER used by Quick Race — Quick Race keeps its own rivals and difficulty multiplier.
 */
export const STORY_RIVAL_TUNING = {
  /** Master pace multiplier applied to all Story rivals (Dario + pack), calibrated by 60 Hz measurement */
  globalPaceMultiplier: 1.15,

  /** Dario Kade (P1 in Chapter 1) — target best lap ~54.5–55.5s (faster than a 56.5s player) */
  dario: {
    id: 'rival-1',
    name: 'DARIO KADE',
    minimapInitials: 'DK',
    paintColor: '#d4a24c', // Brass-gold coupe
    personality: 'late-braker' as AiPersonality,
    basePace: 1.005,
    laneBias: -0.6,
    cornerSpeedScale: 0.94,
    lookaheadBrakeSteps: 11,
    brakeGain: 1.5,
    steerGain: 1.92,
    overtakeShift: 3.4,
    launchRampSec: 0.5,
    launchInitialThrottle: 0.85,
    nameplateFadeStartM: 50,
    nameplateMaxDistM: 80,
    /** Defence (inside line into next corner, yields when alongside) */
    defendTriggerDistM: 22,
    defendSideClearanceM: 5.5,
    defendCornerLookaheadSteps: 18,
    defendInsideOffsetM: 2.6,
    defendLateralLerp: 3.5,
    /** 15s fight-back if passed by the player, then settles */
    fightBackDurationSec: 15.0,
    fightBackCooldownSec: 25.0,
    fightBackPaceBonus: 0.02,
    fightBackCornerBonus: 0.02,
    /** Light lead-only ease-off when > 6s ahead (ZERO behind rubber-banding) */
    leadEaseThresholdSec: 6.0,
    leadEaseMaxDrop: 0.035,
    /** Straight-line nitro */
    nitroStartDelaySec: 3.0,
    nitroStraightCurvatureMax: 0.0035,
    nitroMinSpeedMs: 28,
    nitroMaxSpeedRatio: 1.04,
    nitroBurstDurationSec: 2.6,
    nitroCooldownSec: 6.5,
    nitroFightBackCooldownSec: 4.0,
  },

  /**
   * Tightly packed Story field calibrated to target best laps:
   *   - Viper, Solaris: ~55.5–57.0s
   *   - Mantis, Nova: ~56.5–58.5s
   * Chapter 1 uses the first 4 alongside Dario (6 cars total with player at P6).
   */
  pack: [
    {
      id: 'rival-2',
      name: 'VIPER',
      paintColor: '#18b6f6',
      personality: 'aggressive',
      basePace: 0.996,
      laneBias: 0.9,
    },
    {
      id: 'rival-3',
      name: 'SOLARIS',
      paintColor: '#ffbe0b',
      personality: 'late-braker',
      basePace: 0.992,
      laneBias: -0.7,
    },
    {
      id: 'rival-4',
      name: 'MANTIS',
      paintColor: '#65e629',
      personality: 'smooth',
      basePace: 0.986,
      laneBias: 0.6,
    },
    {
      id: 'rival-5',
      name: 'NOVA',
      paintColor: '#a855f7',
      personality: 'aggressive',
      basePace: 0.976,
      laneBias: -0.4,
    },
    {
      id: 'rival-6',
      name: 'GHOST',
      paintColor: '#e2e8f0',
      personality: 'smooth',
      basePace: 0.972,
      laneBias: 0.2,
    },
  ] as readonly StoryRivalEntry[],

  /** Distinct personalities for Story pack rivals — all strong, clean drivers with no easy mistakes */
  personalities: {
    aggressive: {
      lookaheadBrakeSteps: 13,
      cornerSpeedScale: 0.935,
      brakeGain: 1.28,
      steerGain: 1.9,
      launchRampSec: 0.68,
      launchInitialThrottle: 0.78,
      overtakeShift: 3.4,
    },
    smooth: {
      lookaheadBrakeSteps: 14,
      cornerSpeedScale: 0.925,
      brakeGain: 1.2,
      steerGain: 1.85,
      launchRampSec: 0.72,
      launchInitialThrottle: 0.76,
      overtakeShift: 3.2,
    },
    'late-braker': {
      lookaheadBrakeSteps: 12,
      cornerSpeedScale: 0.93,
      brakeGain: 1.44,
      steerGain: 1.88,
      launchRampSec: 0.7,
      launchInitialThrottle: 0.77,
      overtakeShift: 3.3,
    },
  } as Record<AiPersonality, StoryPersonalityTuning>,

  /** Pack racecraft: defend & overtake against any car (player or rival) + straight-line nitro, NO rubber-banding */
  packRacecraft: {
    defendTriggerDistM: 18,
    defendSideClearanceM: 5.5,
    defendCornerLookaheadSteps: 16,
    defendInsideOffsetM: 2.2,
    defendLateralLerp: 3.2,
    nitroStartDelaySec: 3.5,
    nitroStraightCurvatureMax: 0.0035,
    nitroMinSpeedMs: 30,
    nitroMaxSpeedRatio: 1.035,
    nitroBurstDurationSec: 2.0,
    nitroCooldownSec: 8.5,
  },
} as const;
