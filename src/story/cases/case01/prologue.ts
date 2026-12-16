import type { DialogueLine, PrologueLessonData } from '../../types';

/**
 * Case 01 — Prologue: "Dusk"
 * All Pim radio lines are strictly <= 12 words, dry noir tone, max 5 lines before driving.
 */
export const PROLOGUE_META = {
  id: 'prologue-dusk',
  caseId: 'case01',
  title: 'Prologue: Dusk',
  city: 'Port Marrow',
  rewardClueId: 'brass-key',
} as const;

export const PROLOGUE_LESSONS: PrologueLessonData[] = [
  {
    id: 'gas',
    stepNumber: 1,
    label: 'GAS',
    desktopPrompt: 'Hold W or ↑ to pull away',
    touchPrompt: 'Hold GAS pedal to pull away',
    radioLines: [
      { speaker: 'Pim', text: "Night Shift radio. You copy, {driver}?" },
      { speaker: 'Pim', text: "Wren left Ember by the coast road. Roll her out." },
    ],
  },
  {
    id: 'steer',
    stepNumber: 2,
    label: 'STEER',
    desktopPrompt: 'Use A / D or ← / → to steer',
    touchPrompt: 'Tilt or tap ◀ ▶ to steer',
    radioLines: [
      { speaker: 'Pim', text: "Good. Keep her off the barrier and feel the weight." },
    ],
  },
  {
    id: 'brake_reverse',
    stepNumber: 3,
    label: 'BRAKE & REVERSE',
    desktopPrompt: 'Hold S or ↓ to stop, keep holding to reverse',
    touchPrompt: 'Hold BRAKE to stop, keep holding to reverse',
    radioLines: [
      { speaker: 'Pim', text: "Check the brakes. Dead stop, then back her up." },
    ],
  },
  {
    id: 'drift',
    stepNumber: 4,
    label: 'DRIFT',
    desktopPrompt: 'Hold Space while steering at speed to drift',
    touchPrompt: 'Hold DRIFT while steering at speed',
    radioLines: [
      { speaker: 'Pim', text: "Now kick the tail out, {driver}. Drift builds nitro." },
    ],
  },
  {
    id: 'nitro',
    stepNumber: 5,
    label: 'NITRO',
    desktopPrompt: 'Press Shift to fire nitro',
    touchPrompt: 'Tap NITRO to boost',
    radioLines: [
      { speaker: 'Pim', text: "Line is clear. Burn the nitro and open her up." },
    ],
  },
  {
    id: 'park',
    stepNumber: 6,
    label: 'PULL OVER',
    desktopPrompt: 'Hold S or ↓ to come to a full stop',
    touchPrompt: 'Hold BRAKE to come to a full stop',
    radioLines: [
      { speaker: 'Pim', text: "That's the old address ahead. Bring Ember to a stop." },
    ],
  },
];

export const PROLOGUE_FOUND_KEY_LINES: DialogueLine[] = [
  { speaker: 'Pim', text: "Wait. Something's glinting on the passenger seat." },
  { speaker: 'Pim', text: "A brass key. Wren wasn't running from nothing, {driver}." },
];

export function formatDialogueText(template: string, driverName: string | null): string {
  const safeName = driverName && driverName.trim().length > 0 ? driverName.trim() : 'Driver';
  return template.replace(/\{driver\}/g, safeName);
}
