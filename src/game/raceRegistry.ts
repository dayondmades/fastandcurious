import * as THREE from 'three';
import { SPLINE_TRACK } from '../track/trackData';
import {
  STORY_RIVAL_TUNING,
  getStoryChapterPaceMultiplier,
  type StoryChapterDifficultyKey,
} from '../story/storyRivalTuning';

export type AiPersonality = 'aggressive' | 'smooth' | 'late-braker';

export interface RivalConfig {
  id: string;
  name: string;
  paintColor: string;
  personality: AiPersonality;
  gridIndex: number; // 0 = P1 .. 4 = P5
  /** Base speed multiplier relative to player */
  basePace: number;
  /** Preferred lane bias (-1..+1 meters) so rivals fan out naturally */
  laneBias: number;
  /** True only for Dario Kade in Chapter 1 ("First Light") */
  isDarioBoss?: boolean;
  /** True for all Story mode rivals (uses STORY_RIVAL_TUNING, zero rubber-banding) */
  isStoryRival?: boolean;
}

export const TOTAL_LAPS = 3;
export const TOTAL_RACERS = 6;
export const PLAYER_GRID_INDEX = 5; // P6 — sees all 5 rivals ahead on the starting grid

export const DARIO_RIVAL_CONFIG: RivalConfig = {
  id: STORY_RIVAL_TUNING.dario.id,
  name: STORY_RIVAL_TUNING.dario.name,
  paintColor: STORY_RIVAL_TUNING.dario.paintColor,
  personality: STORY_RIVAL_TUNING.dario.personality,
  gridIndex: 0,
  basePace: STORY_RIVAL_TUNING.dario.basePace * STORY_RIVAL_TUNING.globalPaceMultiplier,
  laneBias: STORY_RIVAL_TUNING.dario.laneBias,
  isDarioBoss: true,
  isStoryRival: true,
};

export const RIVAL_CONFIGS: RivalConfig[] = [
  {
    id: 'rival-1',
    name: 'VIPER',
    paintColor: '#18b6f6',
    personality: 'aggressive',
    gridIndex: 0,
    basePace: 0.94,
    laneBias: -1.1,
  },
  {
    id: 'rival-2',
    name: 'MANTIS',
    paintColor: '#65e629',
    personality: 'smooth',
    gridIndex: 1,
    basePace: 0.92,
    laneBias: 1.0,
  },
  {
    id: 'rival-3',
    name: 'SOLARIS',
    paintColor: '#ffbe0b',
    personality: 'late-braker',
    gridIndex: 2,
    basePace: 0.93,
    laneBias: -0.6,
  },
  {
    id: 'rival-4',
    name: 'NOVA',
    paintColor: '#a855f7',
    personality: 'aggressive',
    gridIndex: 3,
    basePace: 0.90,
    laneBias: 0.7,
  },
  {
    id: 'rival-5',
    name: 'GHOST',
    paintColor: '#e2e8f0',
    personality: 'late-braker',
    gridIndex: 4,
    basePace: 0.89,
    laneBias: -0.2,
  },
];

export interface GridSpawn {
  position: THREE.Vector3;
  yaw: number;
  tangent: THREE.Vector3;
  frameIndex: number;
}

/**
 * Computes staggered 2x3 starting grid positions behind Start/Finish (Checkpoint 0).
 * All 6 slots sit cleanly on the flat Start Straight.
 */
export function getGridSpawn(gridIndex: number): GridSpawn {
  const startU = SPLINE_TRACK.checkpoints[0].u;
  const totalLen = SPLINE_TRACK.totalLength;
  const row = Math.floor(gridIndex / 2);
  const isRight = gridIndex % 2 === 1;

  // Staggered F1-style spacing: 10m behind line for P1, +4m stagger for right column, +11m per row
  const distBehindM = 10 + row * 11 + (isRight ? 4.5 : 0);
  const u = (((startU - distBehindM / totalLen) % 1) + 1) % 1;
  const lateralOffset = isRight ? 3.1 : -3.1;

  const frame = SPLINE_TRACK.getFrameAt(u);
  const position = frame.position
    .clone()
    .addScaledVector(frame.right, lateralOffset)
    .addScaledVector(frame.up, 0.9);
  const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);

  return {
    position,
    yaw,
    tangent: frame.tangent.clone(),
    frameIndex: frame.index,
  };
}

export interface RacerLiveState {
  id: string;
  name: string;
  isPlayer: boolean;
  paintColor: string;
  personality: AiPersonality | 'player';
  gridIndex: number;
  position: THREE.Vector3;
  forward: THREE.Vector3;
  velocity: THREE.Vector3;
  speedMs: number;
  frameIndex: number;
  lap: number;
  nextCheckpoint: number;
  totalProgress: number;
  finished: boolean;
  finishTimeSec: number | null;
  finishPosition: number | null;
  lastLapSec: number | null;
  bestLapSec: number | null;
}

