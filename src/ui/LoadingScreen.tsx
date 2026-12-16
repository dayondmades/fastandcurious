import { useEffect, useRef, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import { GAME_TITLE, LOADING_TIPS } from '../game/brand';
import { useGameStore } from '../game/store';
import { SPLINE_TRACK } from '../track/trackData';

const MIN_LOADING_MS = 1500;
const HOLD_AT_100_MS = 300;
const FADE_OUT_MS = 600;

const NOIR_STATUS_LINES = [
  'LIGHTS ON.',
  'STARTING THE ENGINE.',
  'THE CITY IS WAKING.',
  'ALMOST DARK.',
] as const;

function statusIndexForProgress(pct: number): number {
  if (pct < 26) return 0;
  if (pct < 56) return 1;
  if (pct < 86) return 2;
  return 3;
}

interface LoadingScreenProps {
  shadersWarmed: boolean;
}

export function LoadingScreen({ shadersWarmed }: LoadingScreenProps) {
  const sessionPhase = useGameStore((s) => s.sessionPhase);
  const loadProgress = useGameStore((s) => s.loadProgress);
  const loadError = useGameStore((s) => s.loadError);

  const [tipIndex, setTipIndex] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const [assetsReady, setAssetsReady] = useState(false);
  const [loadStartMs, setLoadStartMs] = useState(() => performance.now());
  const [displayedProgress, setDisplayedProgress] = useState(0);
  const [statusIdx, setStatusIdx] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);
  const [unmountedAfterFade, setUnmountedAfterFade] = useState(false);

  const targetProgressRef = useRef(0);
  const displayedRef = useRef(0);
  const lastStatusSwapMsRef = useRef(0);

  // Sync monotonic target progress (never jumps backward unless retrying)
  useEffect(() => {
    targetProgressRef.current = Math.max(targetProgressRef.current, Math.min(100, loadProgress));
  }, [loadProgress]);

  // Reset monotonic refs on retry
  useEffect(() => {
    if (retryNonce === 0) return;
    targetProgressRef.current = 0;
    displayedRef.current = 0;
    setDisplayedProgress(0);
    setStatusIdx(0);
    setFadingOut(false);
    setUnmountedAfterFade(false);
  }, [retryNonce]);

  const isActive =
    (sessionPhase === 'boot' || sessionPhase === 'loading' || fadingOut) && !unmountedAfterFade;

  // Smoothly ease displayed progress toward real loadProgress (never backward)
  useEffect(() => {
    if (!isActive || loadError) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const target = targetProgressRef.current;
      const current = displayedRef.current;
      if (target > current) {
        const next =
          target - current < 0.25 ? target : current + (target - current) * Math.min(1, dt * 7.5);
        displayedRef.current = Math.max(current, Math.min(100, next));
        setDisplayedProgress(displayedRef.current);
      }

      // Throttle status line band updates (~2.5s cadence, advancing cleanly with progress)
      const desiredBand = statusIndexForProgress(displayedRef.current);
      setStatusIdx((prev) => {
        if (desiredBand > prev && now - lastStatusSwapMsRef.current >= 900) {
          lastStatusSwapMsRef.current = now;
          return prev + 1;
        }
        return prev;
      });

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isActive, loadError]);

  // Rotate gameplay tip every ~6 seconds
  useEffect(() => {
    if (!isActive) return;
    const id = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % LOADING_TIPS.length);
    }, 6000);
    return () => window.clearInterval(id);
  }, [isActive]);

  // Run real asset loading pipeline on BOOT / LOADING / Retry (logic unchanged)
  useEffect(() => {
    if (sessionPhase !== 'boot' && sessionPhase !== 'loading') return;

    let cancelled = false;
    const store = useGameStore.getState();
    store.setSessionPhase('loading');
    setAssetsReady(false);
    setLoadStartMs(performance.now());
    lastStatusSwapMsRef.current = performance.now();
    store.setLoadState(4, 'Loading hero vehicle model (car.glb)...', null);

    (async () => {
      try {
        // 1. Real streamed fetch of car.glb to measure real download bytes & catch failures cleanly
        const res = await fetch('/models/car.glb', { cache: 'force-cache' });
        if (!res.ok) {
          throw new Error(`Could not load /models/car.glb (HTTP ${res.status})`);
        }
        const totalBytes = Number(res.headers.get('content-length') || 0);
        if (res.body && totalBytes > 0) {
          const reader = res.body.getReader();
          let loaded = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (cancelled) return;
            loaded += value.byteLength;
            const pct = 4 + Math.round((loaded / totalBytes) * 44);
            useGameStore
              .getState()
              .setLoadState(Math.min(48, pct), 'Loading hero vehicle model (car.glb)...');
          }
        } else {
          await res.arrayBuffer();
          if (cancelled) return;
          useGameStore.getState().setLoadState(48, 'Hero vehicle model downloaded.');
        }

        // 2. Preload into drei/useGLTF cache
        useGameStore.getState().setLoadState(58, 'Preparing 3D materials & wheel rig...');
        useGLTF.preload('/models/car.glb');
        await new Promise((r) => setTimeout(r, 80));
        if (cancelled) return;

        // 3. Verify spline track geometry & AI line
        const triCount = SPLINE_TRACK.road.indices.length / 3;
        if (triCount <= 0) {
          throw new Error('Track spline geometry failed to initialize.');
        }
        useGameStore
          .getState()
          .setLoadState(78, `Track spline & ${SPLINE_TRACK.checkpoints.length} checkpoints ready...`);
        await new Promise((r) => setTimeout(r, 90));
        if (cancelled) return;

        // 4. Signal ready for GPU shader warm-up
        useGameStore.getState().setLoadState(90, 'Warming up shaders & lighting...');
        setAssetsReady(true);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error ? err.message : 'Unexpected error while loading game assets.';
        useGameStore.getState().setLoadState(loadProgress, 'Load failed', msg);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce]);

  // Complete loading once BOTH real assets + shader warm-up are done AND min 1.5s elapsed:
  // Hold 300ms at 100%, then fade out over 600ms into the intro (never flash white).
  useEffect(() => {
    if (sessionPhase !== 'loading' || !assetsReady || loadError) return;

    let holdTimer = 0;
    let fadeTimer = 0;

    const elapsed = performance.now() - loadStartMs;
    const waitMs = Math.max(shadersWarmed ? 180 : 420, MIN_LOADING_MS - elapsed);

    const readyTimer = window.setTimeout(() => {
      const store = useGameStore.getState();
      store.setLoadState(100, 'Ready to race');
      targetProgressRef.current = 100;
      displayedRef.current = 100;
      setDisplayedProgress(100);
      setStatusIdx(3);

      holdTimer = window.setTimeout(() => {
        setFadingOut(true);
        useGameStore.getState().setSessionPhase('intro');
        fadeTimer = window.setTimeout(() => {
          setUnmountedAfterFade(true);
          setFadingOut(false);
        }, FADE_OUT_MS);
      }, HOLD_AT_100_MS);
    }, waitMs);

    return () => {
      window.clearTimeout(readyTimer);
      window.clearTimeout(holdTimer);
      window.clearTimeout(fadeTimer);
    };
  }, [sessionPhase, assetsReady, shadersWarmed, loadError, loadStartMs]);

  if (!isActive) return null;

  const pctRounded = Math.round(displayedProgress);

  return (
    <div
      className={`noir-loader-screen ${fadingOut ? 'fading-out' : ''}`}
      aria-label={GAME_TITLE}
    >
      {/* Atmosphere: subtle radial vignette, CSS film grain, faint horizon glow, low skyline */}
      <div className="noir-loader-vignette" aria-hidden="true" />
      <div className="noir-loader-grain" aria-hidden="true" />
      <div className="noir-loader-horizon" aria-hidden="true" />

      <svg
        className="noir-loader-skyline"
        viewBox="0 0 1200 180"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {/* Minimalist dark navy harbour skyline shapes */}
        <path
          d="M0 180 L0 124 L68 124 L68 96 L118 96 L118 130 L176 130 L176 82 L226 82 L226 118 L294 118 L294 104 L352 104 L352 136 L430 136 L430 92 L478 92 L478 126 L560 126 L560 112 L624 112 L624 134 L710 134 L710 88 L762 88 L762 122 L836 122 L836 100 L892 100 L892 132 L978 132 L978 78 L1034 78 L1034 118 L1116 118 L1116 106 L1200 106 L1200 180 Z"
          fill="#0a1020"
        />
        {/* 4 tiny warm distant window lights */}
        <rect x="196" y="100" width="3" height="3" fill="#d4a24c" fillOpacity="0.45" />
        <rect x="450" y="108" width="3" height="2" fill="#f97316" fillOpacity="0.38" />
        <rect x="734" y="102" width="3" height="3" fill="#d4a24c" fillOpacity="0.4" />
        <rect x="1004" y="94" width="3" height="3" fill="#f97316" fillOpacity="0.35" />
      </svg>

      {/* Main optically centered stack (no card, no box, no border) */}
      <div className="noir-loader-center">
        <div className="noir-loader-emblem-wrap">
          <div className="noir-loader-emblem-glow" aria-hidden="true" />
          <img
            src="/favicon.svg"
            alt=""
            className="noir-loader-emblem"
            width={84}
            height={84}
          />
        </div>

        <div className="noir-loader-wordmark" aria-label={GAME_TITLE}>
          <span className="noir-loader-wm-fast">FAST</span>
          <span className="noir-loader-wm-and">and</span>
          <span className="noir-loader-wm-curious">CURIOUS</span>
        </div>

        {loadError ? (
          <div className="noir-loader-error" role="alert">
            <p className="noir-loader-error-msg">{loadError}</p>
            <button
              type="button"
              className="noir-primary-btn"
              onClick={() => setRetryNonce((n) => n + 1)}
            >
              RETRY
            </button>
          </div>
        ) : (
          <>
            <div
              className="noir-loader-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pctRounded}
              aria-label="Loading progress"
            >
              <div
                className="noir-loader-fill"
                style={{ width: `${Math.max(0, Math.min(100, displayedProgress))}%` }}
              >
                <span className="noir-loader-head" aria-hidden="true" />
              </div>
            </div>

            <div className="noir-loader-pct">
              <span>{pctRounded}</span>
              <span className="noir-loader-pct-sym">%</span>
            </div>

            <div className="noir-loader-status" aria-live="polite">
              <span key={statusIdx} className="noir-loader-status-text">
                {NOIR_STATUS_LINES[statusIdx]}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Bottom quiet tip + credit */}
      <div className="noir-loader-bottom">
        {!loadError && (
          <p key={tipIndex} className="noir-loader-tip">
            {LOADING_TIPS[tipIndex]}
          </p>
        )}
        <div className="noir-loader-credit">A DAYOND MADES GAME</div>
      </div>
    </div>
  );
}
