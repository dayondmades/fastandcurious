import { useGameStore } from '../game/store';
import {
  PROLOGUE_FOUND_KEY_LINES,
  PROLOGUE_LESSONS,
  PROLOGUE_META,
  formatDialogueText,
} from '../story/cases/case01/prologue';
import {
  CASE01_LOCKED_SLOT_PREVIEW,
  getCase01Clue,
} from '../story/cases/case01/clues';
import { IconKey, IconLock, IconRadio } from './HudIcons';

/**
 * Prologue: "Dusk" — Noir radio dialogue strip + action prompt + closing Evidence card.
 * Keeps top-right Pause button and bottom mobile pedals/steering completely unobstructed.
 */
export function PrologueOverlay() {
  const storySave = useGameStore((s) => s.storySave);
  const touchUiVisible = useGameStore((s) => s.touchUiVisible);
  const isPaused = useGameStore((s) => s.isPaused);
  const isPortraitBlocked = useGameStore((s) => s.isPortraitBlocked);
  const prologueEvidenceOpen = useGameStore((s) => s.prologueEvidenceOpen);
  const finishPrologueAndReturn = useGameStore((s) => s.finishPrologueAndReturn);

  if (isPortraitBlocked || isPaused) return null;

  // Closing Evidence card when parked at the old address and the Brass key is found
  if (prologueEvidenceOpen) {
    const clue = getCase01Clue(PROLOGUE_META.rewardClueId);
    return (
      <div className="results-backdrop" role="dialog" aria-label="Evidence Found">
        <div className="results-card evidence-card">
          <div className="evidence-kicker">
            <span>EVIDENCE</span>
            <span>CASE 01 · {PROLOGUE_META.city.toUpperCase()}</span>
          </div>

          <div className="evidence-radio-quote">
            {PROLOGUE_FOUND_KEY_LINES.map((line, i) => (
              <p key={i}>
                <strong>{line.speaker}:</strong>{' '}
                {formatDialogueText(line.text, storySave.driverName)}
              </p>
            ))}
          </div>

          <div className="evidence-slots">
            {/* Slot 1: Unlocked Brass key */}
            <div className="evidence-slot unlocked">
              <div className="evidence-slot-icon key">
                <IconKey size={20} />
              </div>
              <div className="evidence-slot-body">
                <div className="evidence-slot-head">
                  <span className="evidence-slot-title">{clue?.title ?? 'Brass key'}</span>
                  <span className="evidence-badge unlocked">LOGGED</span>
                </div>
                <p className="evidence-slot-desc">{clue?.summary}</p>
              </div>
            </div>

            {/* Slot 2: Visibly locked empty slot */}
            <div className="evidence-slot locked" aria-label="Locked evidence slot">
              <div className="evidence-slot-icon">
                <IconLock size={18} />
              </div>
              <div className="evidence-slot-body">
                <div className="evidence-slot-head">
                  <span className="evidence-slot-title">
                    {CASE01_LOCKED_SLOT_PREVIEW.title}
                  </span>
                  <span className="evidence-badge locked">SEALED</span>
                </div>
                <p className="evidence-slot-desc">{CASE01_LOCKED_SLOT_PREVIEW.hint}</p>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="start-game-btn"
            onClick={finishPrologueAndReturn}
          >
            CONTINUE
          </button>
        </div>
      </div>
    );
  }

  const lesson =
    PROLOGUE_LESSONS[storySave.prologueLessonIndex] ?? PROLOGUE_LESSONS[0];
  const promptText = touchUiVisible ? lesson.touchPrompt : lesson.desktopPrompt;

  return (
    <div className="prologue-hud" aria-live="polite">
      <div className="prologue-radio-card">
        <div className="prologue-radio-head">
          <span className="prologue-radio-channel">
            <IconRadio size={13} />
            <span>NIGHT SHIFT · PIM</span>
          </span>
          <span className="prologue-step-pill">
            {lesson.stepNumber}/{PROLOGUE_LESSONS.length} · {lesson.label}
          </span>
        </div>

        <div className="prologue-radio-lines">
          {lesson.radioLines.map((line, idx) => (
            <p key={idx} className="prologue-radio-line">
              {formatDialogueText(line.text, storySave.driverName)}
            </p>
          ))}
        </div>

        <div className="prologue-action-prompt">{promptText}</div>
      </div>
    </div>
  );
}
