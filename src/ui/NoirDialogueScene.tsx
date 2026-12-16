import { useCallback, useEffect, useState } from 'react';
import type { DialogueLine } from '../story/types';
import { formatDialogueText } from '../story/cases/case01/prologue';
import { NoirPortrait, SPEAKER_META, type NoirSpeakerId } from './NoirPortrait';

interface NoirDialogueSceneProps {
  stamp?: string;
  clockTime: string;
  lines: DialogueLine[];
  driverName: string | null;
  onComplete: () => void;
}

const CHAR_INTERVAL_MS = 25;

/**
 * Full-screen letterboxed noir dialogue sequence:
 *   - 8% top & bottom letterbox bars
 *   - Top-left stamp ("CASE 01 · PORT MARROW") and top-right clock time
 *   - 3:4 bottom-aligned portrait on left with brass rim-light edge
 *   - ONE line at a time on right: speaker name (sodium orange ONLY here),
 *     role in grey, short brass rule, Playfair Display Italic line with ~25ms typewriter reveal.
 *   - Enter / Space / tap completes typing or advances; Skip is always available.
 *   - Progress shown as thin segments (never dots).
 */
export function NoirDialogueScene({
  stamp = 'CASE 01 · PORT MARROW',
  clockTime,
  lines,
  driverName,
  onComplete,
}: NoirDialogueSceneProps) {
  const [lineIdx, setLineIdx] = useState(0);
  const currentLine = lines[lineIdx];
  const fullText = currentLine ? formatDialogueText(currentLine.text, driverName) : '';

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const [revealedCount, setRevealedCount] = useState(prefersReducedMotion ? fullText.length : 0);

  // Reset typewriter when line index changes
  useEffect(() => {
    if (prefersReducedMotion) {
      setRevealedCount(fullText.length);
      return;
    }
    setRevealedCount(0);
    if (!fullText.length) return;
    const id = window.setInterval(() => {
      setRevealedCount((prev) => {
        if (prev >= fullText.length) {
          window.clearInterval(id);
          return fullText.length;
        }
        return prev + 1;
      });
    }, CHAR_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [lineIdx, fullText, prefersReducedMotion]);

  const isTyping = revealedCount < fullText.length;

  const handleAdvance = useCallback(() => {
    if (isTyping) {
      setRevealedCount(fullText.length);
      return;
    }
    if (lineIdx + 1 < lines.length) {
      setLineIdx((i) => i + 1);
    } else {
      onComplete();
    }
  }, [isTyping, fullText.length, lineIdx, lines.length, onComplete]);

  // Enter / Space completes or advances
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleAdvance();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleAdvance]);

  if (!currentLine) return null;

  const speakerId = currentLine.speaker as NoirSpeakerId;
  const meta = SPEAKER_META[speakerId] ?? SPEAKER_META.Pim;

  return (
    <div
      className="noir-scene-backdrop"
      role="dialog"
      aria-label={`${meta.name} dialogue`}
      onClick={handleAdvance}
    >
      {/* Top 8% letterbox bar */}
      <div className="noir-letterbox-bar top">
        <span className="noir-stamp">{stamp}</span>
        <span className="noir-clock">{clockTime}</span>
      </div>

      {/* Main letterboxed stage: portrait + dialogue as one centered group */}
      <div className="noir-scene-stage">
        <div className="noir-scene-group">
          <div className="noir-scene-portrait-col">
            <NoirPortrait speaker={speakerId} />
          </div>

          <div className="noir-scene-copy-col">
            <div className="noir-speaker-name">{meta.name}</div>
            <div className="noir-speaker-role">{meta.role}</div>
            <div className="noir-brass-rule" aria-hidden="true" />
            <p className="noir-dialogue-line" aria-live="polite">
              {fullText.slice(0, revealedCount)}
              {isTyping && <span className="noir-caret" aria-hidden="true" />}
            </p>
          </div>
        </div>
      </div>

      {/* Bottom 8% letterbox bar: thin segmented progress + advance cue + Skip */}
      <div className="noir-letterbox-bar bottom">
        <div
          className="noir-segments"
          aria-label={`Line ${lineIdx + 1} of ${lines.length}`}
        >
          {lines.map((_, idx) => (
            <span
              key={idx}
              className={`noir-segment ${idx < lineIdx ? 'done' : idx === lineIdx ? 'active' : ''}`}
            />
          ))}
        </div>

        <div className="noir-bar-controls">
          <span className="noir-advance-cue">
            {isTyping ? 'TAP / SPACE' : lineIdx + 1 < lines.length ? 'NEXT' : 'CONTINUE'}
          </span>
          <button
            type="button"
            className="noir-skip-btn"
            onClick={(e) => {
              e.stopPropagation();
              onComplete();
            }}
          >
            SKIP
          </button>
        </div>
      </div>
    </div>
  );
}
