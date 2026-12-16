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
 * Per-chapter difficulty scale applied on top of STORY_RIVAL_TUNING.globalPaceMultiplier.
 * Chapter 1 is the welcome chapter (lowest value); later chapters step up progressively.
 * Quick Race never uses this map.
 */
export const CHAPTER_DIFFICULTY = {
  ch01: 0.9,
  ch02: 0.93,
  ch03: 0.96,
  ch04: 0.99,
  ch05: 1.02,
  ch06: 1.05,
} as const;

export type StoryChapterDifficultyKey = keyof typeof CHAPTER_DIFFICULTY;

/** Optional honest safety-net reduction offered after 2 consecutive Chapter 1 failures */
export const EASIER_RIVALS_SCALE_DROP = 0.03;

/**
 * Shared Story Mode Rival Tuning (Chapter 1 & future Story chapters).
 * NEVER used by Quick Race — Quick Race keeps its own rivals and difficulty multiplier.
 */
export const STORY_RIVAL_TUNING = {
  /** Master pace multiplier applied to all Story rivals before CHAPTER_DIFFICULTY */
  globalPaceMultiplier: 1.22,

  /** Dario Kade (P1 in Chapter 1) — fastest car (~57–58s best lap in Ch 1), beatable on a good race */
  dario: {
    id: 'rival-1',
    name: 'DARIO KADE',
    minimapInitials: 'DK',
    paintColor: '#d4a24c', // Brass-gold coupe
    personality: 'late-braker' as AiPersonality,
    basePace: 1.0,
    laneBias: -0.6,
    cornerSpeedScale: 0.93,
    lookaheadBrakeSteps: 11,
    brakeGain: 1.48,
    steerGain: 1.9,
    overtakeShift: 3.4,
    launchRampSec: 0.55,
    launchInitialThrottle: 0.82,
    nameplateFadeStartM: 50,
    nameplateMaxDistM: 80,
    /** Defence (inside line into next corner, yields when alongside) */
    defendTriggerDistM: 20,
    defendSideClearanceM: 5.5,
    defendCornerLookaheadSteps: 18,
    defendInsideOffsetM: 2.4,
    defendLateralLerp: 3.3,
    /** 15s fight-back if passed by the player (smaller +0.01 bonus), then settles */
    fightBackDurationSec: 15.0,
    fightBackCooldownSec: 25.0,
    fightBackPaceBonus: 0.01,
    fightBackCornerBonus: 0.01,
    /** Light lead-only ease-off when > 6s ahead (ZERO behind rubber-banding) */
    leadEaseThresholdSec: 6.0,
    leadEaseMaxDrop: 0.035,
    /** Straight-line nitro */
    nitroStartDelaySec: 3.5,
    nitroStraightCurvatureMax: 0.0035,
    nitroMinSpeedMs: 28,
    nitroMaxSpeedRatio: 1.03,
    nitroBurstDurationSec: 2.2,
    nitroCooldownSec: 7.5,
    nitroFightBackCooldownSec: 5.0,
  },

  /**
   * Spread-out Story field (~58.5–62.0s best laps in Ch 1) so a clean player can pass
   * 1–2 rivals per lap while rivals still race each other cleanly.
   */
  pack: [
    {
      id: 'rival-2',
      name: 'VIPER',
      paintColor: '#18b6f6',
      personality: 'aggressive',
      basePace: 0.985,
      laneBias: 0.9,
    },
    {
      id: 'rival-3',
      name: 'SOLARIS',
      paintColor: '#ffbe0b',
      personality: 'late-braker',
      basePace: 0.97,
      laneBias: -0.7,
    },
    {
      id: 'rival-4',
      name: 'MANTIS',
      paintColor: '#65e629',
      personality: 'smooth',
      basePace: 0.962,
      laneBias: 0.6,
    },
    {
      id: 'rival-5',
      name: 'NOVA',
      paintColor: '#a855f7',
      personality: 'aggressive',
      basePace: 0.946,
      laneBias: -0.4,
    },
    {
      id: 'rival-6',
      name: 'GHOST',
      paintColor: '#e2e8f0',
      personality: 'smooth',
      basePace: 0.928,
      laneBias: 0.2,
    },
  ] as readonly StoryRivalEntry[],

  /** Distinct personalities for Story pack rivals — clean, reliable drivers with no easy mistakes */
  personalities: {
    aggressive: {
      lookaheadBrakeSteps: 13,
      cornerSpeedScale: 0.925,
      brakeGain: 1.26,
      steerGain: 1.88,
      launchRampSec: 0.75,
      launchInitialThrottle: 0.74,
      overtakeShift: 3.3,
    },
    smooth: {
      lookaheadBrakeSteps: 14,
      cornerSpeedScale: 0.915,
      brakeGain: 1.18,
      steerGain: 1.84,
      launchRampSec: 0.8,
      launchInitialThrottle: 0.72,
      overtakeShift: 3.1,
    },
    'late-braker': {
      lookaheadBrakeSteps: 12,
      cornerSpeedScale: 0.92,
      brakeGain: 1.42,
      steerGain: 1.86,
      launchRampSec: 0.76,
      launchInitialThrottle: 0.73,
      overtakeShift: 3.2,
    },
  } as Record<AiPersonality, StoryPersonalityTuning>,

  /** Slightly reduced pack defence & nitro; rivals still race each other cleanly, ZERO rubber-banding */
  packRacecraft: {
    defendTriggerDistM: 15,
    defendSideClearanceM: 5.5,
    defendCornerLookaheadSteps: 16,
    defendInsideOffsetM: 1.8,
    defendLateralLerp: 2.8,
    nitroStartDelaySec: 4.5,
    nitroStraightCurvatureMax: 0.0035,
    nitroMinSpeedMs: 30,
    nitroMaxSpeedRatio: 1.025,
    nitroBurstDurationSec: 1.5,
    nitroCooldownSec: 11.0,
  },
} as const;

export function getStoryChapterPaceMultiplier(
  chapterKey: StoryChapterDifficultyKey,
  easierRivals: boolean
): number {
  const chapterScale = Math.max(
    0.75,
    CHAPTER_DIFFICULTY[chapterKey] - (easierRivals ? EASIER_RIVALS_SCALE_DROP : 0)
  );
  return STORY_RIVAL_TUNING.globalPaceMultiplier * chapterScale;
}
