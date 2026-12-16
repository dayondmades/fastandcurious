import type { ClueData } from '../../types';

export const CASE01_CLUES: ClueData[] = [
  {
    id: 'brass-key',
    caseId: 'case01',
    chapterId: 'prologue-dusk',
    title: 'Brass key',
    summary: "Left on Wren's seat. The House leaves these on race-night windshields.",
    foundAt: 'Old coastal address · Dusk',
    lockedHint: 'Prologue · Unopened lead',
  },
  {
    id: 'dario-lap-time',
    caseId: 'case01',
    chapterId: 'ch01-first-light',
    title: "Dario's lap time",
    summary: "Matches a handwritten split in Wren's notebook to the tenth.",
    foundAt: 'Port Marrow Circuit · First Light',
    lockedHint: 'Chapter 1 · Unopened lead',
  },
  {
    id: 'house-delivery-slip',
    caseId: 'case01',
    chapterId: 'ch02-wet-pavement',
    title: 'Marked delivery slip',
    summary: 'Stamped with the House key along the harbour dock route.',
    foundAt: 'Port Marrow Docks · Wet Pavement',
    lockedHint: 'Chapter 2 · Sealed lead',
  },
  {
    id: 'torn-ledger-page',
    caseId: 'case01',
    chapterId: 'ch03-dead-freight',
    title: 'Torn Ledger page',
    summary: 'Pulled from a sealed crate at the tidal pier.',
    foundAt: 'North Pier · Dead Freight',
    lockedHint: 'Chapter 3 · Sealed lead',
  },
  {
    id: 'concierge-name',
    caseId: 'case01',
    chapterId: 'ch04-the-concierge',
    title: 'Slipped name',
    summary: 'A name the Concierge did not mean to say aloud.',
    foundAt: 'Harbour Overlook · The Concierge',
    lockedHint: 'Chapter 4 · Sealed lead',
  },
  {
    id: 'saboteur-confession',
    caseId: 'case01',
    chapterId: 'ch05-grey-hour',
    title: 'Recorded confession',
    summary: 'Points past the Concierge to a bigger owner.',
    foundAt: 'Industrial Strip · Grey Hour',
    lockedHint: 'Chapter 5 · Sealed lead',
  },
  {
    id: 'ledger-page-1',
    caseId: 'case01',
    chapterId: 'ch06-last-light',
    title: 'Ledger: Page 1',
    summary: 'The first page of Wren’s record and the next city on the map.',
    foundAt: 'Coastal Circuit · Last Light',
    lockedHint: 'Reckoning · Sealed lead',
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
