import { useEffect, useState, type FormEvent } from 'react';
import { useGameStore } from '../game/store';
import { track } from '../analytics/analytics';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MAX_COMMENT,
  FEEDBACK_MAX_EMAIL,
  buildFeedbackContext,
  isValidFeedbackEmail,
  submitFeedback,
  type FeedbackCategory,
} from '../feedback/feedbackService';

export function FeedbackModal() {
  const feedbackOpen = useGameStore((s) => s.feedbackOpen);
  const feedbackInitialRating = useGameStore((s) => s.feedbackInitialRating);
  const closeFeedback = useGameStore((s) => s.closeFeedback);
  const sessionPhase = useGameStore((s) => s.sessionPhase);
  const gameMode = useGameStore((s) => s.gameMode);
  const trackId = useGameStore((s) => s.quickRaceSettings.trackId);
  const touchUiVisible = useGameStore((s) => s.touchUiVisible);

  const [rating, setRating] = useState<number>(0);
  const [category, setCategory] = useState<FeedbackCategory | null>(null);
  const [comment, setComment] = useState('');
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync initial rating & reset transient state when opened
  useEffect(() => {
    if (!feedbackOpen) return;
    setRating(feedbackInitialRating ?? 0);
    setStatus('idle');
    setErrorMsg(null);
    setHoneypot('');
  }, [feedbackOpen, feedbackInitialRating]);

  // Escape closes the panel without triggering Pause/game shortcuts
  useEffect(() => {
    if (!feedbackOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeFeedback();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [feedbackOpen, closeFeedback]);

  if (!feedbackOpen) return null;

  const canSubmit =
    status !== 'sending' &&
    rating >= 1 &&
    rating <= 5 &&
    category !== null &&
    comment.length <= FEEDBACK_MAX_COMMENT;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (status === 'sending') return;

    if (rating < 1 || rating > 5) {
      setStatus('error');
      setErrorMsg('PICK A RATING (1-5).');
      return;
    }
    if (!category) {
      setStatus('error');
      setErrorMsg('PICK A CATEGORY.');
      return;
    }
    if (comment.length > FEEDBACK_MAX_COMMENT) {
      setStatus('error');
      setErrorMsg(`MAX ${FEEDBACK_MAX_COMMENT} CHARACTERS.`);
      return;
    }
    if (!isValidFeedbackEmail(email)) {
      setStatus('error');
      setErrorMsg('CHECK EMAIL FORMAT.');
      return;
    }

    setStatus('sending');
    setErrorMsg(null);

    const context = buildFeedbackContext({
      sessionPhase,
      gameMode,
      trackId,
      touchUiVisible,
    });

    const result = await submitFeedback({
      rating,
      category,
      comment,
      email,
      honeypot,
      context,
    });

    if (result.ok) {
      if (!result.honeypotTriggered) {
        track('feedback_submit', { category, rating });
      }
      setStatus('success');
      setComment('');
      setEmail('');
      setCategory(null);
      setRating(0);
    } else {
      setStatus('error');
      setErrorMsg(result.message);
    }
  };

  return (
    <div
      className="feedback-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Feedback"
      onClick={closeFeedback}
    >
      <div className="feedback-card" onClick={(e) => e.stopPropagation()}>
        <div className="feedback-head">
          <div>
            <div className="dossier-stamp">FAST AND CURIOUS · REPORT</div>
            <h2 className="feedback-title">FEEDBACK</h2>
          </div>
          <button
            type="button"
            className="dossier-text-back"
            onClick={closeFeedback}
            aria-label="Close Feedback"
          >
            CLOSE
          </button>
        </div>

        {status === 'success' ? (
          <div className="feedback-success-box" aria-live="polite">
            <div className="feedback-success-title">THANKS. THAT HELPS.</div>
            <div className="noir-brass-rule center" aria-hidden="true" />
            <button type="button" className="noir-primary-btn" onClick={closeFeedback}>
              DONE
            </button>
          </div>
        ) : (
          <form className="feedback-form" onSubmit={handleSubmit} noValidate>
            {/* Hidden honeypot field for bots */}
            <input
              type="text"
              name="website"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="feedback-honeypot"
            />

            <div className="feedback-top-row">
              {/* Rating 1-5 */}
              <div className="feedback-field">
                <span className="feedback-label">RATING *</span>
                <div className="feedback-rating-row" role="radiogroup" aria-label="Rating 1 to 5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={rating === n}
                      className={`feedback-rating-btn ${rating === n ? 'active' : ''}`}
                      onClick={() => {
                        setRating(n);
                        if (status === 'error') setErrorMsg(null);
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {/* Category single choice */}
              <div className="feedback-field">
                <span className="feedback-label">CATEGORY *</span>
                <div className="feedback-cat-row" role="radiogroup" aria-label="Feedback Category">
                  {FEEDBACK_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      role="radio"
                      aria-checked={category === cat}
                      className={`feedback-cat-btn ${category === cat ? 'active' : ''}`}
                      onClick={() => {
                        setCategory(cat);
                        if (status === 'error') setErrorMsg(null);
                      }}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Optional Comment with live counter */}
            <div className="feedback-field">
              <div className="feedback-label-row">
                <label htmlFor="fc-feedback-comment" className="feedback-label">
                  COMMENT (OPTIONAL)
                </label>
                <span
                  className={`feedback-counter ${comment.length > FEEDBACK_MAX_COMMENT ? 'over' : ''}`}
                >
                  {comment.length}/{FEEDBACK_MAX_COMMENT}
                </span>
              </div>
              <textarea
                id="fc-feedback-comment"
                className="feedback-textarea"
                rows={2}
                maxLength={FEEDBACK_MAX_COMMENT}
                value={comment}
                onChange={(e) => setComment(e.target.value.slice(0, FEEDBACK_MAX_COMMENT))}
                placeholder="What stood out or broke?"
              />
            </div>

            {/* Optional Email */}
            <div className="feedback-field">
              <label htmlFor="fc-feedback-email" className="feedback-label">
                EMAIL (ONLY IF YOU WANT A REPLY)
              </label>
              <input
                id="fc-feedback-email"
                type="email"
                className="feedback-input"
                maxLength={FEEDBACK_MAX_EMAIL}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>

            {errorMsg && (
              <div className="feedback-error" role="alert">
                {errorMsg}
              </div>
            )}

            <div className="feedback-footer">
              <div className="feedback-actions">
                <button
                  type="submit"
                  className="noir-primary-btn feedback-send-btn"
                  disabled={!canSubmit}
                >
                  {status === 'sending' ? 'SENDING...' : 'SEND'}
                </button>
                <button
                  type="button"
                  className="dossier-text-back"
                  onClick={closeFeedback}
                  disabled={status === 'sending'}
                >
                  CANCEL
                </button>
              </div>
              <div className="feedback-privacy-note">
                Your feedback is stored to improve the game.
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
