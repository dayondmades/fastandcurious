import { create } from 'zustand';
import {
  TOTAL_LAPS,
  TOTAL_RACERS,
  PLAYER_GRID_INDEX,
  configureRaceGrid,
  resetRaceRegistry,
  type StandingEntry,
} from './raceRegistry';
import {
  QUICK_RACE_DIFFICULTY_MULTIPLIER,
  loadQuickRaceSettings,
  saveQuickRaceSettings,
  type QuickRaceSettings,
} from './quickRace';
import { PLAYER_PAINT_SWATCHES } from './brand';
import {
  clearStorySave,
  finalizeDriverName,
  loadStorySave,
  saveStorySave,
} from '../story/storySave';
import { PROLOGUE_LESSONS, PROLOGUE_META } from '../story/cases/case01/prologue';
import { CHAPTER_01_FIRST_LIGHT } from '../story/cases/case01/chapter01';
import type { StorySaveData } from '../story/types';
import {
  initAnalytics,
  isAnalyticsEnabled,
  setAnalyticsEnabled,
  track,
} from '../analytics/analytics';

export type SessionPhase = 'boot' | 'loading' | 'intro' | 'showcase' | 'race';
export type MenuScreen =
  | 'main'
  | 'quick_race'
  | 'garage'
  | 'story_hub'
  | 'case_files'
  | 'evidence_board'
  | 'chapter_briefing';
export type GameMode = 'prologue' | 'chapter01' | 'race';
export type ChapterOutcome = 'none' | 'success' | 'failure';
export type RacePhase = 'menu' | 'countdown' | 'racing' | 'finished';
export type CameraMode = 'third' | 'first';
export type QualityTier = 'low' | 'medium' | 'high';

function readStoredString(key: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  try {
    const v = window.localStorage.getItem(key);
    if (v) return v;
  } catch {
    // Ignore storage restrictions
  }
  return fallback;
}

function readSessionBool(key: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

function readStoredBool(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const v = window.localStorage.getItem(key);
    if (v === 'true') return true;
    if (v === 'false') return false;
  } catch {
    // Ignore storage restrictions
  }
  return fallback;
}

function readStoredNumber(key: string, fallback: number): number {
  if (typeof window === 'undefined') return fallback;
  try {
    const v = window.localStorage.getItem(key);
    if (v !== null) {
      const n = Number(v);
      if (Number.isFinite(n)) return Math.max(0, Math.min(1, n));
    }
  } catch {
    // Ignore
  }
  return fallback;
}

