import { useEffect, useRef, useState } from 'react';

export type NoirSpeakerId = 'Pim' | 'Dario' | 'Wren' | 'Concierge' | 'Driver';

export interface SpeakerMeta {
  id: NoirSpeakerId;
  name: string;
  role: string;
  portraitSrc: string | null;
}

export const SPEAKER_META: Record<NoirSpeakerId, SpeakerMeta> = {
  Pim: {
    id: 'Pim',
    name: 'Pim',
    role: 'Night Shift Radio',
    portraitSrc: '/portraits/pim.webp',
  },
  Dario: {
    id: 'Dario',
    name: 'Dario Kade',
    role: 'Circuit Frontrunner',
    portraitSrc: '/portraits/dario.webp',
  },
  Wren: {
    id: 'Wren',
    name: 'Wren Voss',
    role: 'Missing Mentor',
    portraitSrc: '/portraits/wren.webp',
  },
  Concierge: {
    id: 'Concierge',
    name: 'The Concierge',
    role: 'Voice of the House',
    portraitSrc: '/portraits/concierge.webp',
  },
  Driver: {
    id: 'Driver',
    name: 'The Driver',
    role: 'Night Driver',
    portraitSrc: null,
  },
};

interface NoirPortraitProps {
  speaker: NoirSpeakerId;
  compact?: boolean;
}

/**
 * 3:4 bottom-aligned noir portrait with a brass rim-light edge.
 * Lazy-loads /portraits/{wren,dario,pim,concierge}.webp when present;
 * falls back silently to a coded noir silhouette with brass rim lighting.
 * The Driver never has a face (always a shadowed silhouette).
 */
export function NoirPortrait({ speaker, compact = false }: NoirPortraitProps) {
  const meta = SPEAKER_META[speaker];
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    const el = imgRef.current;
    if (meta.portraitSrc && el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [meta.portraitSrc]);

  const showImg = Boolean(meta.portraitSrc) && !failed;
  const showSilhouette = !showImg || !loaded;

  return (
    <div
      className={`noir-portrait-frame ${compact ? 'compact' : ''}`}
      aria-label={`${meta.name} portrait`}
    >
      {/* Coded noir silhouette with brass rim light — Driver & missing-file fallback only */}
      {showSilhouette && (
        <svg
          viewBox="0 0 180 240"
          className="noir-silhouette-svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`noirBg-${speaker}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0d1526" />
              <stop offset="100%" stopColor="#050811" />
            </linearGradient>
            <linearGradient id={`brassRim-${speaker}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#d4a24c" stopOpacity="0.95" />
              <stop offset="65%" stopColor="#d4a24c" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#d4a24c" stopOpacity="0.08" />
            </linearGradient>
          </defs>

          <rect width="180" height="240" fill={`url(#noirBg-${speaker})`} />
          <rect x="166" y="0" width="14" height="240" fill="#d4a24c" fillOpacity="0.06" />
          <path
            d="M 24 240 L 34 176 C 38 158 55 148 72 145 L 74 134 C 66 124 62 110 62 94 C 62 72 74 56 92 56 C 110 56 122 72 122 94 C 122 110 118 124 110 134 L 112 145 C 129 148 146 158 150 176 L 160 240 Z"
            fill="#060912"
          />
          <path
            d="M 94 56 C 111 57 122 72 122 94 C 122 110 118 124 110 134 L 112 145 C 129 148 146 158 150 176 L 160 240"
            fill="none"
            stroke={`url(#brassRim-${speaker})`}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M 110 146 L 94 178 L 114 172"
            fill="none"
            stroke="#d4a24c"
            strokeOpacity="0.32"
            strokeWidth="1.2"
          />
        </svg>
      )}

      {showImg && meta.portraitSrc && (
        <img
          key={meta.portraitSrc}
          ref={imgRef}
          src={meta.portraitSrc}
          alt={meta.name}
          loading="lazy"
          decoding="async"
          className={`noir-portrait-img ${loaded ? 'visible' : ''}`}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setFailed(true);
            setLoaded(false);
          }}
        />
      )}

      <div className="noir-portrait-rim" aria-hidden="true" />
    </div>
  );
}
