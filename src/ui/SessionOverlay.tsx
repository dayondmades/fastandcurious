import { useEffect, useMemo, useState } from 'react';
import {
  HERO_CAR_NAME,
  PLAYER_PAINT_SWATCHES,
  getHeroCarStats,
} from '../game/brand';
import {
  DEFAULT_DRIVER_NAME,
  MAX_DRIVER_NAME_LEN,
  hasStorySave,
  sanitizeDriverNameInput,
} from '../story/storySave';
import { track } from '../analytics/analytics';
import { Wordmark } from './Wordmark';
import { useGameStore, type QualityTier } from '../game/store';
import { soundEngine } from '../audio';
import { tryLockLandscapeOrientation } from '../car/input';
import { IconLock, IconSettings, IconVolumeOff, IconVolumeOn } from './HudIcons';
import {
  CaseFilesScreen,
  ChapterBriefingScreen,
  EvidenceBoardScreen,
  QuickRaceScreen,
  StoryHubScreen,
} from './StoryScreens';

interface SessionOverlayProps {
  onLaunchMode: (mode: 'prologue' | 'chapter01' | 'race') => void;
  onConfirmDriverName: (name: string) => void;
}

type MainMenuActionId = 'story' | 'quick_race' | 'garage' | 'settings' | 'feedback';
const MAIN_MENU_NAV_IDS: MainMenuActionId[] = [
  'story',
  'quick_race',
  'garage',
  'settings',
  'feedback',
];

