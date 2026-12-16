import type { StorySaveData } from './types';

export const STORY_SAVE_KEY = 'fc-story-v1';
export const STORY_SAVE_VERSION = 1 as const;
export const DEFAULT_DRIVER_NAME = 'Driver';
export const MAX_DRIVER_NAME_LEN = 16;

export function createDefaultStorySave(): StorySaveData {
  return {
    version: STORY_SAVE_VERSION,
    driverName: null,
    prologueLessonIndex: 0,
    prologueCompleted: false,
    unlockedClueIds: [],
  };
}

/**
 * Allows letters, numbers, and spaces only; max 16 characters.
 */
export function sanitizeDriverNameInput(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9 ]/g, '').slice(0, MAX_DRIVER_NAME_LEN);
}

/**
 * Finalizes a submitted name (falls back to "Driver" if empty/whitespace).
 */
export function finalizeDriverName(raw: string): string {
  const cleaned = sanitizeDriverNameInput(raw).trim().replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned.slice(0, MAX_DRIVER_NAME_LEN) : DEFAULT_DRIVER_NAME;
}

/**
 * Migrates any older or malformed save object cleanly into version 1.
 */
export function migrateStorySave(raw: unknown): StorySaveData {
  const fallback = createDefaultStorySave();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;

  const driverName =
    typeof obj.driverName === 'string' && obj.driverName.trim().length > 0
      ? finalizeDriverName(obj.driverName)
      : null;

  const prologueLessonIndex =
    typeof obj.prologueLessonIndex === 'number' && Number.isFinite(obj.prologueLessonIndex)
      ? Math.max(0, Math.min(5, Math.floor(obj.prologueLessonIndex)))
      : 0;

  const prologueCompleted = obj.prologueCompleted === true;
  const unlockedClueIds = Array.isArray(obj.unlockedClueIds)
    ? obj.unlockedClueIds.filter((x): x is string => typeof x === 'string')
    : [];

  return {
    version: STORY_SAVE_VERSION,
    driverName,
    prologueLessonIndex,
    prologueCompleted,
    unlockedClueIds,
  };
}

export function loadStorySave(): StorySaveData {
  if (typeof window === 'undefined') return createDefaultStorySave();
  try {
    const raw = window.localStorage.getItem(STORY_SAVE_KEY);
    if (!raw) return createDefaultStorySave();
    return migrateStorySave(JSON.parse(raw));
  } catch {
    return createDefaultStorySave();
  }
}

export function saveStorySave(data: StorySaveData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORY_SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Clears ONLY story progress and Driver name.
 * Leaves paint colour (fc-player-paint) and audio settings completely untouched.
 */
export function clearStorySave(): StorySaveData {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORY_SAVE_KEY);
    } catch {
      // Ignore
    }
  }
  return createDefaultStorySave();
}
