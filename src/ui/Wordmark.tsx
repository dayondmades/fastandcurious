import { GAME_TITLE } from '../game/brand';

export type WordmarkSize = 'sm' | 'md' | 'lg';

interface WordmarkProps {
  size?: WordmarkSize;
  animated?: boolean;
  className?: string;
}

/**
 * Reusable scalable wordmark: FAST  and  CURIOUS
 *   - FAST: heavy wide italic display sans (#f4efe6)
 *   - and: small italic serif (#d4a24c), slightly above baseline
 *   - CURIOUS: heavy wide italic display sans (#f97316)
 *   - Speed line (~3px sodium orange) + brass-gold key-head dot on md & lg (omitted on sm)
 *   - Uses GAME_TITLE constant for aria-label accessibility
 */
export function Wordmark({
  size = 'md',
  animated = false,
  className = '',
}: WordmarkProps) {
  const showSpeedLine = size !== 'sm';

  return (
    <div
      className={`wordmark wordmark-${size} ${animated ? 'wordmark-animated' : ''} ${className}`.trim()}
      role="img"
      aria-label={GAME_TITLE}
    >
      <div className="wordmark-line" aria-hidden="true">
        <span className="wordmark-fast">FAST</span>
        <span className="wordmark-and">and</span>
        <span className="wordmark-curious">CURIOUS</span>
      </div>

      {showSpeedLine && (
        <svg
          className="wordmark-underline"
          viewBox="0 0 320 12"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* 3px-equivalent sodium-orange speed line running most of the width */}
          <line
            className="wordmark-speed-bar"
            x1="2"
            y1="6"
            x2="294"
            y2="6"
            stroke="#f97316"
            strokeWidth="3"
            strokeLinecap="round"
            pathLength={100}
          />
          {/* Small brass-gold key-head dot at the right tip */}
          <circle
            className="wordmark-key-dot"
            cx="309"
            cy="6"
            r="4.2"
            fill="#d4a24c"
          />
        </svg>
      )}
    </div>
  );
}
