import { create } from 'zustand';
import {
  TOTAL_LAPS,
  TOTAL_RACERS,
  PLAYER_GRID_INDEX,
  resetRaceRegistry,
  type StandingEntry,
} from './raceRegistry';
import { PLAYER_PAINT_SWATCHES } from './brand';
import {
  clearStorySave,
  finalizeDriverName,
  loadStorySave,
  saveStorySave,
} from '../story/storySave';
import { PROLOGUE_LESSONS, PROLOGUE_META } from '../story/cases/case01/prologue';
import type { StorySaveData } from '../story/types';
import {
  initAnalytics,
  isAnalyticsEnabled,
  setAnalyticsEnabled,
  track,
} from '../analytics/analytics';

export type SessionPhase = 'boot' | 'loading' | 'intro' | 'showcase' | 'race';
export type GameMode = 'prologue' | 'race';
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
        | 'markIntroSeen'
        | 'setAudioUnlocked'
        | 'setLoadState'
        | 'setPlayerPaint'
        | 'startGame'
        | 'startPrologue'
        | 'openNamePrompt'
        | 'closeNamePrompt'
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
  markIntroSeen: () => void;
  setAudioUnlocked: (unlocked: boolean) => void;
  setLoadState: (progress: number, stageText: string, error?: string | null) => void;
  setPlayerPaint: (hex: string) => void;
  startGame: () => void;
  startPrologue: () => void;
  openNamePrompt: () => void;
  closeNamePrompt: () => void;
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
    resetRaceRegistry();
    set((s) => ({
      isPaused: false,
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
      sessionPhase: 'showcase',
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
  startGame: () => {
    resetRaceRegistry();
    set((s) => ({
      isPaused: false,
      prologueEvidenceOpen: false,
      gameMode: 'race',
      sessionPhase: 'race',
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
  startPrologue: () => {
    resetRaceRegistry();
    set((s) => ({
      isPaused: false,
      showNamePrompt: false,
      prologueEvidenceOpen: false,
      gameMode: 'prologue',
      sessionPhase: 'race',
      racePhase: 'racing',
      countdownSec: 0,
      raceTimeSec: 0,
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
  openNamePrompt: () => set({ showNamePrompt: true }),
  closeNamePrompt: () => set({ showNamePrompt: false }),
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
      const nextSave: StorySaveData = {
        ...s.storySave,
        prologueCompleted: true,
        prologueLessonIndex: PROLOGUE_LESSONS.length - 1,
        unlockedClueIds: clues,
      };
      saveStorySave(nextSave);
      track('prologue_complete');
      return { storySave: nextSave, prologueEvidenceOpen: true };
    }),
  finishPrologueAndReturn: () => {
    resetRaceRegistry();
    set((s) => ({
      prologueEvidenceOpen: false,
      isPaused: false,
      sessionPhase: 'showcase',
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
      isPaused: false,
      sessionPhase: s.sessionPhase === 'race' && s.gameMode === 'prologue' ? 'showcase' : s.sessionPhase,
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
