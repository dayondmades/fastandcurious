export type QuickRaceDifficulty = 'rookie' | 'pro' | 'elite';
export type QuickRaceLaps = 1 | 3 | 5;
export type QuickRaceRivals = 3 | 5;

export interface QuickRaceSettings {
  trackId: 'sunset-circuit';
  laps: QuickRaceLaps;
  rivals: QuickRaceRivals;
  difficulty: QuickRaceDifficulty;
}

export const QUICK_RACE_STORAGE_KEY = 'fc-quick-race-v1';

export const QUICK_RACE_DIFFICULTY_MULTIPLIER: Record<QuickRaceDifficulty, number> = {
  rookie: 0.9,
  pro: 1.0,
  elite: 1.08,
};

export const DEFAULT_QUICK_RACE_SETTINGS: QuickRaceSettings = {
  trackId: 'sunset-circuit',
  laps: 3,
  rivals: 5,
  difficulty: 'pro',
};

export function loadQuickRaceSettings(): QuickRaceSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_QUICK_RACE_SETTINGS };
  try {
    const raw = window.localStorage.getItem(QUICK_RACE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_QUICK_RACE_SETTINGS };
    const obj = JSON.parse(raw) as Partial<QuickRaceSettings>;
    const laps: QuickRaceLaps = obj.laps === 1 || obj.laps === 3 || obj.laps === 5 ? obj.laps : 3;
    const rivals: QuickRaceRivals = obj.rivals === 3 || obj.rivals === 5 ? obj.rivals : 5;
    const difficulty: QuickRaceDifficulty =
      obj.difficulty === 'rookie' || obj.difficulty === 'pro' || obj.difficulty === 'elite'
        ? obj.difficulty
        : 'pro';
    return {
      trackId: 'sunset-circuit',
      laps,
      rivals,
      difficulty,
    };
  } catch {
    return { ...DEFAULT_QUICK_RACE_SETTINGS };
  }
}

export function saveQuickRaceSettings(settings: QuickRaceSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QUICK_RACE_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage restrictions
  }
}
