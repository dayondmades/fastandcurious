import type { ClueData } from '../../types';

export const CASE01_CLUES: ClueData[] = [
  {
    id: 'brass-key',
    caseId: 'case01',
    title: 'Brass key',
    summary: "Left on Wren's seat. The House leaves these on race-night windshields.",
    foundAt: 'Old coastal address · Dusk',
  },
];

export const CASE01_LOCKED_SLOT_PREVIEW = {
  id: 'case01-locked-next',
  title: 'Locked',
  hint: 'Case 01 · Unopened lead',
} as const;

export function getCase01Clue(id: string): ClueData | undefined {
  return CASE01_CLUES.find((c) => c.id === id);
}
