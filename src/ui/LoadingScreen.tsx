import { useEffect, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import { LOADING_TIPS } from '../game/brand';
import { Wordmark } from './Wordmark';
import { useGameStore } from '../game/store';
import { SPLINE_TRACK } from '../track/trackData';

const MIN_LOADING_MS = 1500;

interface LoadingScreenProps {
  shadersWarmed: boolean;
}

export function LoadingScreen({ shadersWarmed }: LoadingScreenProps) {
  const sessionPhase = useGameStore((s) => s.sessionPhase);
  const loadProgress = useGameStore((s) => s.loadProgress);
  const loadStageText = useGameStore((s) => s.loadStageText);
  const loadError = useGameStore((s) => s.loadError);
  const [tipIndex, setTipIndex] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const [assetsReady, setAssetsReady] = useState(false);
  const [loadStartMs, setLoadStartMs] = useState(() => performance.now());

  // Rotate tip line every 3 seconds
  useEffect(() => {
    if (sessionPhase !== 'boot' && sessionPhase !== 'loading') return;
    const id = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % LOADING_TIPS.length);
    }, 3000);
    return () => window.clearInterval(id);
  }, [sessionPhase]);

  // Run real asset loading pipeline on BOOT / LOADING / Retry
  useEffect(() => {
    if (sessionPhase !== 'boot' && sessionPhase !== 'loading') return;

    let cancelled = false;
    const store = useGameStore.getState();
    store.setSessionPhase('loading');
    setAssetsReady(false);
    setLoadStartMs(performance.now());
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

  // Complete loading once BOTH real assets + shader warm-up are done AND min 1.5s elapsed
  useEffect(() => {
    if (sessionPhase !== 'loading' || !assetsReady || loadError) return;

    const finish = () => {
      const store = useGameStore.getState();
      store.setLoadState(100, 'Ready to race');
      // Always route to the Intro / Press-Any-Key gate on a fresh page load so audio unlocks cleanly
      store.setSessionPhase('intro');
    };

    const elapsed = performance.now() - loadStartMs;
    const waitMs = Math.max(shadersWarmed ? 180 : 420, MIN_LOADING_MS - elapsed);

    const timer = window.setTimeout(finish, waitMs);
    return () => window.clearTimeout(timer);
  }, [sessionPhase, assetsReady, shadersWarmed, loadError, loadStartMs]);

  if (sessionPhase !== 'boot' && sessionPhase !== 'loading') return null;

  return (
    <div className="session-loading-screen" role="status" aria-live="polite">
      <div className="loading-card">
        <div className="loading-kicker">SUNSET CIRCUIT</div>
        <Wordmark size="lg" animated />

        {loadError ? (
          <div className="loading-error-box">
            <p className="loading-error-msg">{loadError}</p>
            <button
              type="button"
              className="primary-cta-btn"
              onClick={() => setRetryNonce((n) => n + 1)}
            >
              RETRY LOAD
            </button>
          </div>
        ) : (
          <>
            <div className="loading-bar-wrap">
              <div className="loading-bar-meta">
                <span className="loading-stage-label">{loadStageText}</span>
                <span className="loading-pct">{Math.round(loadProgress)}%</span>
              </div>
              <div className="loading-bar-track">
                <div
                  className="loading-bar-fill"
                  style={{ width: `${Math.max(4, Math.min(100, loadProgress))}%` }}
                />
              </div>
            </div>

            <div className="loading-tip-row">
              <span className="loading-tip-tag">TIP</span>
              <span className="loading-tip-text">{LOADING_TIPS[tipIndex]}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