export interface CarLapTimeEntry {
  id: string;
  name: string;
  isPlayer: boolean;
  lap: number;
  lastLapSec: number | null;
  bestLapSec: number | null;
  finishTimeSec: number | null;
}

export interface StandingEntry {
  id: string;
  name: string;
  isPlayer: boolean;
  paintColor: string;
  personality: AiPersonality | 'player';
  position: number; // 1..6
  finished: boolean;
  finishTimeSec: number | null;
  bestLapSec: number | null;
  lap: number;
  gapMeters: number;
}

function createInitialRacerState(
  id: string,
  name: string,
  isPlayer: boolean,
  paintColor: string,
  personality: AiPersonality | 'player',
  gridIndex: number
): RacerLiveState {
  const spawn = getGridSpawn(gridIndex);
  return {
    id,
    name,
    isPlayer,
    paintColor,
    personality,
    gridIndex,
    position: spawn.position.clone(),
    forward: spawn.tangent.clone(),
    velocity: new THREE.Vector3(),
    speedMs: 0,
    frameIndex: spawn.frameIndex,
    lap: 1,
    nextCheckpoint: 1,
    totalProgress: -0.02 - gridIndex * 0.002,
    finished: false,
    finishTimeSec: null,
    finishPosition: null,
    lastLapSec: null,
    bestLapSec: null,
  };
}

export const raceRegistry: RacerLiveState[] = [
  ...RIVAL_CONFIGS.map((cfg) =>
    createInitialRacerState(
      cfg.id,
      cfg.name,
      false,
      cfg.paintColor,
      cfg.personality,
      cfg.gridIndex
    )
  ),
  createInitialRacerState('player', 'YOU', true, '#e8502e', 'player', PLAYER_GRID_INDEX),
];

let activeTotalLaps = TOTAL_LAPS;
let activeRivalConfigs: RivalConfig[] = [...RIVAL_CONFIGS];
let activePlayerGridIndex = PLAYER_GRID_INDEX;

export function getActiveTotalLaps(): number {
  return activeTotalLaps;
}

export function getActiveRivalConfigs(): RivalConfig[] {
  return activeRivalConfigs;
}

export function getActivePlayerGridIndex(): number {
  return activePlayerGridIndex;
}

/**
 * Reconfigures the starting grid and live raceRegistry for Quick Race or Story Chapters.
 */
export function configureRaceGrid(opts: {
  laps: number;
  rivalCount: number;
  includeDario?: boolean;
  storyMode?: boolean;
  chapterKey?: StoryChapterDifficultyKey;
  easierRivals?: boolean;
}) {
  const clampedRivals = Math.max(0, Math.min(RIVAL_CONFIGS.length, opts.rivalCount));
  activeTotalLaps = Math.max(1, Math.floor(opts.laps));

  let nextRivals: RivalConfig[];
  if (opts.storyMode || opts.includeDario) {
    // Story mode uses STORY_RIVAL_TUNING * CHAPTER_DIFFICULTY[chapterKey] (minus 0.03 if Easier Rivals ON)
    const chapterKey: StoryChapterDifficultyKey = opts.chapterKey ?? 'ch01';
    const mult = getStoryChapterPaceMultiplier(chapterKey, opts.easierRivals === true);
    nextRivals = [];
    if (opts.includeDario && clampedRivals > 0) {
      nextRivals.push({
        ...DARIO_RIVAL_CONFIG,
        basePace: STORY_RIVAL_TUNING.dario.basePace * mult,
        gridIndex: 0,
      });
    }
    const packNeeded = clampedRivals - nextRivals.length;
    for (let i = 0; i < packNeeded; i++) {
      const entry = STORY_RIVAL_TUNING.pack[i];
      if (!entry) break;
      nextRivals.push({
        id: entry.id,
        name: entry.name,
        paintColor: entry.paintColor,
        personality: entry.personality,
        gridIndex: nextRivals.length,
        basePace: entry.basePace * mult,
        laneBias: entry.laneBias,
        isStoryRival: true,
      });
    }
  } else {
    // Quick Race rivals stay completely unchanged
    nextRivals = RIVAL_CONFIGS.slice(0, clampedRivals).map((cfg, idx) => ({
      ...cfg,
      gridIndex: idx,
    }));
  }

  activeRivalConfigs = nextRivals;
  activePlayerGridIndex = nextRivals.length;

  raceRegistry.length = 0;
  for (const cfg of nextRivals) {
    raceRegistry.push(
      createInitialRacerState(
        cfg.id,
        cfg.name,
        false,
        cfg.paintColor,
        cfg.personality,
        cfg.gridIndex
      )
    );
  }
  raceRegistry.push(
    createInitialRacerState('player', 'YOU', true, '#e8502e', 'player', activePlayerGridIndex)
  );
}