export interface TelemetryState {
  speedKmh: number;
  forwardSpeedKmh: number;
  steerVisual: number; // -1 (right) .. +1 (left) for live tilt/steering indicator
  boost: number; // 0 to 100
  isDrifting: boolean;
  isBoosting: boolean;
  isAirborne: boolean;
  autoResetCountdown: number; // 0 when not resetting, > 0 while counting up to auto-recover
  isWrongWay: boolean;
  stuckCountdown: number; // 0..3.0s while stuck facing wall / wedged
  isPaused: boolean;
  isPortraitBlocked: boolean; // true on touch/mobile when held vertically
  sessionPhase: SessionPhase;
  menuScreen: MenuScreen;
  garageReturnScreen: 'main' | 'story_hub';
  quickRaceSettings: QuickRaceSettings;
  aiPaceMultiplier: number;
  chapter01Outcome: ChapterOutcome;
  darioGapSec: number | null;
  introSeenInSession: boolean;
  audioUnlocked: boolean;
  loadProgress: number; // 0..100
  loadStageText: string;
  loadError: string | null;
  playerPaint: string;
  gameMode: GameMode;
  storySave: StorySaveData;
  showNamePrompt: boolean;
  prologueEvidenceOpen: boolean;
  feedbackOpen: boolean;
  feedbackInitialRating: number | null;
  racePhase: RacePhase;
  countdownSec: number; // 3.0 -> 0.0 during countdown
  raceTimeSec: number;
  position: number; // 1..6
  totalRacers: number;
  totalLaps: number;
  lap: number;
  lapTimeSec: number;
  bestLapSec: number | null;
  lastLapSec: number | null;
  nextCheckpoint: number;
  totalCheckpoints: number;
  lastCheckpointIndex: number;
  bannerText: string | null;
  standings: StandingEntry[];
  resetNonce: number;
  raceNonce: number;
  touchUiVisible: boolean;
  tiltSteeringEnabled: boolean;
  cameraMode: CameraMode;
  qualityTier: QualityTier;
  audioMuted: boolean;
  masterVolume: number;
  musicEnabled: boolean;
  analyticsEnabled: boolean;
  showFps: boolean;
  fps: number;
  drawCalls: number;
  activeDpr: number;
  setTelemetry: (
    partial: Partial<
      Omit<
        TelemetryState,
        | 'setTelemetry'
        | 'triggerReset'
        | 'restartRace'
        | 'setPaused'
        | 'togglePause'
        | 'leaveRace'
        | 'setTouchUiVisible'
        | 'setTiltSteeringState'
        | 'setPortraitBlocked'
        | 'toggleCameraMode'
        | 'setQualityTier'
        | 'toggleAudioMuted'
        | 'setMasterVolume'
        | 'toggleMusicEnabled'
        | 'toggleAnalyticsEnabled'
        | 'toggleShowFps'
        | 'setSessionPhase'
        | 'setMenuScreen'
        | 'openGarage'
        | 'updateQuickRaceSettings'
        | 'markIntroSeen'
        | 'setAudioUnlocked'
        | 'setLoadState'
        | 'setPlayerPaint'
        | 'startGame'
        | 'startQuickRace'
        | 'startPrologue'
        | 'startChapter01Race'
        | 'completeChapter01Race'
        | 'toggleEasierStoryRivals'
        | 'leaveToStoryHub'
        | 'leaveToEvidenceBoard'
        | 'openNamePrompt'
        | 'closeNamePrompt'
        | 'openFeedback'
        | 'closeFeedback'
        | 'submitDriverName'
        | 'advancePrologueLesson'
        | 'triggerPrologueEvidence'
        | 'finishPrologueAndReturn'
        | 'resetStoryProgress'
      >
    >
  ) => void;
  triggerReset: () => void;
  restartRace: () => void;
  setPaused: (paused: boolean) => void;
  togglePause: () => void;
  leaveRace: () => void;
  setTouchUiVisible: (visible: boolean) => void;
  setTiltSteeringState: (enabled: boolean) => void;
  setPortraitBlocked: (blocked: boolean) => void;
  toggleCameraMode: () => void;
  setQualityTier: (tier: QualityTier) => void;
  toggleAudioMuted: () => void;
  setMasterVolume: (vol: number) => void;
  toggleMusicEnabled: () => void;
  toggleAnalyticsEnabled: () => void;
  toggleShowFps: () => void;
  setSessionPhase: (phase: SessionPhase) => void;
  setMenuScreen: (screen: MenuScreen) => void;
  openGarage: (returnTo: 'main' | 'story_hub') => void;
  updateQuickRaceSettings: (partial: Partial<QuickRaceSettings>) => void;
  markIntroSeen: () => void;
  setAudioUnlocked: (unlocked: boolean) => void;
  setLoadState: (progress: number, stageText: string, error?: string | null) => void;
  setPlayerPaint: (hex: string) => void;
  startGame: () => void;
  startQuickRace: () => void;
  startPrologue: () => void;
  startChapter01Race: () => void;
  completeChapter01Race: (position: number) => void;
  toggleEasierStoryRivals: () => void;
  leaveToStoryHub: () => void;
  leaveToEvidenceBoard: () => void;
  openNamePrompt: () => void;
  closeNamePrompt: () => void;
  openFeedback: (initialRating?: number | null) => void;
  closeFeedback: () => void;
  submitDriverName: (rawName: string) => void;
  advancePrologueLesson: () => void;
  triggerPrologueEvidence: () => void;
  finishPrologueAndReturn: () => void;
  resetStoryProgress: () => void;
}