export function SessionOverlay({
  onLaunchMode,
  onConfirmDriverName,
}: SessionOverlayProps) {
  const sessionPhase = useGameStore((s) => s.sessionPhase);
  const menuScreen = useGameStore((s) => s.menuScreen);
  const setMenuScreen = useGameStore((s) => s.setMenuScreen);
  const openGarage = useGameStore((s) => s.openGarage);
  const garageReturnScreen = useGameStore((s) => s.garageReturnScreen);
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
  const feedbackOpen = useGameStore((s) => s.feedbackOpen);
  const openFeedback = useGameStore((s) => s.openFeedback);
  const openNamePrompt = useGameStore((s) => s.openNamePrompt);
  const closeNamePrompt = useGameStore((s) => s.closeNamePrompt);
  const resetStoryProgress = useGameStore((s) => s.resetStoryProgress);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmNewGameOpen, setConfirmNewGameOpen] = useState(false);
  const [driverNameInput, setDriverNameInput] = useState(DEFAULT_DRIVER_NAME);
  const [focusedMenuIdx, setFocusedMenuIdx] = useState(0);
  const stats = useMemo(() => getHeroCarStats(), []);
  const saveExists = hasStorySave(storySave);

  const skipToMainMenu = () => {
    markIntroSeen();
    setMenuScreen('main');
    setSessionPhase('showcase');
  };

  const handleIntroTapOrKey = () => {
    tryLockLandscapeOrientation();
    const st = useGameStore.getState();
    if (!st.audioUnlocked) {
      soundEngine.unlock();
      setAudioUnlocked(true);
      if (st.introSeenInSession) {
        setMenuScreen('main');
        setSessionPhase('showcase');
        return;
      }
      soundEngine.playIntroRumble();
      return;
    }
    skipToMainMenu();
  };

  const handleSelectStory = () => {
    tryLockLandscapeOrientation();
    soundEngine.unlock();
    setAudioUnlocked(true);
    track('mode_select', { mode: 'story' });
    const st = useGameStore.getState();
    if (!st.storySave.driverName) {
      openNamePrompt();
      return;
    }
    if (!st.storySave.prologueCompleted) {
      onLaunchMode('prologue');
      return;
    }
    setMenuScreen('story_hub');
  };

  const handleSelectQuickRace = () => {
    tryLockLandscapeOrientation();
    soundEngine.unlock();
    setAudioUnlocked(true);
    track('mode_select', { mode: 'quick_race' });
    setMenuScreen('quick_race');
  };

  const handleSelectGarage = () => {
    tryLockLandscapeOrientation();
    soundEngine.unlock();
    setAudioUnlocked(true);
    track('mode_select', { mode: 'garage' });
    openGarage('main');
  };

  const handleMainMenuAction = (id: MainMenuActionId) => {
    if (id === 'story') handleSelectStory();
    else if (id === 'quick_race') handleSelectQuickRace();
    else if (id === 'garage') handleSelectGarage();
    else if (id === 'settings') setSettingsOpen(true);
    else if (id === 'feedback') openFeedback();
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
        skipToMainMenu();
      }, 4000);
    }

    return () => {
      window.removeEventListener('keydown', onKey);
      if (timer !== undefined) window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionPhase, audioUnlocked, isPortraitBlocked]);

  // Keyboard navigation (ArrowUp / ArrowDown + Enter) on Main Menu
  useEffect(() => {
    if (
      sessionPhase !== 'showcase' ||
      menuScreen !== 'main' ||
      settingsOpen ||
      showNamePrompt ||
      confirmNewGameOpen ||
      feedbackOpen ||
      isPortraitBlocked
    ) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        setFocusedMenuIdx((i) => (i + 1) % MAIN_MENU_NAV_IDS.length);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        setFocusedMenuIdx((i) => (i - 1 + MAIN_MENU_NAV_IDS.length) % MAIN_MENU_NAV_IDS.length);
      } else if (e.code === 'Enter') {
        e.preventDefault();
        handleMainMenuAction(MAIN_MENU_NAV_IDS[focusedMenuIdx]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sessionPhase,
    menuScreen,
    settingsOpen,
    showNamePrompt,
    confirmNewGameOpen,
    feedbackOpen,
    isPortraitBlocked,
    focusedMenuIdx,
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

  // --- NON-RACE MENU / GARAGE / STORY SCREENS ---
  if (sessionPhase !== 'showcase') return null;

  const activeSwatch =
    PLAYER_PAINT_SWATCHES.find((sw) => sw.hex.toLowerCase() === playerPaint.toLowerCase()) ??
    PLAYER_PAINT_SWATCHES[0];

  return (
    <div className="showcase-overlay">
      {/* MAIN MENU */}
      {menuScreen === 'main' && (
        <div className="main-menu-shell">
          <div className="showcase-top">
            <div className="showcase-brand">
              <Wordmark size="md" />
              <div className="showcase-car-name">
                PORT MARROW · {HERO_CAR_NAME}
              </div>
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

          <div className="main-menu-dock">
            <nav className="main-menu-list" aria-label="Main Menu">
              <div className="main-menu-story-row">
                <button
                  type="button"
                  className={`main-menu-btn primary ${focusedMenuIdx === 0 ? 'focused' : ''}`}
                  onMouseEnter={() => setFocusedMenuIdx(0)}
                  onClick={handleSelectStory}
                >
                  <span className="main-menu-btn-label">
                    {saveExists ? 'STORY · CONTINUE' : 'START STORY'}
                  </span>
                  <span className="main-menu-btn-sub">
                    {saveExists
                      ? `CASE 01 · ${(storySave.driverName ?? 'DRIVER').toUpperCase()}`
                      : 'CASE 01 · HARBOUR LIGHTS'}
                  </span>
                </button>
                {saveExists && (
                  <button
                    type="button"
                    className="main-menu-new-game-btn"
                    onClick={() => setConfirmNewGameOpen(true)}
                  >
                    NEW GAME
                  </button>
                )}
              </div>

              <button
                type="button"
                className={`main-menu-btn ${focusedMenuIdx === 1 ? 'focused' : ''}`}
                onMouseEnter={() => setFocusedMenuIdx(1)}
                onClick={handleSelectQuickRace}
              >
                <span className="main-menu-btn-label">QUICK RACE</span>
                <span className="main-menu-btn-sub">SUNSET CIRCUIT</span>
              </button>

              <button
                type="button"
                className={`main-menu-btn ${focusedMenuIdx === 2 ? 'focused' : ''}`}
                onMouseEnter={() => setFocusedMenuIdx(2)}
                onClick={handleSelectGarage}
              >
                <span className="main-menu-btn-label">GARAGE</span>
                <span className="main-menu-btn-sub">PAINT &amp; SPECS</span>
              </button>

              <button
                type="button"
                className={`main-menu-btn ${focusedMenuIdx === 3 ? 'focused' : ''}`}
                onMouseEnter={() => setFocusedMenuIdx(3)}
                onClick={() => setSettingsOpen(true)}
              >
                <span className="main-menu-btn-label">SETTINGS</span>
                <span className="main-menu-btn-sub">QUALITY · AUDIO · PRIVACY</span>
              </button>

              <button
                type="button"
                className={`main-menu-btn secondary-compact ${focusedMenuIdx === 4 ? 'focused' : ''}`}
                onMouseEnter={() => setFocusedMenuIdx(4)}
                onClick={() => openFeedback()}
              >
                <span className="main-menu-btn-label">FEEDBACK</span>
                <span className="main-menu-btn-sub">REPORT · IDEAS</span>
              </button>

              <button
                type="button"
                className="main-menu-btn disabled"
                disabled
                aria-disabled="true"
              >
                <span className="main-menu-btn-label">
                  <IconLock size={13} />
                  <span>TIME TRIAL</span>
                </span>
                <span className="main-menu-btn-sub">COMING SOON</span>
              </button>
            </nav>

            <div className="main-menu-hint">↑↓ SELECT · ENTER CONFIRM · DRAG CAR TO ROTATE</div>
          </div>
        </div>
      )}

      {/* GARAGE (Existing Car Showcase: Paint Swatches + Stats + Drag to Rotate) */}
      {menuScreen === 'garage' && (
        <>
          <div className="showcase-top">
            <div className="showcase-brand">
              <Wordmark size="md" />
              <div className="showcase-car-name">GARAGE · {HERO_CAR_NAME}</div>
            </div>

            <div className="showcase-top-actions">
              <button
                type="button"
                className="hud-pill"
                onClick={() => setMenuScreen(garageReturnScreen)}
              >
                BACK
              </button>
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
            </div>
          </div>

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
                onClick={() => setMenuScreen(garageReturnScreen)}
              >
                DONE
              </button>
            </div>
          </div>
        </>
      )}

      {/* QUICK RACE SETUP */}
      {menuScreen === 'quick_race' && <QuickRaceScreen onLaunchMode={onLaunchMode} />}

      {/* STORY HUB */}
      {menuScreen === 'story_hub' && <StoryHubScreen onLaunchMode={onLaunchMode} />}

      {/* CASE FILES */}
      {menuScreen === 'case_files' && <CaseFilesScreen onLaunchMode={onLaunchMode} />}

      {/* EVIDENCE BOARD */}
      {menuScreen === 'evidence_board' && <EvidenceBoardScreen />}

      {/* CHAPTER 1 BRIEFING */}
      {menuScreen === 'chapter_briefing' && (
        <ChapterBriefingScreen onLaunchMode={onLaunchMode} />
      )}

      {/* NEW GAME Confirmation Modal (resets story progress only) */}
      {confirmNewGameOpen && (
        <div
          className="results-backdrop"
          role="dialog"
          aria-label="Confirm New Game"
          onClick={() => setConfirmNewGameOpen(false)}
        >
          <div
            className="results-card pause-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="results-eyebrow">STORY PROGRESS</div>
            <div className="results-headline name-prompt-title">START NEW GAME?</div>
            <p className="controls-hint-copy">
              This clears your Driver name, completed chapters, and Evidence Board. Paint, audio,
              and Quick Race settings stay saved.
            </p>
            <div className="pause-actions">
              <button
                type="button"
                className="pause-leave-btn"
                onClick={() => {
                  resetStoryProgress();
                  setDriverNameInput(DEFAULT_DRIVER_NAME);
                  setConfirmNewGameOpen(false);
                  openNamePrompt();
                }}
              >
                CONFIRM NEW GAME
              </button>
              <button
                type="button"
                className="pause-secondary-btn"
                onClick={() => setConfirmNewGameOpen(false)}
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
      )}

      {/* First-run "Who's driving?" modal */}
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

      {/* Settings Modal */}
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
                Camera · R Reset · Esc Pause · Enter Confirm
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
                    Clear Driver name and story progress? Paint and audio settings stay saved.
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