export function getRacerById(id: string): RacerLiveState {
  return raceRegistry.find((r) => r.id === id) ?? raceRegistry[raceRegistry.length - 1];
}

export function resetRaceRegistry() {
  for (const r of raceRegistry) {
    const spawn = getGridSpawn(r.gridIndex);
    r.position.copy(spawn.position);
    r.forward.copy(spawn.tangent);
    r.velocity.set(0, 0, 0);
    r.speedMs = 0;
    r.frameIndex = spawn.frameIndex;
    r.lap = 1;
    r.nextCheckpoint = 1;
    r.totalProgress = -0.02 - r.gridIndex * 0.002;
    r.finished = false;
    r.finishTimeSec = null;
    r.finishPosition = null;
    r.lastLapSec = null;
    r.bestLapSec = null;
  }
}

/**
 * Locks a car's finish immediately at the line with its exact interpolated crossing time.
 * Finish position = 1 + number of cars that finished strictly before it.
 * Once finished, a car's finishPosition can never be taken by a car crossing later.
 */
export function recordCarFinish(racerId: string, finishTimeSec: number): number {
  const racer = getRacerById(racerId);
  if (racer.finished && racer.finishPosition !== null) {
    return racer.finishPosition;
  }

  racer.finished = true;
  racer.finishTimeSec = finishTimeSec;
  racer.totalProgress = activeTotalLaps + 1;

  // Order all finished cars strictly by interpolated finishTimeSec (handles same-frame ties cleanly)
  const finishedCars = raceRegistry
    .filter((c) => c.finished)
    .sort((a, b) => (a.finishTimeSec ?? 9999) - (b.finishTimeSec ?? 9999));

  finishedCars.forEach((c, idx) => {
    c.finishPosition = idx + 1;
  });

  return racer.finishPosition ?? finishedCars.length;
}

export function getLapTimes(): CarLapTimeEntry[] {
  return raceRegistry.map((r) => ({
    id: r.id,
    name: r.name,
    isPlayer: r.isPlayer,
    lap: r.lap,
    lastLapSec: r.lastLapSec,
    bestLapSec: r.bestLapSec,
    finishTimeSec: r.finishTimeSec,
  }));
}

/**
 * Computes normalized lap progress in [-0.05, 1.0) relative to Checkpoint 0's u,
 * using ordered checkpoint state so sitting behind the start line on Lap 1 is slightly negative
 * and crossing the final sector approaches 1.0 smoothly.
 */
export function computeTotalProgress(
  frameIndex: number,
  lap: number,
  nextCheckpoint: number
): number {
  const N = SPLINE_TRACK.frames.length;
  const startU = SPLINE_TRACK.checkpoints[0].u;
  const u = frameIndex / N;
  let relU = (((u - startU) % 1) + 1) % 1;
  // On the grid just behind start line before crossing CP1, relU wraps near 0.98 -> treat as negative
  if (nextCheckpoint === 1 && relU > 0.85) {
    relU -= 1;
  }
  return (lap - 1) + relU;
}

/**
 * Advances nearest spline frame index locally around `hintIdx` (O(1) per car per step).
 */
export function findNearestFrameIndex(pos: THREE.Vector3, hintIdx: number): number {
  const frames = SPLINE_TRACK.frames;
  const N = frames.length;
  let bestD = Infinity;
  let bestIdx = hintIdx;
  for (let k = -10; k <= 18; k++) {
    const idx = (hintIdx + k + N) % N;
    const d = pos.distanceToSquared(frames[idx].position);
    if (d < bestD) {
      bestD = d;
      bestIdx = idx;
    }
  }
  // Fallback full scan if car jumped far away (e.g. reset)
  if (bestD > 1600) {
    for (let i = 0; i < N; i += 2) {
      const d = pos.distanceToSquared(frames[i].position);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
  }
  return bestIdx;
}

export function computeStandings(): StandingEntry[] {
  const sorted = [...raceRegistry].sort((a, b) => {
    if (a.finished && b.finished) {
      const posA = a.finishPosition ?? 999;
      const posB = b.finishPosition ?? 999;
      if (posA !== posB) return posA - posB;
      return (a.finishTimeSec ?? 9999) - (b.finishTimeSec ?? 9999);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  const leaderProg = sorted[0]?.totalProgress ?? 0;
  return sorted.map((r, idx) => ({
    id: r.id,
    name: r.name,
    isPlayer: r.isPlayer,
    paintColor: r.paintColor,
    personality: r.personality,
    position: r.finished && r.finishPosition !== null ? r.finishPosition : idx + 1,
    finished: r.finished,
    finishTimeSec: r.finishTimeSec,
    bestLapSec: r.bestLapSec,
    lap: Math.min(r.lap, activeTotalLaps),
    gapMeters: Math.max(0, (leaderProg - r.totalProgress) * SPLINE_TRACK.totalLength),
  }));
}
