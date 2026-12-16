import type { CaseData } from '../../types';

export const CASE_01: CaseData = {
  id: 'case01',
  title: 'Harbour Lights',
  city: 'Port Marrow',
  summary: "Wren Voss vanished before Last Light. Her car was left on the coast road.",
  chapters: [
    {
      id: 'prologue-dusk',
      caseId: 'case01',
      number: 0,
      title: 'Prologue: Dusk',
      missionType: 'tutorial',
      clueId: 'brass-key',
    },
  ],
};
