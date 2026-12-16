export type PrologueLessonId =
  | 'gas'
  | 'steer'
  | 'brake_reverse'
  | 'drift'
  | 'nitro'
  | 'park';

export interface DialogueLine {
  speaker: 'Pim' | 'Wren';
  /** Use `{driver}` token for the player's chosen Driver name. Max 12 words per line. */
  text: string;
}

export interface PrologueLessonData {
  id: PrologueLessonId;
  stepNumber: number;
  label: string;
  desktopPrompt: string;
  touchPrompt: string;
  radioLines: DialogueLine[];
}

export interface ClueData {
  id: string;
  caseId: string;
  title: string;
  summary: string;
  foundAt: string;
  lockedSlotHint?: string;
}

export interface ChapterData {
  id: string;
  caseId: string;
  number: number;
  title: string;
  missionType: 'tutorial' | 'circuit' | 'tail' | 'delivery' | 'stakeout' | 'chase';
  clueId: string;
}

export interface CaseData {
  id: string;
  title: string;
  city: string;
  summary: string;
  chapters: ChapterData[];
}

export interface StorySaveData {
  version: 1;
  driverName: string | null;
  prologueLessonIndex: number;
  prologueCompleted: boolean;
  unlockedClueIds: string[];
}
