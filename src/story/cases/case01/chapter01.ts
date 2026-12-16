import type { ChapterRaceConfigData } from '../../types';
import { STORY_RIVAL_TUNING } from '../../storyRivalTuning';

/**
 * Re-exported from shared STORY_RIVAL_TUNING for convenient Chapter 1 tuning in one place.
 * Quick Race rivals and their difficulty setting never use this config.
 */
export const DARIO_KADE_TUNING = STORY_RIVAL_TUNING.dario;
export { STORY_RIVAL_TUNING };

/**
 * Case 01 — Chapter 1: "First Light"
 * Every dialogue line is <= 12 words, dry noir tone, uses {driver} once in briefing.
 */
export const CHAPTER_01_FIRST_LIGHT: ChapterRaceConfigData = {
  chapterId: 'ch01-first-light',
  caseId: 'case01',
  kicker: 'CASE 01 · CHAPTER 1 · PORT MARROW',
  title: 'FIRST LIGHT',
  objectiveHud: 'Finish top 3',
  objectiveDetail: '2 Laps · 6 Cars · Finish top 3 to earn a seat on the Circuit.',
  laps: 2,
  rivals: 5,
  targetTopPosition: 3,
  featuredRivalName: DARIO_KADE_TUNING.name,
  rewardClueId: 'dario-lap-time',
  unlocksChapterId: 'ch02-wet-pavement',
  unlocksChapterNotice: 'Chapter 2: Wet Pavement unlocked (Coming soon)',
  briefingLines: [
    { speaker: 'Pim', text: 'Circuit grid is open tonight, {driver}. Earn a name.' },
    { speaker: 'Pim', text: 'Two laps on the coast road. Finish top three.' },
    { speaker: 'Pim', text: 'Watch the brass-gold coupe up front. Dario Kade.' },
    { speaker: 'Pim', text: 'He ran with Wren before she vanished. Stay sharp.' },
    { speaker: 'Dario', text: "Wren's car. Let's see if you know what she built." },
  ],
  successLines: [
    { speaker: 'Pim', text: 'Top three. Dario left his timing slip on the board.' },
    { speaker: 'Pim', text: "That lap time matches a page in Wren's notebook." },
  ],
  failureLines: [
    { speaker: 'Pim', text: "Outside the top three. The Circuit won't remember fourth." },
    { speaker: 'Pim', text: "Line up again when you're ready, {driver}." },
  ],
};
