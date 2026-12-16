import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useGameStore, type QualityTier } from '../game/store';
import { TUNING } from '../game/tuning';
import { Wordmark } from './Wordmark';
import {
  setTouchPointerDown,
  setTouchPointerUp,
  setTiltSteeringEnabled,
  calibrateTiltSteering,
  needsIosOrientationPermission,
  tryLockLandscapeOrientation,
  type TouchControlKey,
} from '../car/input';
import { TrackMinimap } from './TrackMinimap';
import {
  IconCamera,
  IconChevronLeft,
  IconChevronRight,
  IconMore,
  IconPause,
  IconPlay,
  IconRecenter,
  IconReset,
  IconTilt,
  IconTouch,
  IconVolumeOff,
  IconVolumeOn,
} from './HudIcons';
import { CHAPTER_01_FIRST_LIGHT, DARIO_KADE_TUNING } from '../story/cases/case01/chapter01';
import { getCase01Clue } from '../story/cases/case01/clues';
import { getLapTimes } from '../game/raceRegistry';
import { track } from '../analytics/analytics';
import {
  hasSeenFeedbackPrompt,
  markFeedbackPromptSeen,
} from '../feedback/feedbackService';
import { NoirDialogueScene } from './NoirDialogueScene';
import { darioNameplateState } from '../game/darioNameplate';

