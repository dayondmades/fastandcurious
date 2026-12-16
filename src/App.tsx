import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import * as THREE from 'three';
import { PlayerCar } from './car/PlayerCar';
import { ChaseCamera } from './car/ChaseCamera';
import { CarShowcaseScene } from './car/CarShowcaseScene';
import {
  attachInputListeners,
  setAutopilotOverride,
  setTiltSteeringEnabled,
  needsIosOrientationPermission,
  tryLockLandscapeOrientation,
} from './car/input';
import { SplineTrack } from './track/SplineTrack';
import { RivalCar } from './ai';
import { PostFx, WorldFx, SpeedOverlay } from './fx';
import { soundEngine } from './audio';
import {
  getActiveRivalConfigs,
  computeStandings,
  getLapTimes,
  type CarLapTimeEntry,
  type StandingEntry,
} from './game/raceRegistry';
import { GAME_TITLE } from './game/brand';
import { Hud } from './ui/Hud';
import { LoadingScreen } from './ui/LoadingScreen';
import { SessionOverlay } from './ui/SessionOverlay';
import { PrologueOverlay } from './ui/PrologueOverlay';
import { FeedbackModal } from './ui/FeedbackModal';
import { playerCarState } from './car/carState';
import { useGameStore } from './game/store';
import { initAnalytics, track } from './analytics/analytics';

// Expose tiny debug/test hooks on window for automated browser verification
declare global {
  interface Window {
    __APEX_DUSK__?: {
      getCarState: () => {
        x: number;
        y: number;
        z: number;
        speedKmh: number;
        forwardSpeedKmh: number;
        boost: number;
        isDrifting: boolean;
        isBoosting: boolean;
        mass: number;
        localComY: number;
        groundedWheels: number;
        suspensionLengths: number[];
        lap: number;
        lapTimeSec: number;
        bestLapSec: number | null;
        nextCheckpoint: number;
        lastCheckpointIndex: number;
        positionRank: number;
      };
      getStandings: () => StandingEntry[];
      getLapTimes: () => CarLapTimeEntry[];
      setAutopilot: typeof setAutopilotOverride;
      reset: () => void;
      restartRace: () => void;
    };
  }
}

/**
 * Monitors rolling FPS, updates Web Audio engine each frame, reports F3 debug stats,
 * auto-lowers quality tier if FPS < 45 for 3 seconds, and steps DPR down if needed.
 */
function PerformanceAndAudioLoop({
  maxDpr,
  onDprChange,
}: {
  maxDpr: number;
  onDprChange: (nextDpr: number) => void;
}) {
  const { gl } = useThree();
  const currentDprRef = useRef(maxDpr);
  const lowFpsTimer = useRef(0);
  const highFpsTimer = useRef(0);
  const debugReportTimer = useRef(0);
  const emaFrameMs = useRef(16.7);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const frameMs = dt * 1000;
    emaFrameMs.current = emaFrameMs.current * 0.92 + frameMs * 0.08;
    const fps = 1000 / Math.max(1, emaFrameMs.current);

    // Update procedural Web Audio engine cleanly in sync with the frame loop
    soundEngine.update();

    const store = useGameStore.getState();

    // Auto-lower quality tier if FPS stays under 45 for 3 seconds
    if (fps < 45 && !store.isPaused && !store.isPortraitBlocked) {
      lowFpsTimer.current += dt;
      highFpsTimer.current = 0;
      if (lowFpsTimer.current >= 3.0) {
        lowFpsTimer.current = 0;
        if (store.qualityTier === 'high') {
          store.setQualityTier('medium');
        } else if (store.qualityTier === 'medium') {
          store.setQualityTier('low');
        } else if (currentDprRef.current > 0.75) {
          const next = Math.max(0.75, +(currentDprRef.current - 0.25).toFixed(2));
          currentDprRef.current = next;
          onDprChange(next);
        }
      }
    } else if (fps > 55) {
      highFpsTimer.current += dt;
      lowFpsTimer.current = 0;
      if (highFpsTimer.current >= 5.0 && currentDprRef.current < maxDpr) {
        const next = Math.min(maxDpr, +(currentDprRef.current + 0.25).toFixed(2));
        currentDprRef.current = next;
        highFpsTimer.current = 0;
        onDprChange(next);
      }
    } else {
      lowFpsTimer.current = Math.max(0, lowFpsTimer.current - dt);
      highFpsTimer.current = 0;
    }

    // Publish F3 debug telemetry at ~4 Hz when visible
    debugReportTimer.current += dt;
    if (store.showFps && debugReportTimer.current >= 0.25) {
      debugReportTimer.current = 0;
      store.setTelemetry({
        fps: Math.round(fps),
        drawCalls: gl.info.render.calls,
        activeDpr: currentDprRef.current,
      });
    }
  });

  return null;
}

