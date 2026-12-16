import { useEffect, useMemo, useState } from 'react';
import {
  HERO_CAR_NAME,
  PLAYER_PAINT_SWATCHES,
  getHeroCarStats,
} from '../game/brand';
import {
  DEFAULT_DRIVER_NAME,
  MAX_DRIVER_NAME_LEN,
  sanitizeDriverNameInput,
} from '../story/storySave';
import { Wordmark } from './Wordmark';
import { useGameStore, type QualityTier } from '../game/store';
import { soundEngine } from '../audio';
import { tryLockLandscapeOrientation } from '../car/input';
import { IconSettings, IconVolumeOff, IconVolumeOn } from './HudIcons';

interface SessionOverlayProps {
  onStartRaceWithFade: () => void;
  onConfirmDriverName: (name: string) => void;
}

export function SessionOverlay({
  onStartRaceWithFade,
  onConfirmDriverName,
}: SessionOverlayProps) {
  const sessionPhase = useGameStore((s) => s.sessionPhase);
  const audioUnlocked = useGameStore((s) => s.audioUnlocked);
  const setAudioUnlocked = useGameStore((s) => s.setAudioUnlocked);
  const setSessionPhase = useGameStore((s) => s.setSessionPhase);
  const markIntroSeen = useGameStore((s) => s.markIntroSeen);
  const playerPaint = useGameStore((s) => s.playerPaint);
  const setPlayerPaint = useGameStore((s) => s.setPlayerPaint);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const toggleAudioMuted = useGameStore((s) => s.toggleAudioMuted);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const setMasterVolume = useGameStore((s) => s.setMasterVolume);
  const musicEnabled = useGameStore((s) => s.musicEnabled);
  const toggleMusicEnabled = useGameStore((s) => s.toggleMusicEnabled);
  const analyticsEnabled = useGameStore((s) => s.analyticsEnabled);
  const toggleAnalyticsEnabled = useGameStore((s) => s.toggleAnalyticsEnabled);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const setQualityTier = useGameStore((s) => s.setQualityTier);
  const isPortraitBlocked = useGameStore((s) => s.isPortraitBlocked);
  const storySave = useGameStore((s) => s.storySave);
  const showNamePrompt = useGameStore((s) => s.showNamePrompt);
  const closeNamePrompt = useGameStore((s) => s.closeNamePrompt);
  const resetStoryProgress = useGameStore((s) => s.resetStoryProgress);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [driverNameInput, setDriverNameInput] = useState(DEFAULT_DRIVER_NAME);
  const stats = useMemo(() => getHeroCarStats(), []);

  const skipToShowcase = () => {
    markIntroSeen();
    setSessionPhase('showcase');
  };

  const handleIntroTapOrKey = () => {
    tryLockLandscapeOrientation();
    const st = useGameStore.getState();
    if (!st.audioUnlocked) {
      soundEngine.unlock();
      setAudioUnlocked(true);
      // If intro was already seen this session (e.g. page refresh), go straight to Car Showcase with music playing
      if (st.introSeenInSession) {
        setSessionPhase('showcase');
        return;
      }
      soundEngine.playIntroRumble();
      return;
    }
    // Second tap/key (or any tap once intro is rolling) skips immediately
    skipToShowcase();
  };

  // Intro 4-second auto-advance once unlocked, plus any-key skip
  useEffect(() => {
    if (sessionPhase !== 'intro' || isPortraitBlocked) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      e.preventDefault();
      handleIntroTapOrKey();
    };
    window.addEventListener('keydown', onKey);

    let timer: number | undefined;
    if (audioUnlocked) {
      timer = window.setTimeout(() => {
        skipToShowcase();
      }, 4000);
    }

    return () => {
      window.removeEventListener('keydown', onKey);
      if (timer !== undefined) window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionPhase, audioUnlocked, isPortraitBlocked]);

  // Desktop Enter key starts the game from Showcase (when modals are closed)
  useEffect(() => {
    if (sessionPhase !== 'showcase' || settingsOpen || showNamePrompt || isPortraitBlocked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter') {
        e.preventDefault();
        soundEngine.unlock();
        setAudioUnlocked(true);
        onStartRaceWithFade();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    sessionPhase,
    settingsOpen,
    showNamePrompt,
    isPortraitBlocked,
    onStartRaceWithFade,
    setAudioUnlocked,
  ]);

  if (isPortraitBlocked) return null;

  // --- INTRO PHASE ---
  if (sessionPhase === 'intro') {
    return (
      <div
        className={`intro-overlay ${audioUnlocked ? 'playing' : 'gate'}`}
        onClick={handleIntroTapOrKey}
        role="button"
        tabIndex={0}
        aria-label={audioUnlocked ? 'Skip intro' : 'Tap to start'}
      >
        {!audioUnlocked ? (
          <div className="intro-gate-card">
            <div className="loading-kicker">SUNSET CIRCUIT</div>
            <Wordmark size="lg" animated />
            <div className="intro-tap-prompt">TAP OR PRESS ANY KEY TO START</div>
          </div>
        ) : (
          <>
            <div className="intro-cinematic-title">
              <div className="loading-kicker">SUNSET CIRCUIT</div>
              <Wordmark size="lg" animated />
            </div>
            <div className="intro-skip-hint">TAP OR PRESS ANY KEY TO SKIP</div>
          </>
        )}
      </div>
    );
  }

  // --- CAR SHOWCASE PHASE ---
  if (sessionPhase !== 'showcase') return null;

  const activeSwatch =
    PLAYER_PAINT_SWATCHES.find((sw) => sw.hex.toLowerCase() === playerPaint.toLowerCase()) ??
    PLAYER_PAINT_SWATCHES[0];

  return (
    <div className="showcase-overlay">
      {/* Top Bar: Title & Car Name (left) + Mute & Settings (right) */}
      <div className="showcase-top">
        <div className="showcase-brand">
          <Wordmark size="md" />
          <div className="showcase-car-name">{HERO_CAR_NAME}</div>
        </div>

        <div className="showcase-top-actions">
          <button
            type="button"
            className={`hud-pill ${audioMuted ? '' : 'active'}`}
            onClick={() => {
              soundEngine.unlock();
              setAudioUnlocked(true);
              toggleAudioMuted();
            }}
            aria-label={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {audioMuted ? <IconVolumeOff size={16} /> : <IconVolumeOn size={16} />}
          </button>
          <button
            type="button"
            className="hud-pill"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
          >
            <IconSettings size={16} />
            <span className="label-full">SETTINGS</span>
          </button>
        </div>
      </div>

      {/* Bottom Dock: Tuning-derived Stat Bars (left) + Drag Hint (center) + Paint Swatches & START GAME (right) */}
      <div className="showcase-bottom">
        <div className="showcase-stats-card">
          {stats.map((st) => (
            <div key={st.label} className="stat-row">
              <div className="stat-row-head">
                <span className="stat-label">{st.label}</span>
                <span className="stat-val">{st.display}</span>
              </div>
              <div className="stat-track">
                <div className="stat-fill" style={{ width: `${st.valuePct}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="showcase-drag-hint">DRAG TO ROTATE</div>

        <div className="showcase-right-dock">
          <div className="swatch-card">
            <div className="swatch-header">
              <span className="stat-label">PAINT</span>
              <span className="swatch-name">{activeSwatch.name}</span>
            </div>
            <div className="swatch-row">
              {PLAYER_PAINT_SWATCHES.map((sw) => {
                const selected = sw.hex.toLowerCase() === playerPaint.toLowerCase();
                return (
                  <button
                    key={sw.id}
                    type="button"
                    className={`swatch-btn ${selected ? 'selected' : ''}`}
                    style={{ backgroundColor: sw.hex }}
                    onClick={() => setPlayerPaint(sw.hex)}
                    aria-label={`Paint ${sw.name}`}
                    title={sw.name}
                  />
                );
              })}
            </div>
          </div>

          <button
            type="button"
            className="start-game-btn"
            onClick={() => {
              tryLockLandscapeOrientation();
              soundEngine.unlock();
              setAudioUnlocked(true);
              onStartRaceWithFade();
            }}
          >
            {storySave.driverName ? 'CONTINUE' : 'START GAME'}
          </button>
        </div>
      </div>

      {/* First-run "Who's driving?" modal (letters, numbers, spaces, max 16 chars, default "Driver") */}
      {showNamePrompt && (
        <div className="results-backdrop" role="dialog" aria-label="Who's driving?">
          <form
            className="results-card pause-card name-prompt-card"
            onSubmit={(e) => {
              e.preventDefault();
              tryLockLandscapeOrientation();
              soundEngine.unlock();
              setAudioUnlocked(true);
              onConfirmDriverName(driverNameInput);
            }}
          >
            <div className="wordmark-center-row">
              <Wordmark size="sm" />
            </div>
            <div className="results-eyebrow">PORT MARROW · DUSK</div>
            <div className="results-headline name-prompt-title">WHO&apos;S DRIVING?</div>
            <div className="name-input-wrap">
              <input
                type="text"
                className="name-input"
                value={driverNameInput}
                maxLength={MAX_DRIVER_NAME_LEN}
                placeholder={DEFAULT_DRIVER_NAME}
                autoFocus
                onChange={(e) => setDriverNameInput(sanitizeDriverNameInput(e.target.value))}
                aria-label="Driver name"
              />
              <span className="name-char-count">
                {driverNameInput.length}/{MAX_DRIVER_NAME_LEN}
              </span>
            </div>
            <button type="submit" className="start-game-btn">
              CONFIRM DRIVER
            </button>
            <button
              type="button"
              className="pause-secondary-btn"
              onClick={closeNamePrompt}
            >
              BACK
            </button>
          </form>
        </div>
      )}

      {/* Settings Modal (Quality, Sound, Controls Hints, Reset Story Progress) */}
      {settingsOpen && (
        <div
          className="results-backdrop"
          onClick={() => {
            setConfirmResetOpen(false);
            setSettingsOpen(false);
          }}
        >
          <div
            className="results-card pause-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="wordmark-center-row">
              <Wordmark size="sm" />
            </div>
            <div className="results-headline">SETTINGS</div>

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

            <button
              type="button"
              className="pause-secondary-btn"
              onClick={toggleAnalyticsEnabled}
              aria-pressed={analyticsEnabled}
            >
              ANALYTICS: {analyticsEnabled ? 'ON' : 'OFF'}
            </button>

            <div className="pause-setting-block">
              <span className="pause-setting-label">CONTROLS</span>
              <p className="controls-hint-copy">
                <strong>Desktop:</strong> WASD / Arrows Drive · Space Drift · Shift Nitro · C
                Camera · R Reset · Esc Pause · Enter Start
              </p>
              <p className="controls-hint-copy">
                <strong>Mobile (Landscape):</strong> Tilt or ◀ ▶ Steer · GAS / BRAKE pedals ·
                DRIFT / NITRO buttons
              </p>
            </div>

            <div className="pause-setting-block">
              <span className="pause-setting-label">STORY PROGRESS</span>
              {!confirmResetOpen ? (
                <button
                  type="button"
                  className="pause-leave-btn"
                  onClick={() => setConfirmResetOpen(true)}
                >
                  RESET STORY PROGRESS
                </button>
              ) : (
                <div className="reset-confirm-box">
                  <p className="controls-hint-copy">
                    Clear Driver name and prologue progress? Paint and audio settings stay saved.
                  </p>
                  <div className="reset-confirm-row">
                    <button
                      type="button"
                      className="pause-leave-btn"
                      onClick={() => {
                        resetStoryProgress();
                        setDriverNameInput(DEFAULT_DRIVER_NAME);
                        setConfirmResetOpen(false);
                      }}
                    >
                      CONFIRM RESET
                    </button>
                    <button
                      type="button"
                      className="pause-secondary-btn"
                      onClick={() => setConfirmResetOpen(false)}
                    >
                      CANCEL
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              className="results-restart-btn"
              onClick={() => {
                setConfirmResetOpen(false);
                setSettingsOpen(false);
              }}
            >
              DONE
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