function formatLapTime(sec: number | null): string {
  if (sec === null) return '--:--.--';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${mins}:${rem.toFixed(2).padStart(5, '0')}`;
}

function formatOrdinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function computeDisplayGear(speedKmh: number, forwardSpeedKmh: number): string {
  if (forwardSpeedKmh < -1.5) return 'R';
  if (speedKmh < 2) return 'N';
  if (speedKmh < 45) return '1';
  if (speedKmh < 85) return '2';
  if (speedKmh < 125) return '3';
  if (speedKmh < 165) return '4';
  if (speedKmh < 205) return '5';
  return '6';
}

// Semi-circular tachometer arc geometry (180-deg sweep)
const ARC_R = 46;
const ARC_CIRCUMFERENCE = Math.PI * ARC_R;

export function Hud() {
  const speedKmh = useGameStore((s) => s.speedKmh);
  const forwardSpeedKmh = useGameStore((s) => s.forwardSpeedKmh);
  const steerVisual = useGameStore((s) => s.steerVisual);
  const boost = useGameStore((s) => s.boost);
  const isDrifting = useGameStore((s) => s.isDrifting);
  const isBoosting = useGameStore((s) => s.isBoosting);
  const autoResetCountdown = useGameStore((s) => s.autoResetCountdown);
  const isWrongWay = useGameStore((s) => s.isWrongWay);
  const stuckCountdown = useGameStore((s) => s.stuckCountdown);
  const isPaused = useGameStore((s) => s.isPaused);
  const isPortraitBlocked = useGameStore((s) => s.isPortraitBlocked);
  const sessionPhase = useGameStore((s) => s.sessionPhase);
  const gameMode = useGameStore((s) => s.gameMode);
  const storySave = useGameStore((s) => s.storySave);
  const chapter01Outcome = useGameStore((s) => s.chapter01Outcome);
  const darioGapSec = useGameStore((s) => s.darioGapSec);
  const toggleEasierStoryRivals = useGameStore((s) => s.toggleEasierStoryRivals);
  const openFeedback = useGameStore((s) => s.openFeedback);
  const leaveToStoryHub = useGameStore((s) => s.leaveToStoryHub);
  const leaveToEvidenceBoard = useGameStore((s) => s.leaveToEvidenceBoard);
  const prologueEvidenceOpen = useGameStore((s) => s.prologueEvidenceOpen);
  const racePhase = useGameStore((s) => s.racePhase);
  const countdownSec = useGameStore((s) => s.countdownSec);
  const raceTimeSec = useGameStore((s) => s.raceTimeSec);
  const position = useGameStore((s) => s.position);
  const totalRacers = useGameStore((s) => s.totalRacers);
  const totalLaps = useGameStore((s) => s.totalLaps);
  const lap = useGameStore((s) => s.lap);
  const lapTimeSec = useGameStore((s) => s.lapTimeSec);
  const bestLapSec = useGameStore((s) => s.bestLapSec);
  const bannerText = useGameStore((s) => s.bannerText);
  const standings = useGameStore((s) => s.standings);
  const triggerReset = useGameStore((s) => s.triggerReset);
  const restartRace = useGameStore((s) => s.restartRace);
  const togglePause = useGameStore((s) => s.togglePause);
  const leaveRace = useGameStore((s) => s.leaveRace);
  const touchUiVisible = useGameStore((s) => s.touchUiVisible);
  const setTouchUiVisible = useGameStore((s) => s.setTouchUiVisible);
  const tiltSteeringEnabled = useGameStore((s) => s.tiltSteeringEnabled);
  const setTiltSteeringState = useGameStore((s) => s.setTiltSteeringState);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const toggleCameraMode = useGameStore((s) => s.toggleCameraMode);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const setQualityTier = useGameStore((s) => s.setQualityTier);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const toggleAudioMuted = useGameStore((s) => s.toggleAudioMuted);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const setMasterVolume = useGameStore((s) => s.setMasterVolume);
  const musicEnabled = useGameStore((s) => s.musicEnabled);
  const toggleMusicEnabled = useGameStore((s) => s.toggleMusicEnabled);
  const showFps = useGameStore((s) => s.showFps);
  const fps = useGameStore((s) => s.fps);
  const drawCalls = useGameStore((s) => s.drawCalls);
  const activeDpr = useGameStore((s) => s.activeDpr);

  const [pressedControls, setPressedControls] = useState<Record<TouchControlKey, boolean>>({
    left: false,
    right: false,
    gas: false,
    brake: false,
    drift: false,
    boost: false,
  });
  const [compactTopBar, setCompactTopBar] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 740
  );
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [ch01ResultStage, setCh01ResultStage] = useState<'dialogue' | 'standings'>('dialogue');
  const [promptVisible, setPromptVisible] = useState(false);
  const [promptRating, setPromptRating] = useState<number>(0);
  const darioPlateRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (gameMode === 'chapter01' && racePhase === 'finished') {
      setCh01ResultStage('dialogue');
      setPromptVisible(!hasSeenFeedbackPrompt());
      setPromptRating(0);
    }
  }, [gameMode, racePhase]);

  // Lightweight RAF loop for Dario Kade's floating 3D-projected nameplate (Chapter 1 only, zero React re-renders)
  useEffect(() => {
    if (sessionPhase !== 'race' || gameMode !== 'chapter01') return;
    let rafId = 0;
    const syncPlate = () => {
      const el = darioPlateRef.current;
      if (el) {
        if (darioNameplateState.visible && darioNameplateState.opacity > 0.02) {
          el.style.opacity = darioNameplateState.opacity.toFixed(3);
          el.style.transform = `translate3d(${darioNameplateState.xPct.toFixed(2)}vw, ${darioNameplateState.yPct.toFixed(2)}dvh, 0) translate(-50%, -100%)`;
          el.style.visibility = 'visible';
        } else {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
        }
      }
      rafId = window.requestAnimationFrame(syncPlate);
    };
    rafId = window.requestAnimationFrame(syncPlate);
    return () => window.cancelAnimationFrame(rafId);
  }, [sessionPhase, gameMode]);

  useEffect(() => {
    const onResize = () => {
      const compact = window.innerWidth <= 740;
      setCompactTopBar(compact);
      if (!compact) setMoreMenuOpen(false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const iosTiltNeedsTap =
    touchUiVisible && !tiltSteeringEnabled && needsIosOrientationPermission();

  const bindTouchControl = (key: TouchControlKey) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      tryLockLandscapeOrientation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if synthetic pointer event
      }
      setTouchPointerDown(e.pointerId, key);
      setPressedControls((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      setTouchPointerUp(e.pointerId);
      setPressedControls((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      setTouchPointerUp(e.pointerId);
      setPressedControls((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
    },
    onLostPointerCapture: (e: ReactPointerEvent<HTMLButtonElement>) => {
      setTouchPointerUp(e.pointerId);
      setPressedControls((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
    },
  });

  const handleToggleTilt = async () => {
    const next = !tiltSteeringEnabled;
    const ok = await setTiltSteeringEnabled(next);
    setTiltSteeringState(ok);
  };

  const countdownNumber = Math.min(3, Math.max(1, Math.ceil(countdownSec)));
  const speedRatio = Math.min(1, Math.max(0, speedKmh / 252));
  const arcOffset = ARC_CIRCUMFERENCE * (1 - speedRatio);
  const gear = computeDisplayGear(speedKmh, forwardSpeedKmh);
  const steerBarPct = Math.max(-1, Math.min(1, -steerVisual)) * 46;

  // Outside active race phase, only render the portrait Rotate-to-Landscape gate if needed
  if (sessionPhase !== 'race') {
    if (!isPortraitBlocked) return null;
    return (
      <div className="rotate-gate-overlay" role="dialog" aria-live="assertive">
        <div className="rotate-gate-card">
          <div className="rotate-phone-icon" aria-hidden="true">
            <div className="rotate-phone-body" />
          </div>
          <Wordmark size="sm" />
          <div className="rotate-gate-title">ROTATE TO LANDSCAPE</div>
          <p className="rotate-gate-sub">
            Turn your device sideways to race with tilt and pedal controls.
          </p>
        </div>
      </div>
    );
  }

  if (sessionPhase !== 'race') {
    if (!isPortraitBlocked) return null;
    return (
      <div className="rotate-gate-overlay" role="dialog" aria-live="assertive">
        <div className="rotate-gate-card">
          <div className="rotate-phone-icon" aria-hidden="true">
            <div className="rotate-phone-body" />
          </div>
          <Wordmark size="sm" />
          <div className="rotate-gate-title">ROTATE TO LANDSCAPE</div>
          <p className="rotate-gate-sub">
            Turn your device sideways to race with tilt and pedal controls.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`hud-root ${touchUiVisible ? 'touch-mode' : ''}`}>
      {/* Floating brass nameplate above Dario Kade's coupe (Chapter 1 only, <= 80m, below HUD z-index) */}
      {gameMode === 'chapter01' && (
        <div
          ref={darioPlateRef}
          className="dario-nameplate"
          aria-hidden="true"
        >
          <span className="dario-nameplate-label">{DARIO_KADE_TUNING.name}</span>
          <span className="dario-nameplate-line" />
        </div>
      )}

      {/* Mature 3-zone Motorsport Top Bar: [Minimap] [Broadcast Standings] [Vector Icon Controls] */}
      <div className="hud-top">
        <div className="hud-top-left">
          {racePhase !== 'menu' && <TrackMinimap />}
        </div>

        {racePhase !== 'menu' && (gameMode === 'race' || gameMode === 'chapter01') ? (
          <div className="hud-top-center">
            <div className="hud-race-panel">
              <div className="hud-race-stat">
                <span className="hud-race-label">POS</span>
                <span className="hud-race-value pos">
                  {formatOrdinal(position)}
                  <small>/{totalRacers}</small>
                </span>
              </div>
              <div className="hud-race-divider" />
              <div className="hud-race-stat">
                <span className="hud-race-label">LAP</span>
                <span className="hud-race-value mono">
                  {Math.min(lap, totalLaps)}/{totalLaps}
                </span>
              </div>
              <div className="hud-race-divider" />
              <div className="hud-race-stat">
                <span className="hud-race-label">TIME</span>
                <span className="hud-race-value mono">{formatLapTime(lapTimeSec)}</span>
              </div>
              <div className="hud-race-divider hide-narrow" />
              <div className="hud-race-stat hide-narrow">
                <span className="hud-race-label">BEST</span>
                <span className="hud-race-value mono best">{formatLapTime(bestLapSec)}</span>
              </div>
            </div>

            {gameMode === 'chapter01' &&
              !isPaused &&
              !isPortraitBlocked &&
              racePhase !== 'finished' && (
                <div className="chapter-obj-pill" aria-live="polite">
                  <span className="chapter-obj-kicker">CH 01 · FIRST LIGHT</span>
                  <span className="chapter-obj-goal">
                    {CHAPTER_01_FIRST_LIGHT.objectiveHud.toUpperCase()}
                  </span>
                  {darioGapSec !== null && (
                    <>
                      <span className="chapter-obj-sep" aria-hidden="true">·</span>
                      <span className="chapter-obj-gap">
                        DARIO {darioGapSec >= 0 ? `+${darioGapSec.toFixed(1)}s` : `${darioGapSec.toFixed(1)}s`}
                      </span>
                    </>
                  )}
                  {storySave.easierStoryRivals && (
                    <>
                      <span className="chapter-obj-sep" aria-hidden="true">·</span>
                      <span className="chapter-obj-easier">EASIER RIVALS</span>
                    </>
                  )}
                </div>
              )}
          </div>
        ) : (
          <div />
        )}

        <div className="hud-actions">
          {compactTopBar ? (
            <>
              <button
                type="button"
                className={`hud-pill ${moreMenuOpen ? 'active' : ''}`}
                onClick={() => setMoreMenuOpen((o) => !o)}
                aria-label="More Controls"
                aria-expanded={moreMenuOpen}
                title="More Controls"
              >
                <IconMore size={18} />
              </button>
              {racePhase !== 'menu' && racePhase !== 'finished' && (
                <button
                  type="button"
                  className="hud-pill hud-pause-btn"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    togglePause();
                  }}
                  aria-label={isPaused ? 'Resume' : 'Pause'}
                  title="Pause (Esc)"
                >
                  {isPaused ? <IconPlay size={15} /> : <IconPause size={15} />}
                </button>
              )}

              {moreMenuOpen && (
                <div className="hud-more-popover" role="menu">
                  <button
                    type="button"
                    className={`hud-more-item ${audioMuted ? '' : 'active'}`}
                    onClick={toggleAudioMuted}
                  >
                    {audioMuted ? <IconVolumeOff size={16} /> : <IconVolumeOn size={16} />}
                    <span>{audioMuted ? 'UNMUTE' : 'MUTE'}</span>
                  </button>
                  {racePhase !== 'menu' && racePhase !== 'finished' && (
                    <button
                      type="button"
                      className={`hud-more-item ${cameraMode === 'first' ? 'active' : ''}`}
                      onClick={() => {
                        toggleCameraMode();
                        setMoreMenuOpen(false);
                      }}
                    >
                      <IconCamera size={16} />
                      <span>CAM: {cameraMode === 'first' ? '1P' : '3P'}</span>
                    </button>
                  )}
                  {touchUiVisible && (
                    <button
                      type="button"
                      className={`hud-more-item ${tiltSteeringEnabled ? 'active' : ''}`}
                      onClick={() => {
                        handleToggleTilt();
                        setMoreMenuOpen(false);
                      }}
                    >
                      <IconTilt size={16} />
                      <span>{tiltSteeringEnabled ? 'TILT: ON' : 'TILT: OFF'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={`hud-more-item ${touchUiVisible ? 'active' : ''}`}
                    onClick={() => {
                      setTouchUiVisible(!touchUiVisible);
                      setMoreMenuOpen(false);
                    }}
                  >
                    <IconTouch size={16} />
                    <span>{touchUiVisible ? 'TOUCH: ON' : 'TOUCH: OFF'}</span>
                  </button>
                  {racePhase !== 'menu' && racePhase !== 'finished' && (
                    <button
                      type="button"
                      className="hud-more-item"
                      onClick={() => {
                        triggerReset();
                        setMoreMenuOpen(false);
                      }}
                    >
                      <IconReset size={16} />
                      <span>RESET</span>
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                className={`hud-pill ${audioMuted ? '' : 'active'}`}
                onClick={toggleAudioMuted}
                aria-label={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
                title={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
              >
                {audioMuted ? <IconVolumeOff size={16} /> : <IconVolumeOn size={16} />}
              </button>
              {racePhase !== 'menu' && racePhase !== 'finished' && (
                <button
                  type="button"
                  className={`hud-pill ${cameraMode === 'first' ? 'active' : ''}`}
                  onClick={toggleCameraMode}
                  aria-label="Toggle Camera View"
                  title="Toggle Camera (C)"
                >
                  <IconCamera size={16} />
                  <span className="pill-tag">{cameraMode === 'first' ? '1P' : '3P'}</span>
                </button>
              )}
              {touchUiVisible && (
                <button
                  type="button"
                  className={`hud-pill ${tiltSteeringEnabled ? 'active' : ''}`}
                  onClick={handleToggleTilt}
                  aria-label="Toggle Tilt Steering"
                  title="Toggle Tilt Steering"
                >
                  <IconTilt size={16} />
                  <span className="label-full">{tiltSteeringEnabled ? 'TILT' : 'PADS'}</span>
                </button>
              )}
              <button
                type="button"
                className={`hud-pill ${touchUiVisible ? 'active' : ''}`}
                onClick={() => setTouchUiVisible(!touchUiVisible)}
                aria-label="Toggle Touch Controls"
                title="Toggle Touch Controls"
              >
                <IconTouch size={16} />
                <span className="label-full">{touchUiVisible ? 'TOUCH' : 'KEYS'}</span>
              </button>
              {racePhase !== 'menu' && racePhase !== 'finished' && (
                <>
                  <button
                    type="button"
                    className="hud-pill hud-reset-btn"
                    onClick={triggerReset}
                    aria-label="Reset to Checkpoint"
                    title="Reset (R)"
                  >
                    <IconReset size={16} />
                    <span className="label-full">RESET</span>
                  </button>
                  <button
                    type="button"
                    className="hud-pill hud-pause-btn"
                    onClick={togglePause}
                    aria-label={isPaused ? 'Resume' : 'Pause'}
                    title="Pause (Esc)"
                  >
                    {isPaused ? <IconPlay size={15} /> : <IconPause size={15} />}
                    <span className="label-full">{isPaused ? 'RESUME' : 'PAUSE'}</span>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Full-screen landscape-only gate on mobile/touch devices */}
      {isPortraitBlocked && (
        <div className="rotate-gate-overlay" role="dialog" aria-live="assertive">
          <div className="rotate-gate-card">
            <div className="rotate-phone-icon" aria-hidden="true">
              <div className="rotate-phone-body" />
            </div>
            <Wordmark size="sm" />
            <div className="rotate-gate-title">ROTATE TO LANDSCAPE</div>
            <p className="rotate-gate-sub">
              Turn your device sideways to race with tilt and pedal controls.
            </p>
          </div>
        </div>
      )}

      {/* Center 3-2-1-GO countdown or wrong-way / stuck / checkpoint banners */}
      {racePhase === 'countdown' && !isPaused && !isPortraitBlocked ? (
        <div className="hud-countdown">
          <div className="hud-countdown-num">{countdownNumber}</div>
          <div className="hud-countdown-sub">GRID READY · {totalLaps} LAPS</div>
        </div>
      ) : racePhase === 'racing' && !isPaused && !isPortraitBlocked && autoResetCountdown > 0.2 ? (
        <div className="hud-banner">
          RECOVERING TO CHECKPOINT IN{' '}
          {Math.max(0, TUNING.reset.autoResetDelaySec - autoResetCountdown).toFixed(1)}S
        </div>
      ) : racePhase === 'racing' && !isPaused && !isPortraitBlocked && stuckCountdown > 0.45 ? (
        <div className="hud-banner warning">
          {isWrongWay ? 'WRONG WAY · STUCK' : 'STUCK'} — AUTO-RECOVER IN{' '}
          {Math.max(0, 3.0 - stuckCountdown).toFixed(1)}S
        </div>
      ) : racePhase === 'racing' && !isPaused && !isPortraitBlocked && isWrongWay ? (
        <div className="hud-banner warning">WRONG WAY — TURN AROUND</div>
      ) : (
        !isPaused &&
        !isPortraitBlocked &&
        racePhase !== 'menu' &&
        bannerText && (
          <div className={`hud-banner ${bannerText === 'GO!' ? 'go' : 'checkpoint'}`}>
            {bannerText}
          </div>
        )
      )}

      {/* Pause menu overlay */}
      {isPaused && !isPortraitBlocked && racePhase !== 'menu' && racePhase !== 'finished' && (
        <div className="results-backdrop">
          <div className="results-card pause-card">
            <div className="results-eyebrow">RACE PAUSED</div>
            <div className="wordmark-center-row">
              <Wordmark size="sm" />
            </div>
            <div className="pause-actions">
              <button type="button" className="results-restart-btn" onClick={togglePause}>
                RESUME
              </button>
              <button type="button" className="pause-secondary-btn" onClick={toggleCameraMode}>
                CAMERA: {cameraMode === 'first' ? 'FIRST PERSON (HOOD)' : 'THIRD PERSON (CHASE)'}
              </button>
              <div className="pause-setting-block">
                <span className="pause-setting-label">GRAPHICS QUALITY</span>
                <div className="quality-segmented">
                  {(['low', 'medium', 'high'] as QualityTier[]).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      className={`quality-seg-btn ${qualityTier === tier ? 'active' : ''}`}
                      onClick={() => setQualityTier(tier)}
                    >
                      {tier.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pause-setting-block">
                <div className="pause-setting-row">
                  <span className="pause-setting-label">MASTER VOLUME</span>
                  <span className="pause-setting-val">
                    {audioMuted ? 'MUTED' : `${Math.round(masterVolume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={masterVolume}
                  onChange={(e) => setMasterVolume(Number(e.target.value))}
                  className="volume-slider"
                  aria-label="Master Volume"
                />
              </div>
              <button
                type="button"
                className="pause-secondary-btn"
                onClick={toggleMusicEnabled}
              >
                MUSIC: {musicEnabled ? 'ON' : 'OFF'}
              </button>
              {touchUiVisible && (
                <button
                  type="button"
                  className="pause-secondary-btn"
                  onClick={handleToggleTilt}
                >
                  STEERING: {tiltSteeringEnabled ? 'TILT (GYRO)' : 'TOUCH PADS'}
                </button>
              )}
              {touchUiVisible && tiltSteeringEnabled && (
                <button
                  type="button"
                  className="pause-secondary-btn"
                  onClick={calibrateTiltSteering}
                >
                  CALIBRATE TILT CENTER
                </button>
              )}
              <button type="button" className="pause-secondary-btn" onClick={() => openFeedback()}>
                FEEDBACK
              </button>
              <button type="button" className="pause-secondary-btn" onClick={restartRace}>
                RESTART
              </button>
              <button type="button" className="pause-leave-btn" onClick={leaveRace}>
                QUIT TO MENU
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Title / Leave-Game screen */}
      {racePhase === 'menu' && !isPortraitBlocked && (
        <div className="results-backdrop">
          <div className="results-card pause-card">
            <div className="results-eyebrow">COASTAL SUNSET CIRCUIT</div>
            <div className="wordmark-center-row">
              <Wordmark size="sm" />
            </div>
            <p className="menu-subtitle">
              6-car race · 3 laps · Drift to charge nitro
            </p>
            <button type="button" className="results-restart-btn" onClick={restartRace}>
              START RACE
            </button>
          </div>
        </div>
      )}

      {/* Results screen overlay */}
      {racePhase === 'finished' && !isPortraitBlocked && gameMode === 'chapter01' && (
        ch01ResultStage === 'dialogue' ? (
          <NoirDialogueScene
            stamp="CASE 01 · PORT MARROW"
            clockTime="00:41"
            lines={
              chapter01Outcome === 'success'
                ? CHAPTER_01_FIRST_LIGHT.successLines
                : CHAPTER_01_FIRST_LIGHT.failureLines
            }
            driverName={storySave.driverName}
            onComplete={() => setCh01ResultStage('standings')}
          />
        ) : (
          <div className="noir-scene-backdrop" role="dialog" aria-label="Chapter 1 Standings">
            <div className="noir-letterbox-bar top">
              <span className="noir-stamp">CASE 01 · PORT MARROW</span>
              <span className="noir-clock">00:42</span>
            </div>

            <div className="noir-standings-stage">
              <div className="noir-standings-head">
                <div className="noir-titlecard-kicker">
                  {chapter01Outcome === 'success'
                    ? `${formatOrdinal(position).toUpperCase()} · FIRST LIGHT CLEARED`
                    : `${formatOrdinal(position).toUpperCase()} · OUTSIDE TOP 3`}
                </div>
                <div className="noir-brass-rule" aria-hidden="true" />
              </div>

              {chapter01Outcome === 'success' && (() => {
                const clue = getCase01Clue(CHAPTER_01_FIRST_LIGHT.rewardClueId);
                return (
                  <div className="noir-clue-strip">
                    <span className="pinboard-tag">EXHIBIT 02 LOGGED</span>
                    <span className="noir-clue-strip-title">
                      {clue?.title ?? "Dario's lap time"}
                    </span>
                    <span className="noir-clue-strip-sub">
                      {clue?.summary} · {CHAPTER_01_FIRST_LIGHT.unlocksChapterNotice}
                    </span>
                  </div>
                );
              })()}

              <div className="noir-standings-table">
                {standings.map((entry) => (
                  <div
                    key={entry.id}
                    className={`noir-standings-row ${entry.isPlayer ? 'player' : ''}`}
                  >
                    <span className="noir-standings-pos">{formatOrdinal(entry.position)}</span>
                    <span className="noir-standings-name">{entry.name}</span>
                    <span className="noir-standings-time">
                      {entry.finished
                        ? formatLapTime(entry.finishTimeSec)
                        : entry.gapMeters < 5
                          ? 'Finishing'
                          : `+${Math.round(entry.gapMeters)}m`}
                    </span>
                  </div>
                ))}
              </div>

              {/* Honest optional safety net after 2 consecutive Chapter 1 failures */}
              {chapter01Outcome === 'failure' &&
                (storySave.ch01ConsecutiveFails >= 2 || storySave.easierStoryRivals) && (
                  <div className="noir-easier-row">
                    <div className="noir-easier-copy">
                      <span className="noir-easier-title">EASIER RIVALS</span>
                      <span className="noir-easier-sub">
                        Lowers Chapter 1 rival pace by 3% (saved, your choice)
                      </span>
                    </div>
                    <button
                      type="button"
                      className={`noir-easier-toggle ${storySave.easierStoryRivals ? 'on' : ''}`}
                      onClick={toggleEasierStoryRivals}
                      aria-pressed={storySave.easierStoryRivals}
                    >
                      {storySave.easierStoryRivals ? 'ON' : 'OFF'}
                    </button>
                  </div>
                )}

              {/* One-time post-Chapter 1 feedback prompt (never shown again once dismissed or submitted) */}
              {promptVisible && (
                <div className="feedback-prompt-card" aria-label="Rate Chapter 1">
                  <div className="feedback-prompt-head">
                    <span className="feedback-prompt-title">HOW WAS THAT?</span>
                    <div className="feedback-rating-row compact" role="radiogroup" aria-label="Quick rating 1 to 5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          role="radio"
                          aria-checked={promptRating === n}
                          className={`feedback-rating-btn compact ${promptRating === n ? 'active' : ''}`}
                          onClick={() => setPromptRating(n)}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="feedback-prompt-actions">
                    <button
                      type="button"
                      className="feedback-prompt-more"
                      onClick={() => {
                        markFeedbackPromptSeen();
                        setPromptVisible(false);
                        openFeedback(promptRating || null);
                      }}
                    >
                      TELL US MORE
                    </button>
                    <button
                      type="button"
                      className="dossier-text-back"
                      onClick={() => {
                        markFeedbackPromptSeen();
                        setPromptVisible(false);
                        track('feedback_prompt_dismiss');
                      }}
                    >
                      NOT NOW
                    </button>
                  </div>
                </div>
              )}

              <div className="noir-standings-actions">
                {chapter01Outcome === 'success' ? (
                  <>
                    <button
                      type="button"
                      className="noir-primary-btn"
                      onClick={leaveToEvidenceBoard}
                    >
                      EVIDENCE BOARD
                    </button>
                    <button
                      type="button"
                      className="dossier-text-back"
                      onClick={leaveToStoryHub}
                    >
                      BACK TO HUB
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="noir-primary-btn"
                      onClick={restartRace}
                    >
                      RETRY
                    </button>
                    <button
                      type="button"
                      className="dossier-text-back"
                      onClick={leaveToStoryHub}
                    >
                      BACK TO HUB
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="noir-letterbox-bar bottom">
              <span className="noir-stamp">CHAPTER 1 · FIRST LIGHT</span>
              <span className="noir-stamp">
                {chapter01Outcome === 'success' ? 'TOP 3 SECURED' : 'NO PENALTY'}
              </span>
            </div>
          </div>
        )
      )}

      {racePhase === 'finished' && !isPortraitBlocked && gameMode !== 'chapter01' && (
        <div className="results-backdrop">
          <div className="results-card">
            <div className="results-eyebrow">RACE COMPLETE · {totalLaps} {totalLaps === 1 ? 'LAP' : 'LAPS'}</div>
            <div className="results-headline">
              {formatOrdinal(position).toUpperCase()} OF {totalRacers}
            </div>

            <div className="results-summary">
              <div className="results-summary-item">
                <span>TOTAL TIME</span>
                <strong>{formatLapTime(raceTimeSec)}</strong>
              </div>
              <div className="results-summary-item">
                <span>BEST LAP</span>
                <strong className="best">{formatLapTime(bestLapSec)}</strong>
              </div>
            </div>

            <div className="results-table">
              {standings.map((entry) => (
                <div
                  key={entry.id}
                  className={`results-row ${entry.isPlayer ? 'player' : ''}`}
                >
                  <span className="results-pos">{formatOrdinal(entry.position)}</span>
                  <span
                    className="results-swatch"
                    style={{ backgroundColor: entry.paintColor }}
                  />
                  <span className="results-name">
                    {entry.name}
                    {entry.personality !== 'player' && (
                      <em className="results-style">{entry.personality}</em>
                    )}
                  </span>
                  <span className="results-time">
                    {entry.finished
                      ? formatLapTime(entry.finishTimeSec)
                      : entry.gapMeters < 5
                        ? 'FINISHING'
                        : `+${Math.round(entry.gapMeters)}m`}
                  </span>
                </div>
              ))}
            </div>

            <div className="pause-actions">
              <button type="button" className="results-restart-btn" onClick={restartRace}>
                RACE AGAIN
              </button>
              <button type="button" className="pause-leave-btn" onClick={leaveRace}>
                QUIT TO MENU
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Motorsport Telemetry Pod:
          - Desktop: Radial Tachometer bottom-right
          - Mobile Touch: Compact side pod docked under top-left minimap (NEVER blocks the car or road!) */}
      {racePhase !== 'menu' && !isPortraitBlocked && (
        <div className={`hud-telemetry ${touchUiVisible ? 'with-touch' : ''}`}>
          {!touchUiVisible ? (
            <div className="tach-wrap">
              <svg viewBox="0 0 112 64" className="tach-svg" aria-hidden="true">
                <defs>
                  <linearGradient id="tachGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#ffb347" />
                    <stop offset="68%" stopColor="#ff5e3a" />
                    <stop offset="100%" stopColor={isBoosting ? '#38bdf8' : '#ff2a55'} />
                  </linearGradient>
                </defs>
                <path
                  d={`M 10 56 A ${ARC_R} ${ARC_R} 0 0 1 102 56`}
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />
                <path
                  d={`M 10 56 A ${ARC_R} ${ARC_R} 0 0 1 102 56`}
                  fill="none"
                  stroke="url(#tachGrad)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={ARC_CIRCUMFERENCE}
                  strokeDashoffset={arcOffset}
                />
              </svg>
              <div className="tach-readout">
                <span className={`tach-gear ${gear === 'R' ? 'rev' : ''}`}>{gear}</span>
                <span className="hud-speed-value">{Math.round(speedKmh)}</span>
                <span className="hud-speed-unit">KM/H</span>
              </div>
            </div>
          ) : (
            <div className="compact-speed-row">
              <span className="hud-speed-value">{Math.round(speedKmh)}</span>
              <div className="compact-speed-meta">
                <span className={`tach-gear inline ${gear === 'R' ? 'rev' : ''}`}>{gear}</span>
                <span className="hud-speed-unit">KM/H</span>
              </div>
            </div>
          )}

          <div className="hud-boost-block">
            <div className="hud-boost-header">
              <span className="hud-boost-label">
                {isBoosting ? 'NITRO' : isDrifting ? 'CHARGE' : 'NITRO'}
              </span>
              <span className="hud-boost-pct">{Math.round(boost)}%</span>
            </div>
            <div className="hud-boost-track">
              <div
                className={`hud-boost-fill ${isBoosting ? 'boosting' : isDrifting ? 'charging' : ''}`}
                style={{ width: `${Math.max(0, Math.min(100, boost))}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* F3 Debug Performance + Per-Car Lap Times Overlay */}
      {showFps && (
        <div className="fps-debug-badge" aria-live="off">
          <div className="fps-debug-row">
            <span>{fps} FPS</span>
            <span>DC {drawCalls}</span>
            <span>{qualityTier.toUpperCase()}</span>
            <span>DPR {activeDpr.toFixed(2)}</span>
          </div>
          {gameMode !== 'prologue' && (
            <div className="fps-lap-table">
              <div className="fps-lap-row head">
                <span>CAR</span>
                <span>LAST</span>
                <span>BEST</span>
              </div>
              {getLapTimes().map((entry) => (
                <div
                  key={entry.id}
                  className={`fps-lap-row ${entry.isPlayer ? 'player' : ''}`}
                >
                  <span>{entry.name}</span>
                  <span>{formatLapTime(entry.lastLapSec)}</span>
                  <span>{formatLapTime(entry.bestLapSec)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Desktop controls hint */}
      {!touchUiVisible && racePhase !== 'finished' && racePhase !== 'menu' && !isPaused && (
        <div className="hud-hint">
          <span>WASD</span> Drive · <span>Space</span> Drift · <span>Shift</span> Nitro ·{' '}
          <span>C</span> Camera · <span>R</span> Reset · <span>Esc</span> Pause · <span>F3</span> FPS
        </div>
      )}

      {/* Mobile multi-touch controls (landscape-only): left thumb tilt gauge or pads, right thumb pedals */}
      {touchUiVisible &&
        !isPortraitBlocked &&
        !prologueEvidenceOpen &&
        racePhase !== 'finished' &&
        racePhase !== 'menu' &&
        !isPaused && (
          <div className="touch-layer">
            <div className="touch-left-cluster">
              {iosTiltNeedsTap && (
                <button
                  type="button"
                  className="tilt-enable-pill"
                  onClick={handleToggleTilt}
                >
                  <IconTilt size={14} />
                  <span>ENABLE TILT</span>
                </button>
              )}
              {tiltSteeringEnabled ? (
                <div className="tilt-hud-widget">
                  <div className="tilt-bar-track">
                    <div className="tilt-deadzone-mark" />
                    <div
                      className="tilt-bar-thumb"
                      style={{ left: `calc(50% + ${steerBarPct}%)` }}
                    />
                  </div>
                  <button
                    type="button"
                    className="tilt-calibrate-btn"
                    onClick={calibrateTiltSteering}
                    aria-label="Calibrate Tilt Center"
                  >
                    <IconRecenter size={13} />
                    <span>RECENTER</span>
                  </button>
                </div>
              ) : (
                <div className="touch-steer-group">
                  <button
                    type="button"
                    className={`touch-btn touch-steer ${pressedControls.left ? 'lit' : ''}`}
                    aria-label="Steer Left"
                    {...bindTouchControl('left')}
                  >
                    <IconChevronLeft />
                  </button>
                  <button
                    type="button"
                    className={`touch-btn touch-steer ${pressedControls.right ? 'lit' : ''}`}
                    aria-label="Steer Right"
                    {...bindTouchControl('right')}
                  >
                    <IconChevronRight />
                  </button>
                </div>
              )}
            </div>

            <div className="touch-right-cluster">
              <div className="touch-aux-row">
                <button
                  type="button"
                  className={`touch-btn touch-aux touch-drift ${pressedControls.drift || isDrifting ? 'lit' : ''}`}
                  aria-label="Drift"
                  {...bindTouchControl('drift')}
                >
                  DRIFT
                </button>
                <button
                  type="button"
                  className={`touch-btn touch-aux touch-boost ${pressedControls.boost || isBoosting ? 'lit' : ''}`}
                  aria-label="Boost"
                  {...bindTouchControl('boost')}
                >
                  NITRO
                </button>
              </div>

              <div className="touch-pedal-row">
                <button
                  type="button"
                  className={`touch-btn touch-pedal touch-brake ${pressedControls.brake ? 'lit-brake' : ''}`}
                  aria-label="Brake or Reverse"
                  {...bindTouchControl('brake')}
                >
                  <span className="pedal-ribs" aria-hidden="true" />
                  <span className="pedal-label">BRAKE</span>
                  <span className="pedal-sub">REV</span>
                </button>
                <button
                  type="button"
                  className={`touch-btn touch-pedal touch-gas ${pressedControls.gas ? 'lit-gas' : ''}`}
                  aria-label="Gas"
                  {...bindTouchControl('gas')}
                >
                  <span className="pedal-ribs" aria-hidden="true" />
                  <span className="pedal-label">GAS</span>
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
}