export function App() {
  const isPaused = useGameStore((s) => s.isPaused);
  const isPortraitBlocked = useGameStore((s) => s.isPortraitBlocked);
  const touchUiVisible = useGameStore((s) => s.touchUiVisible);
  const sessionPhase = useGameStore((s) => s.sessionPhase);
  const gameMode = useGameStore((s) => s.gameMode);
  const raceNonce = useGameStore((s) => s.raceNonce);
  const prologueEvidenceOpen = useGameStore((s) => s.prologueEvidenceOpen);
  const racePhase = useGameStore((s) => s.racePhase);
  const [shadersWarmed, setShadersWarmed] = useState(false);
  const [fadeActive, setFadeActive] = useState(false);

  // Sync browser tab title from the single GAME_TITLE constant
  useEffect(() => {
    document.title = GAME_TITLE;
  }, []);

  const handleShadersWarmed = useCallback(() => {
    setShadersWarmed(true);
  }, []);

  const launchModeWithFade = useCallback((mode: 'prologue' | 'chapter01' | 'race') => {
    void initAnalytics();
    track('game_start');
    setFadeActive(true);
    window.setTimeout(() => {
      if (mode === 'prologue') {
        useGameStore.getState().startPrologue();
      } else if (mode === 'chapter01') {
        useGameStore.getState().startChapter01Race();
      } else {
        useGameStore.getState().startQuickRace();
      }
      window.setTimeout(() => setFadeActive(false), 180);
    }, 220);
  }, []);

  const handleConfirmDriverName = useCallback(
    (rawName: string) => {
      useGameStore.getState().submitDriverName(rawName);
      launchModeWithFade('prologue');
    },
    [launchModeWithFade]
  );
  // Cap pixel ratio at 2 on desktop and 1.5 on phones
  const maxDpr =
    typeof window !== 'undefined'
      ? Math.min(window.devicePixelRatio || 1, touchUiVisible ? 1.5 : 2)
      : 1;
  const [dpr, setDpr] = useState(maxDpr);

  useEffect(() => {
    setDpr((prev) => Math.min(prev, maxDpr));
  }, [maxDpr]);

  // Enforce landscape-only on mobile/touch devices + default tilt steering on mobile
  useEffect(() => {
    const updateOrientationBlock = () => {
      const portrait = window.innerHeight > window.innerWidth;
      const blocked = touchUiVisible && portrait;
      useGameStore.getState().setPortraitBlocked(blocked);
    };
    updateOrientationBlock();
    window.addEventListener('resize', updateOrientationBlock);
    window.addEventListener('orientationchange', updateOrientationBlock);

    if (touchUiVisible) {
      tryLockLandscapeOrientation();
      // Auto-enable tilt steering on devices that don't require an iOS tap-permission prompt
      if (!needsIosOrientationPermission()) {
        setTiltSteeringEnabled(true).then((ok) => {
          useGameStore.getState().setTiltSteeringState(ok);
        });
      }
    }

    return () => {
      window.removeEventListener('resize', updateOrientationBlock);
      window.removeEventListener('orientationchange', updateOrientationBlock);
    };
  }, [touchUiVisible]);

  useEffect(() => {
    const detach = attachInputListeners();
    const onShortcutKey = (e: KeyboardEvent) => {
      const st = useGameStore.getState();
      if (st.feedbackOpen) return;
      if (e.code === 'F3') {
        e.preventDefault();
        st.toggleShowFps();
        return;
      }
      if (st.sessionPhase !== 'race') return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        st.togglePause();
      } else if (e.code === 'KeyC') {
        st.toggleCameraMode();
      }
    };
    const onFirstUserGesture = () => {
      soundEngine.unlock();
      useGameStore.getState().setAudioUnlocked(true);
      void initAnalytics().then((ok) => {
        if (ok) {
          track('quality_tier', { tier: useGameStore.getState().qualityTier });
        }
      });
    };
    window.addEventListener('keydown', onShortcutKey);
    window.addEventListener('pointerdown', onFirstUserGesture, { once: true });
    window.addEventListener('keydown', onFirstUserGesture, { once: true });
    window.__APEX_DUSK__ = {
      getCarState: () => ({
        x: playerCarState.position.x,
        y: playerCarState.position.y,
        z: playerCarState.position.z,
        speedKmh: playerCarState.speedMs * 3.6,
        forwardSpeedKmh: playerCarState.forwardSpeedMs * 3.6,
        boost: playerCarState.boostCharge,
        isDrifting: playerCarState.isDrifting,
        isBoosting: playerCarState.isBoosting,
        mass: playerCarState.mass,
        localComY: playerCarState.localComY,
        groundedWheels: playerCarState.groundedWheels,
        suspensionLengths: [...playerCarState.suspensionLengths],
        lap: playerCarState.lap,
        lapTimeSec: playerCarState.lapTimeSec,
        bestLapSec: playerCarState.bestLapSec,
        nextCheckpoint: playerCarState.nextCheckpoint,
        lastCheckpointIndex: playerCarState.lastCheckpointIndex,
        positionRank: playerCarState.positionRank,
      }),
      getStandings: computeStandings,
      getLapTimes,
      setAutopilot: setAutopilotOverride,
      reset: () => useGameStore.getState().triggerReset(),
      restartRace: () => useGameStore.getState().restartRace(),
    };
    return () => {
      detach();
      window.removeEventListener('keydown', onShortcutKey);
      window.removeEventListener('pointerdown', onFirstUserGesture);
      window.removeEventListener('keydown', onFirstUserGesture);
      delete window.__APEX_DUSK__;
    };
  }, []);

  return (
    <div className="app-shell">
      <Canvas
        shadows
        dpr={dpr}
        camera={{ fov: 60, near: 0.25, far: 2200, position: [0, 4, 90] }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.18,
        }}
      >
        {sessionPhase !== 'race' ? (
          <CarShowcaseScene onShadersWarmed={handleShadersWarmed} />
        ) : (
          <>
            {/* Warm golden-hour sunset atmosphere */}
            <color attach="background" args={['#d97d5c']} />
            <fog attach="fog" args={['#cf7558', 260, 1250]} />

            <hemisphereLight args={['#ffd6a5', '#613c4b', 1.45]} />
            <directionalLight
              position={[-260, 145, -240]}
              intensity={3.1}
              color="#ffc584"
              castShadow
              shadow-mapSize-width={2048}
              shadow-mapSize-height={2048}
              shadow-camera-left={-500}
              shadow-camera-right={600}
              shadow-camera-top={550}
              shadow-camera-bottom={-550}
              shadow-camera-near={20}
              shadow-camera-far={1200}
            />
            {/* Soft warm bounce fill so shaded cliff/barrier faces stay readable */}
            <directionalLight position={[220, 90, 260]} intensity={0.85} color="#ff9d76" />

            {/* Fixed 60 Hz physics step (pauses cleanly on Pause, Evidence card, or Portrait rotate gate) */}
            <Physics
              gravity={[0, -9.81, 0]}
              timeStep={1 / 60}
              paused={isPaused || isPortraitBlocked || prologueEvidenceOpen || racePhase === 'menu'}
            >
              <SplineTrack />
              <PlayerCar />
              {gameMode !== 'prologue' &&
                getActiveRivalConfigs().map((cfg) => (
                  <RivalCar key={`${cfg.id}-${cfg.name}-${raceNonce}`} config={cfg} />
                ))}
            </Physics>

            <WorldFx />
            <ChaseCamera />
            <PostFx />
          </>
        )}

        <PerformanceAndAudioLoop maxDpr={maxDpr} onDprChange={setDpr} />
      </Canvas>

      <LoadingScreen shadersWarmed={shadersWarmed} />
      <SessionOverlay
        onLaunchMode={launchModeWithFade}
        onConfirmDriverName={handleConfirmDriverName}
      />
      {sessionPhase === 'race' && gameMode === 'prologue' && <PrologueOverlay />}
      {sessionPhase === 'race' && <SpeedOverlay />}
      <Hud />
      <FeedbackModal />
      <div className={`fade-curtain ${fadeActive ? 'visible' : ''}`} aria-hidden="true" />
    </div>
  );
}

export default App;
