export type PrologueLessonId =
  | 'gas'
  | 'steer'
  | 'brake_reverse'
  | 'drift'
  | 'nitro'
  | 'park';

export interface DialogueLine {
  speaker: 'Pim' | 'Wren' | 'Dario';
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
  chapterId: string;
  title: string;
  summary: string;
  foundAt: string;
  lockedHint: string;
}

export type ChapterStatus = 'completed' | 'available' | 'locked';

export interface ChapterData {
  id: string;
  caseId: string;
  number: number;
  label: string;
  title: string;
  missionType: 'tutorial' | 'circuit' | 'tail' | 'delivery' | 'stakeout' | 'chase';
  missionTypeLabel: string;
  summary: string;
  clueId: string;
  playable: boolean;
}

export interface ChapterRaceConfigData {
  chapterId: string;
  caseId: string;
  kicker: string;
  title: string;
  objectiveHud: string;
  objectiveDetail: string;
  laps: number;
  rivals: number;
  targetTopPosition: number;
  featuredRivalName: string;
  rewardClueId: string;
  unlocksChapterId: string;
  unlocksChapterNotice: string;
  briefingLines: DialogueLine[];
  successLines: DialogueLine[];
  failureLines: DialogueLine[];
}

export interface CaseData {
  id: string;
  title: string;
  city: string;
  summary: string;
  chapters: ChapterData[];
}

export interface StorySaveData {
  version: 2;
  driverName: string | null;
  prologueLessonIndex: number;
  prologueCompleted: boolean;
  completedChapterIds: string[];
  unlockedChapterIds: string[];
  unlockedClueIds: string[];
  ch01ConsecutiveFails: number;
  easierStoryRivals: boolean;
}
