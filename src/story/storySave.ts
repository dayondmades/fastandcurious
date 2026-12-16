import type { ChapterData, ChapterStatus, StorySaveData } from './types';
import { CASE_01 } from './cases/case01/case01';

export const STORY_SAVE_KEY_V1 = 'fc-story-v1';
export const STORY_SAVE_KEY = 'fc-story-v2';
export const STORY_SAVE_VERSION = 2 as const;
export const DEFAULT_DRIVER_NAME = 'Driver';
export const MAX_DRIVER_NAME_LEN = 16;

export function createDefaultStorySave(): StorySaveData {
  return {
    version: STORY_SAVE_VERSION,
    driverName: null,
    prologueLessonIndex: 0,
    prologueCompleted: false,
    completedChapterIds: [],
    unlockedChapterIds: ['prologue-dusk'],
    unlockedClueIds: [],
    ch01ConsecutiveFails: 0,
    easierStoryRivals: false,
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

function dedupeStrings(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item === 'string' && item.length > 0 && !out.includes(item)) {
      out.push(item);
    }
  }
  return out;
}

/**
 * Migrates any v1, v2, or malformed save object cleanly into version 2.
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

  const completedChapterIds = dedupeStrings(obj.completedChapterIds);
  const unlockedChapterIds = dedupeStrings(obj.unlockedChapterIds);
  const unlockedClueIds = dedupeStrings(obj.unlockedClueIds);

  const prologueCompleted =
    obj.prologueCompleted === true || completedChapterIds.includes('prologue-dusk');

  if (!unlockedChapterIds.includes('prologue-dusk')) {
    unlockedChapterIds.unshift('prologue-dusk');
  }

  if (prologueCompleted) {
    if (!completedChapterIds.includes('prologue-dusk')) {
      completedChapterIds.push('prologue-dusk');
    }
    if (!unlockedChapterIds.includes('ch01-first-light')) {
      unlockedChapterIds.push('ch01-first-light');
    }
    if (!unlockedClueIds.includes('brass-key')) {
      unlockedClueIds.push('brass-key');
    }
  }

  if (completedChapterIds.includes('ch01-first-light')) {
    if (!unlockedChapterIds.includes('ch02-wet-pavement')) {
      unlockedChapterIds.push('ch02-wet-pavement');
    }
    if (!unlockedClueIds.includes('dario-lap-time')) {
      unlockedClueIds.push('dario-lap-time');
    }
  }

  const ch01ConsecutiveFails =
    typeof obj.ch01ConsecutiveFails === 'number' && Number.isFinite(obj.ch01ConsecutiveFails)
      ? Math.max(0, Math.floor(obj.ch01ConsecutiveFails))
      : 0;
  const easierStoryRivals = obj.easierStoryRivals === true;

  return {
    version: STORY_SAVE_VERSION,
    driverName,
    prologueLessonIndex,
    prologueCompleted,
    completedChapterIds,
    unlockedChapterIds,
    unlockedClueIds,
    ch01ConsecutiveFails,
    easierStoryRivals,
  };
}

export function loadStorySave(): StorySaveData {
  if (typeof window === 'undefined') return createDefaultStorySave();
  try {
    const rawV2 = window.localStorage.getItem(STORY_SAVE_KEY);
    if (rawV2) {
      return migrateStorySave(JSON.parse(rawV2));
    }
    // Migrate seamlessly from v1 if present
    const rawV1 = window.localStorage.getItem(STORY_SAVE_KEY_V1);
    if (rawV1) {
      const migrated = migrateStorySave(JSON.parse(rawV1));
      saveStorySave(migrated);
      return migrated;
    }
    return createDefaultStorySave();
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
 * Leaves paint colour (fc-player-paint), audio settings, analytics toggle, and Quick Race prefs untouched.
 */
export function clearStorySave(): StorySaveData {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORY_SAVE_KEY);
      window.localStorage.removeItem(STORY_SAVE_KEY_V1);
    } catch {
      // Ignore storage restrictions
    }
  }
  return createDefaultStorySave();
}

export function hasStorySave(save: StorySaveData): boolean {
  return Boolean(save.driverName || save.prologueCompleted || save.completedChapterIds.length > 0);
}

export function getChapterStatus(save: StorySaveData, chapterId: string): ChapterStatus {
  if (save.completedChapterIds.includes(chapterId)) return 'completed';
  if (save.unlockedChapterIds.includes(chapterId)) return 'available';
  return 'locked';
}

/**
 * Returns the next unlocked chapter to play (preferring the first uncompleted unlocked chapter).
 */
export function getNextMissionChapter(save: StorySaveData): ChapterData {
  const firstAvailable = CASE_01.chapters.find(
    (ch) => getChapterStatus(save, ch.id) === 'available'
  );
  if (firstAvailable) return firstAvailable;
  return CASE_01.chapters[0];
}
