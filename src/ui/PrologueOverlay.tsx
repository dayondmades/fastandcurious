import { useEffect, useState } from 'react';
import { useGameStore } from '../game/store';
import {
  PROLOGUE_FOUND_KEY_LINES,
  PROLOGUE_LESSONS,
  PROLOGUE_META,
  formatDialogueText,
} from '../story/cases/case01/prologue';
import { CASE01_LOCKED_SLOT_PREVIEW, getCase01Clue } from '../story/cases/case01/clues';
import { NoirDialogueScene } from './NoirDialogueScene';
import { NoirPortrait } from './NoirPortrait';

const RADIO_CHAR_MS = 25;

/**
 * Prologue: "Dusk" — Noir radio strip (no rounded bubbles, no pill badges,
 * single speaker line with typewriter reveal + thin segmented progress)
 * and letterboxed closing dialogue scene -> minimal Evidence reveal.
 */
export function PrologueOverlay() {
  const storySave = useGameStore((s) => s.storySave);
  const touchUiVisible = useGameStore((s) => s.touchUiVisible);
  const isPaused = useGameStore((s) => s.isPaused);
  const isPortraitBlocked = useGameStore((s) => s.isPortraitBlocked);
  const prologueEvidenceOpen = useGameStore((s) => s.prologueEvidenceOpen);
  const finishPrologueAndReturn = useGameStore((s) => s.finishPrologueAndReturn);

  const [closingStage, setClosingStage] = useState<'dialogue' | 'evidence'>('dialogue');

  // Reset closing stage each time prologue evidence opens
  useEffect(() => {
    if (prologueEvidenceOpen) {
      setClosingStage('dialogue');
    }
  }, [prologueEvidenceOpen]);

  const lesson =
    PROLOGUE_LESSONS[storySave.prologueLessonIndex] ?? PROLOGUE_LESSONS[0];

  // Combine lesson lines cleanly into one concise radio transmission
  const fullRadioText = lesson.radioLines
    .map((l) => formatDialogueText(l.text, storySave.driverName))
    .join(' ');

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const [revealed, setRevealed] = useState(prefersReducedMotion ? fullRadioText.length : 0);

  useEffect(() => {
    if (prefersReducedMotion) {
      setRevealed(fullRadioText.length);
      return;
    }
    setRevealed(0);
    if (!fullRadioText.length) return;
    const id = window.setInterval(() => {
      setRevealed((prev) => {
        if (prev >= fullRadioText.length) {
          window.clearInterval(id);
          return fullRadioText.length;
        }
        return prev + 1;
      });
    }, RADIO_CHAR_MS);
    return () => window.clearInterval(id);
  }, [lesson.id, fullRadioText, prefersReducedMotion]);

  if (isPortraitBlocked || isPaused) return null;

  // Closing sequence when parked at the old address: Dialogue scene -> minimal Evidence card
  if (prologueEvidenceOpen) {
    if (closingStage === 'dialogue') {
      return (
        <NoirDialogueScene
          stamp="CASE 01 · PORT MARROW"
          clockTime="23:54"
          lines={PROLOGUE_FOUND_KEY_LINES}
          driverName={storySave.driverName}
          onComplete={() => setClosingStage('evidence')}
        />
      );
    }

    const clue = getCase01Clue(PROLOGUE_META.rewardClueId);
    return (
      <div className="noir-scene-backdrop" role="dialog" aria-label="Evidence Logged">
        <div className="noir-letterbox-bar top">
          <span className="noir-stamp">CASE 01 · PORT MARROW</span>
          <span className="noir-clock">23:55</span>
        </div>

        <div className="noir-evidence-reveal-stage">
          <div className="noir-titlecard-kicker">EVIDENCE LOGGED</div>
          <div className="noir-brass-rule center" aria-hidden="true" />

          <div className="noir-reveal-grid">
            <div className="pinboard-item pinned">
              <span className="pinboard-pin" aria-hidden="true" />
              <div className="pinboard-tag">EXHIBIT 01</div>
              <div className="pinboard-title">{clue?.title ?? 'Brass key'}</div>
              <p className="pinboard-summary">{clue?.summary}</p>
              <div className="pinboard-origin">{clue?.foundAt}</div>
            </div>

            <div className="pinboard-item covered" aria-label="Sealed evidence slot">
              <span className="pinboard-pin" aria-hidden="true" />
              <div className="pinboard-cover">
                <span className="pinboard-tag muted">EXHIBIT 02</span>
                <span className="pinboard-sealed-word">Sealed</span>
                <span className="pinboard-sealed-hint">
                  {CASE01_LOCKED_SLOT_PREVIEW.hint}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="noir-primary-btn"
            onClick={finishPrologueAndReturn}
          >
            CONTINUE
          </button>
        </div>

        <div className="noir-letterbox-bar bottom">
          <span className="noir-stamp">PROLOGUE · DUSK COMPLETE</span>
          <span className="noir-stamp">STORY HUB UNLOCKED</span>
        </div>
      </div>
    );
  }

  const promptText = touchUiVisible ? lesson.touchPrompt : lesson.desktopPrompt;

  return (
    <div className="prologue-noir-strip" aria-live="polite">
      <div className="prologue-noir-portrait">
        <NoirPortrait speaker="Pim" compact />
      </div>
      <div className="prologue-noir-body">
        <div className="prologue-noir-meta">
          <span className="noir-speaker-name small">Pim</span>
          <span className="prologue-noir-role">Night Shift Radio</span>
          <div className="noir-segments compact" aria-label={`Step ${lesson.stepNumber} of ${PROLOGUE_LESSONS.length}`}>
            {PROLOGUE_LESSONS.map((l, idx) => (
              <span
                key={l.id}
                className={`noir-segment ${idx < storySave.prologueLessonIndex ? 'done' : idx === storySave.prologueLessonIndex ? 'active' : ''}`}
              />
            ))}
          </div>
        </div>
        <div className="noir-brass-rule small" aria-hidden="true" />
        <p className="prologue-noir-line">{fullRadioText.slice(0, revealed)}</p>
        <div className="prologue-noir-action">{promptText}</div>
      </div>
    </div>
  );
}