const isCoarsePointerDevice =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(pointer: coarse)').matches;

export const useGameStore = create<TelemetryState>((set) => ({
  speedKmh: 0,
  forwardSpeedKmh: 0,
  steerVisual: 0,
  boost: 35,
  isDrifting: false,
  isBoosting: false,
  isAirborne: false,
  autoResetCountdown: 0,
  isWrongWay: false,
  stuckCountdown: 0,
  isPaused: false,
  isPortraitBlocked: false,
  sessionPhase: 'boot',
  menuScreen: 'main',
  garageReturnScreen: 'main',
  quickRaceSettings: loadQuickRaceSettings(),
  aiPaceMultiplier: 1.0,
  chapter01Outcome: 'none',
  darioGapSec: null,
  introSeenInSession: readSessionBool('fc-intro-seen'),
  audioUnlocked: false,
  loadProgress: 0,
  loadStageText: 'Initializing engine...',
  loadError: null,
  playerPaint: readStoredString('fc-player-paint', PLAYER_PAINT_SWATCHES[0].hex),
  gameMode: 'race',
  storySave: loadStorySave(),
  showNamePrompt: false,
  prologueEvidenceOpen: false,
  feedbackOpen: false,
  feedbackInitialRating: null,
  racePhase: 'countdown',
  countdownSec: 3.2,
  raceTimeSec: 0,
  position: PLAYER_GRID_INDEX + 1,
  totalRacers: TOTAL_RACERS,
  totalLaps: TOTAL_LAPS,
  lap: 1,
  lapTimeSec: 0,
  bestLapSec: null,
  lastLapSec: null,
  nextCheckpoint: 1,
  totalCheckpoints: 8,
  lastCheckpointIndex: 0,
  bannerText: null,
  standings: [],
  resetNonce: 0,
  raceNonce: 0,
  touchUiVisible: isCoarsePointerDevice,
  tiltSteeringEnabled: false,
  cameraMode: 'third',
  // Phones default to low quality tier; desktop defaults to high
  qualityTier: isCoarsePointerDevice ? 'low' : 'high',
  audioMuted: readStoredBool('apex-dusk-muted', false),
  masterVolume: readStoredNumber('apex-dusk-volume', 0.75),
  musicEnabled: readStoredBool('fc-music-enabled', true),
  analyticsEnabled: isAnalyticsEnabled(),
  showFps: false,
  fps: 60,
  drawCalls: 0,
  activeDpr: 1,

  setTelemetry: (partial) => set(partial),
  triggerReset: () => set((s) => ({ resetNonce: s.resetNonce + 1, isPaused: false })),
  restartRace: () => {
    set((s) => {
      if (s.gameMode === 'chapter01') {
        // Re-apply Chapter 1 grid so any Easier Rivals toggle change takes effect immediately on Retry
        configureRaceGrid({
          laps: CHAPTER_01_FIRST_LIGHT.laps,
          rivalCount: CHAPTER_01_FIRST_LIGHT.rivals,
          includeDario: true,
          storyMode: true,
          chapterKey: 'ch01',
          easierRivals: s.storySave.easierStoryRivals,
        });
      }
      resetRaceRegistry();
      return {
        isPaused: false,
        chapter01Outcome: 'none',
        darioGapSec: null,
        racePhase: 'countdown',
        countdownSec: 3.2,
        raceTimeSec: 0,
        position: s.totalRacers,
        lap: 1,
        lapTimeSec: 0,
        bestLapSec: null,
        lastLapSec: null,
        nextCheckpoint: 1,
        lastCheckpointIndex: 0,
        bannerText: null,
        standings: [],
        boost: 35,
        speedKmh: 0,
        autoResetCountdown: 0,
        isWrongWay: false,
        stuckCountdown: 0,
        raceNonce: s.raceNonce + 1,
      };
    });
  },
  setPaused: (paused) =>
    set((s) => (s.racePhase === 'menu' || s.racePhase === 'finished' ? s : { isPaused: paused })),
  togglePause: () =>
    set((s) =>
      s.racePhase === 'menu' || s.racePhase === 'finished' ? s : { isPaused: !s.isPaused }
    ),
  leaveRace: () => {
    resetRaceRegistry();
    set((s) => ({
      isPaused: false,
      prologueEvidenceOpen: false,
      chapter01Outcome: 'none',
      sessionPhase: 'showcase',
      menuScreen: s.gameMode === 'prologue' || s.gameMode === 'chapter01' ? 'story_hub' : 'main',
      racePhase: 'countdown',
      countdownSec: 3.2,
      raceTimeSec: 0,
      position: PLAYER_GRID_INDEX + 1,
      lap: 1,
      lapTimeSec: 0,
      bestLapSec: null,
      lastLapSec: null,
      nextCheckpoint: 1,
      lastCheckpointIndex: 0,
      bannerText: null,
      standings: [],
      boost: 35,
      speedKmh: 0,
      autoResetCountdown: 0,
      isWrongWay: false,
      stuckCountdown: 0,
      raceNonce: s.raceNonce + 1,
    }));
  },
  leaveToStoryHub: () => {
    resetRaceRegistry();
    set((s) => ({
      isPaused: false,
      prologueEvidenceOpen: false,
      chapter01Outcome: 'none',
      sessionPhase: 'showcase',
      menuScreen: 'story_hub',
      racePhase: 'countdown',
      raceNonce: s.raceNonce + 1,
    }));
  },
  leaveToEvidenceBoard: () => {
    resetRaceRegistry();
    set((s) => ({
      isPaused: false,
      prologueEvidenceOpen: false,
      chapter01Outcome: 'none',
      sessionPhase: 'showcase',
      menuScreen: 'evidence_board',
      racePhase: 'countdown',
      raceNonce: s.raceNonce + 1,
    }));
  },
  startGame: () => {
    configureRaceGrid({ laps: TOTAL_LAPS, rivalCount: 5, includeDario: false });
    resetRaceRegistry();
    set((s) => ({
      isPaused: false,
      prologueEvidenceOpen: false,
      chapter01Outcome: 'none',
      gameMode: 'race',
      sessionPhase: 'race',
      racePhase: 'countdown',
      countdownSec: 3.2,
      raceTimeSec: 0,
      totalLaps: TOTAL_LAPS,
      totalRacers: TOTAL_RACERS,
      aiPaceMultiplier: 1.0,
      position: TOTAL_RACERS,
      lap: 1,
      lapTimeSec: 0,
      bestLapSec: null,
      lastLapSec: null,
      nextCheckpoint: 1,
      lastCheckpointIndex: 0,
      bannerText: null,
      standings: [],
      boost: 35,
      speedKmh: 0,
      autoResetCountdown: 0,
      isWrongWay: false,
      stuckCountdown: 0,
      raceNonce: s.raceNonce + 1,
    }));
  },
  startQuickRace: () => {
    set((s) => {
      const qr = s.quickRaceSettings;
      configureRaceGrid({ laps: qr.laps, rivalCount: qr.rivals, includeDario: false });
      resetRaceRegistry();
      const totalRacers = qr.rivals + 1;
      return {
        isPaused: false,
        prologueEvidenceOpen: false,
        chapter01Outcome: 'none',
        gameMode: 'race',
        sessionPhase: 'race',
        racePhase: 'countdown',
        countdownSec: 3.2,
        raceTimeSec: 0,
        totalLaps: qr.laps,
        totalRacers,
        aiPaceMultiplier: QUICK_RACE_DIFFICULTY_MULTIPLIER[qr.difficulty],
        position: totalRacers,
        lap: 1,
        lapTimeSec: 0,
        bestLapSec: null,
        lastLapSec: null,
        nextCheckpoint: 1,
        lastCheckpointIndex: 0,
        bannerText: null,
        standings: [],
        boost: 35,
        speedKmh: 0,
        autoResetCountdown: 0,
        isWrongWay: false,
        stuckCountdown: 0,
        raceNonce: s.raceNonce + 1,
      };
    });
  },
  startPrologue: () => {
    configureRaceGrid({ laps: 1, rivalCount: 0, includeDario: false });
    resetRaceRegistry();
    track('chapter_start', { chapter: PROLOGUE_META.id });
    set((s) => ({
      isPaused: false,
      showNamePrompt: false,
      prologueEvidenceOpen: false,
      chapter01Outcome: 'none',
      gameMode: 'prologue',
      sessionPhase: 'race',
      racePhase: 'racing',
      countdownSec: 0,
      raceTimeSec: 0,
      totalLaps: 1,
      totalRacers: 1,
      aiPaceMultiplier: 1.0,
      position: 1,
      lap: 1,
      lapTimeSec: 0,
      bestLapSec: null,
      lastLapSec: null,
      nextCheckpoint: 1,
      lastCheckpointIndex: 0,
      bannerText: null,
      standings: [],
      boost: 45,
      speedKmh: 0,
      autoResetCountdown: 0,
      isWrongWay: false,
      stuckCountdown: 0,
      raceNonce: s.raceNonce + 1,
    }));
  },
  startChapter01Race: () => {
    set((s) => {
      configureRaceGrid({
        laps: CHAPTER_01_FIRST_LIGHT.laps,
        rivalCount: CHAPTER_01_FIRST_LIGHT.rivals,
        includeDario: true,
        storyMode: true,
        chapterKey: 'ch01',
        easierRivals: s.storySave.easierStoryRivals,
      });
      resetRaceRegistry();
      track('chapter_start', { chapter: CHAPTER_01_FIRST_LIGHT.chapterId });
      const totalRacers = CHAPTER_01_FIRST_LIGHT.rivals + 1;
      return {
        isPaused: false,
        showNamePrompt: false,
        prologueEvidenceOpen: false,
        chapter01Outcome: 'none',
        gameMode: 'chapter01',
        sessionPhase: 'race',
        racePhase: 'countdown',
        darioGapSec: null,
        countdownSec: 3.2,
        raceTimeSec: 0,
        totalLaps: CHAPTER_01_FIRST_LIGHT.laps,
        totalRacers,
        aiPaceMultiplier: 1.0,
        position: totalRacers,
        lap: 1,
        lapTimeSec: 0,
        bestLapSec: null,
        lastLapSec: null,
        nextCheckpoint: 1,
        lastCheckpointIndex: 0,
        bannerText: null,
        standings: [],
        boost: 35,
        speedKmh: 0,
        autoResetCountdown: 0,
        isWrongWay: false,
        stuckCountdown: 0,
        raceNonce: s.raceNonce + 1,
      };
    });
  },
  completeChapter01Race: (position: number) => {
    track('chapter_complete', {
      chapter: CHAPTER_01_FIRST_LIGHT.chapterId,
      position,
    });
    const succeeded = position <= CHAPTER_01_FIRST_LIGHT.targetTopPosition;
    set((s) => {
      if (!succeeded) {
        const nextSave: StorySaveData = {
          ...s.storySave,
          ch01ConsecutiveFails: s.storySave.ch01ConsecutiveFails + 1,
        };
        saveStorySave(nextSave);
        return { storySave: nextSave, chapter01Outcome: 'failure' };
      }
      const completed = s.storySave.completedChapterIds.includes(CHAPTER_01_FIRST_LIGHT.chapterId)
        ? s.storySave.completedChapterIds
        : [...s.storySave.completedChapterIds, CHAPTER_01_FIRST_LIGHT.chapterId];
      const unlockedChapters = s.storySave.unlockedChapterIds.includes(
        CHAPTER_01_FIRST_LIGHT.unlocksChapterId
      )
        ? s.storySave.unlockedChapterIds
        : [...s.storySave.unlockedChapterIds, CHAPTER_01_FIRST_LIGHT.unlocksChapterId];
      const unlockedClues = s.storySave.unlockedClueIds.includes(
        CHAPTER_01_FIRST_LIGHT.rewardClueId
      )
        ? s.storySave.unlockedClueIds
        : [...s.storySave.unlockedClueIds, CHAPTER_01_FIRST_LIGHT.rewardClueId];
      const nextSave: StorySaveData = {
        ...s.storySave,
        completedChapterIds: completed,
        unlockedChapterIds: unlockedChapters,
        unlockedClueIds: unlockedClues,
        ch01ConsecutiveFails: 0,
      };
      saveStorySave(nextSave);
      return { storySave: nextSave, chapter01Outcome: 'success' };
    });
  },
  toggleEasierStoryRivals: () => {
    set((s) => {
      const next = !s.storySave.easierStoryRivals;
      const nextSave: StorySaveData = {
        ...s.storySave,
        easierStoryRivals: next,
      };
      saveStorySave(nextSave);
      track('story_easier_rivals', { enabled: next ? 1 : 0 });
      return { storySave: nextSave };
    });
  },
  openNamePrompt: () => set({ showNamePrompt: true }),
  closeNamePrompt: () => set({ showNamePrompt: false }),
  openFeedback: (initialRating = null) => {
    track('feedback_open');
    set((s) => ({
      feedbackOpen: true,
      feedbackInitialRating: initialRating,
      // Pause the game automatically if opened during an active race
      isPaused:
        s.sessionPhase === 'race' && s.racePhase !== 'finished' && s.racePhase !== 'menu'
          ? true
          : s.isPaused,
    }));
  },
  closeFeedback: () => set({ feedbackOpen: false, feedbackInitialRating: null }),
  submitDriverName: (rawName: string) => {
    const cleanName = finalizeDriverName(rawName);
    set((s) => {
      const nextSave: StorySaveData = {
        ...s.storySave,
        driverName: cleanName,
      };
      saveStorySave(nextSave);
      return { storySave: nextSave, showNamePrompt: false };
    });
  },
  advancePrologueLesson: () =>
    set((s) => {
      const nextIdx = Math.min(
        PROLOGUE_LESSONS.length - 1,
        s.storySave.prologueLessonIndex + 1
      );
      if (nextIdx === s.storySave.prologueLessonIndex) return s;
      const nextSave: StorySaveData = {
        ...s.storySave,
        prologueLessonIndex: nextIdx,
      };
      saveStorySave(nextSave);
      return { storySave: nextSave };
    }),
  triggerPrologueEvidence: () =>
    set((s) => {
      const clueId = PROLOGUE_META.rewardClueId;
      const clues = s.storySave.unlockedClueIds.includes(clueId)
        ? s.storySave.unlockedClueIds
        : [...s.storySave.unlockedClueIds, clueId];
      const completed = s.storySave.completedChapterIds.includes(PROLOGUE_META.id)
        ? s.storySave.completedChapterIds
        : [...s.storySave.completedChapterIds, PROLOGUE_META.id];
      const unlocked = s.storySave.unlockedChapterIds.includes(CHAPTER_01_FIRST_LIGHT.chapterId)
        ? s.storySave.unlockedChapterIds
        : [...s.storySave.unlockedChapterIds, CHAPTER_01_FIRST_LIGHT.chapterId];
      const nextSave: StorySaveData = {
        ...s.storySave,
        prologueCompleted: true,
        prologueLessonIndex: PROLOGUE_LESSONS.length - 1,
        completedChapterIds: completed,
        unlockedChapterIds: unlocked,
        unlockedClueIds: clues,
      };
      saveStorySave(nextSave);
      track('prologue_complete');
      track('chapter_complete', { chapter: PROLOGUE_META.id, position: 1 });
      return { storySave: nextSave, prologueEvidenceOpen: true };
    }),
  finishPrologueAndReturn: () => {
    resetRaceRegistry();
    set((s) => ({
      prologueEvidenceOpen: false,
      isPaused: false,
      sessionPhase: 'showcase',
      menuScreen: 'story_hub',
      gameMode: 'race',
      racePhase: 'countdown',
      raceNonce: s.raceNonce + 1,
    }));
  },
  resetStoryProgress: () => {
    const fresh = clearStorySave();
    resetRaceRegistry();
    set((s) => ({
      storySave: fresh,
      showNamePrompt: false,
      prologueEvidenceOpen: false,
      chapter01Outcome: 'none',
      isPaused: false,
      sessionPhase:
        s.sessionPhase === 'race' && (s.gameMode === 'prologue' || s.gameMode === 'chapter01')
          ? 'showcase'
          : s.sessionPhase,
      menuScreen:
        s.menuScreen === 'story_hub' ||
        s.menuScreen === 'case_files' ||
        s.menuScreen === 'evidence_board' ||
        s.menuScreen === 'chapter_briefing'
          ? 'main'
          : s.menuScreen,
      gameMode: 'race',
      raceNonce: s.raceNonce + 1,
    }));
  },
  setTouchUiVisible: (visible) => set({ touchUiVisible: visible }),
  setTiltSteeringState: (enabled) => set({ tiltSteeringEnabled: enabled }),
  setPortraitBlocked: (blocked) => set({ isPortraitBlocked: blocked }),
  toggleCameraMode: () =>
    set((s) => ({ cameraMode: s.cameraMode === 'third' ? 'first' : 'third' })),
  setQualityTier: (tier) => {
    set({ qualityTier: tier });
    track('quality_tier', { tier });
  },
  toggleAudioMuted: () =>
    set((s) => {
      const next = !s.audioMuted;
      try {
        window.localStorage.setItem('apex-dusk-muted', String(next));
      } catch {
        // Ignore
      }
      return { audioMuted: next };
    }),
  setMasterVolume: (vol) => {
    const clamped = Math.max(0, Math.min(1, vol));
    try {
      window.localStorage.setItem('apex-dusk-volume', String(clamped));
    } catch {
      // Ignore
    }
    set({ masterVolume: clamped });
  },
  toggleMusicEnabled: () =>
    set((s) => {
      const next = !s.musicEnabled;
      try {
        window.localStorage.setItem('fc-music-enabled', String(next));
      } catch {
        // Ignore
      }
      return { musicEnabled: next };
    }),
  toggleAnalyticsEnabled: () =>
    set((s) => {
      const next = !s.analyticsEnabled;
      setAnalyticsEnabled(next);
      if (next && s.audioUnlocked) {
        void initAnalytics();
      }
      return { analyticsEnabled: next };
    }),
  toggleShowFps: () => set((s) => ({ showFps: !s.showFps })),
  setSessionPhase: (phase) => set({ sessionPhase: phase }),
  setMenuScreen: (screen) => set({ menuScreen: screen }),
  openGarage: (returnTo) => set({ menuScreen: 'garage', garageReturnScreen: returnTo }),
  updateQuickRaceSettings: (partial) =>
    set((s) => {
      const next: QuickRaceSettings = { ...s.quickRaceSettings, ...partial };
      saveQuickRaceSettings(next);
      return { quickRaceSettings: next };
    }),
  markIntroSeen: () => {
    try {
      window.sessionStorage.setItem('fc-intro-seen', 'true');
    } catch {
      // Ignore
    }
    set({ introSeenInSession: true });
  },
  setAudioUnlocked: (unlocked) => set({ audioUnlocked: unlocked }),
  setLoadState: (progress, stageText, error = null) =>
    set({
      loadProgress: Math.max(0, Math.min(100, progress)),
      loadStageText: stageText,
      loadError: error,
    }),
  setPlayerPaint: (hex) => {
    try {
      window.localStorage.setItem('fc-player-paint', hex);
    } catch {
      // Ignore
    }
    set({ playerPaint: hex });
  },
}));
