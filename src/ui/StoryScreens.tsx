import { useGameStore } from '../game/store';
import { CASE_01 } from '../story/cases/case01/case01';
import { CASE01_CLUES } from '../story/cases/case01/clues';
import { CHAPTER_01_FIRST_LIGHT } from '../story/cases/case01/chapter01';
import { formatDialogueText } from '../story/cases/case01/prologue';
import { getChapterStatus, getNextMissionChapter } from '../story/storySave';
import { track } from '../analytics/analytics';
import {
  QUICK_RACE_DIFFICULTY_MULTIPLIER,
  type QuickRaceDifficulty,
  type QuickRaceLaps,
  type QuickRaceRivals,
} from '../game/quickRace';
import { Wordmark } from './Wordmark';
import { IconKey, IconLock, IconRadio } from './HudIcons';

interface StoryScreensProps {
  onLaunchMode: (mode: 'prologue' | 'chapter01' | 'race') => void;
}

export function QuickRaceScreen({ onLaunchMode }: StoryScreensProps) {
  const settings = useGameStore((s) => s.quickRaceSettings);
  const updateQuickRaceSettings = useGameStore((s) => s.updateQuickRaceSettings);
  const setMenuScreen = useGameStore((s) => s.setMenuScreen);

  const lapOptions: QuickRaceLaps[] = [1, 3, 5];
  const rivalOptions: QuickRaceRivals[] = [3, 5];
  const diffOptions: QuickRaceDifficulty[] = ['rookie', 'pro', 'elite'];

  return (
    <div className="menu-panel-overlay">
      <div className="menu-panel-card quick-race-card">
        <div className="menu-panel-top">
          <div>
            <div className="results-eyebrow">STANDALONE RACE · NO STORY IMPACT</div>
            <div className="menu-panel-title">QUICK RACE</div>
          </div>
          <button
            type="button"
            className="hud-pill"
            onClick={() => setMenuScreen('main')}
          >
            BACK
          </button>
        </div>

        <div className="qr-grid">
          <div className="pause-setting-block">
            <span className="pause-setting-label">TRACK</span>
            <div className="qr-track-pill">SUNSET CIRCUIT · PORT MARROW COAST</div>
          </div>

          <div className="pause-setting-block">
            <span className="pause-setting-label">LAPS</span>
            <div className="quality-segmented">
              {lapOptions.map((laps) => (
                <button
                  key={laps}
                  type="button"
                  className={`quality-seg-btn ${settings.laps === laps ? 'active' : ''}`}
                  onClick={() => updateQuickRaceSettings({ laps })}
                >
                  {laps} {laps === 1 ? 'LAP' : 'LAPS'}
                </button>
              ))}
            </div>
          </div>

          <div className="pause-setting-block">
            <span className="pause-setting-label">RIVALS</span>
            <div className="quality-segmented">
              {rivalOptions.map((rivals) => (
                <button
                  key={rivals}
                  type="button"
                  className={`quality-seg-btn ${settings.rivals === rivals ? 'active' : ''}`}
                  onClick={() => updateQuickRaceSettings({ rivals })}
                >
                  {rivals} RIVALS ({rivals + 1} CARS)
                </button>
              ))}
            </div>
          </div>

          <div className="pause-setting-block">
            <div className="pause-setting-row">
              <span className="pause-setting-label">DIFFICULTY</span>
              <span className="pause-setting-val">
                AI {Math.round(QUICK_RACE_DIFFICULTY_MULTIPLIER[settings.difficulty] * 100)}%
              </span>
            </div>
            <div className="quality-segmented">
              {diffOptions.map((difficulty) => (
                <button
                  key={difficulty}
                  type="button"
                  className={`quality-seg-btn ${settings.difficulty === difficulty ? 'active' : ''}`}
                  onClick={() => updateQuickRaceSettings({ difficulty })}
                >
                  {difficulty.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="menu-panel-footer">
          <button
            type="button"
            className="start-game-btn"
            onClick={() => onLaunchMode('race')}
          >
            START RACE
          </button>
        </div>
      </div>
    </div>
  );
}

export function StoryHubScreen({ onLaunchMode }: StoryScreensProps) {
  const storySave = useGameStore((s) => s.storySave);
  const setMenuScreen = useGameStore((s) => s.setMenuScreen);
  const openGarage = useGameStore((s) => s.openGarage);

  const nextChapter = getNextMissionChapter(storySave);
  const unlockedClueCount = storySave.unlockedClueIds.length;

  const handleLaunchChapter = (chapterId: string) => {
    if (chapterId === 'prologue-dusk') {
      onLaunchMode('prologue');
    } else if (chapterId === 'ch01-first-light') {
      setMenuScreen('chapter_briefing');
    }
  };

  return (
    <div className="menu-panel-overlay">
      <div className="menu-panel-card story-hub-card">
        <div className="menu-panel-top">
          <div>
            <div className="results-eyebrow">
              CASE 01 · {CASE_01.city.toUpperCase()} · DRIVER:{' '}
              {(storySave.driverName ?? 'DRIVER').toUpperCase()}
            </div>
            <div className="menu-panel-title">{CASE_01.title.toUpperCase()}</div>
          </div>
          <button
            type="button"
            className="hud-pill"
            onClick={() => setMenuScreen('main')}
          >
            MAIN MENU
          </button>
        </div>

        <p className="story-hub-lead">{CASE_01.summary}</p>

        <div className="story-next-mission-box">
          <div className="story-next-meta">
            <span className="story-next-kicker">
              NEXT MISSION · {nextChapter.label}
            </span>
            <span className="story-next-title">{nextChapter.title}</span>
            <span className="story-next-desc">{nextChapter.summary}</span>
          </div>
          {nextChapter.playable ? (
            <button
              type="button"
              className="start-game-btn story-next-btn"
              onClick={() => handleLaunchChapter(nextChapter.id)}
            >
              NEXT MISSION
            </button>
          ) : (
            <button
              type="button"
              className="start-game-btn story-next-btn disabled"
              disabled
            >
              COMING SOON
            </button>
          )}
        </div>

        <div className="story-hub-nav">
          <button
            type="button"
            className="story-hub-tile"
            onClick={() => setMenuScreen('case_files')}
          >
            <span className="story-tile-kicker">CASE 01</span>
            <span className="story-tile-title">CASE FILES</span>
            <span className="story-tile-sub">
              {storySave.completedChapterIds.length}/{CASE_01.chapters.length} COMPLETE
            </span>
          </button>

          <button
            type="button"
            className="story-hub-tile"
            onClick={() => setMenuScreen('evidence_board')}
          >
            <span className="story-tile-kicker">PROOF</span>
            <span className="story-tile-title">EVIDENCE BOARD</span>
            <span className="story-tile-sub">
              {unlockedClueCount}/{CASE01_CLUES.length} LOGGED
            </span>
          </button>

          <button
            type="button"
            className="story-hub-tile"
            onClick={() => {
              track('mode_select', { mode: 'garage' });
              openGarage('story_hub');
            }}
          >
            <span className="story-tile-kicker">EMBER</span>
            <span className="story-tile-title">GARAGE</span>
            <span className="story-tile-sub">PAINT &amp; SPECS</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function CaseFilesScreen({ onLaunchMode }: StoryScreensProps) {
  const storySave = useGameStore((s) => s.storySave);
  const setMenuScreen = useGameStore((s) => s.setMenuScreen);

  const handleOpenChapter = (chapterId: string, playable: boolean) => {
    if (!playable) return;
    if (chapterId === 'prologue-dusk') {
      onLaunchMode('prologue');
    } else if (chapterId === 'ch01-first-light') {
      setMenuScreen('chapter_briefing');
    }
  };

  return (
    <div className="menu-panel-overlay">
      <div className="menu-panel-card case-files-card">
        <div className="menu-panel-top">
          <div>
            <div className="results-eyebrow">
              CASE FILES · {CASE_01.city.toUpperCase()}
            </div>
            <div className="menu-panel-title">
              CASE 01: {CASE_01.title.toUpperCase()}
            </div>
          </div>
          <button
            type="button"
            className="hud-pill"
            onClick={() => setMenuScreen('story_hub')}
          >
            BACK
          </button>
        </div>

        <div className="chapter-list">
          {CASE_01.chapters.map((ch) => {
            const status = getChapterStatus(storySave, ch.id);
            const canLaunch = status !== 'locked' && ch.playable;
            const badgeText =
              status === 'completed'
                ? 'COMPLETED'
                : status === 'available'
                  ? ch.playable
                    ? 'AVAILABLE'
                    : 'COMING SOON'
                  : 'LOCKED';

            return (
              <button
                key={ch.id}
                type="button"
                className={`chapter-row ${status} ${canLaunch ? 'playable' : 'unplayable'}`}
                disabled={!canLaunch}
                onClick={() => handleOpenChapter(ch.id, ch.playable)}
              >
                <div className="chapter-row-left">
                  <div className="chapter-row-kicker">
                    <span>{ch.label}</span>
                    <span>·</span>
                    <span>{ch.missionTypeLabel.toUpperCase()}</span>
                  </div>
                  <div className="chapter-row-title">{ch.title}</div>
                  <div className="chapter-row-summary">{ch.summary}</div>
                </div>
                <span className={`chapter-status-badge ${status} ${!ch.playable && status === 'available' ? 'soon' : ''}`}>
                  {status === 'locked' && <IconLock size={11} />}
                  <span>{badgeText}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function EvidenceBoardScreen() {
  const storySave = useGameStore((s) => s.storySave);
  const setMenuScreen = useGameStore((s) => s.setMenuScreen);

  return (
    <div className="menu-panel-overlay">
      <div className="menu-panel-card evidence-board-card">
        <div className="menu-panel-top">
          <div>
            <div className="results-eyebrow">
              EVIDENCE BOARD · CASE 01 · {CASE_01.title.toUpperCase()}
            </div>
            <div className="menu-panel-title">LOGGED PROOF</div>
          </div>
          <button
            type="button"
            className="hud-pill"
            onClick={() => setMenuScreen('story_hub')}
          >
            BACK
          </button>
        </div>

        <div className="evidence-board-grid">
          {CASE01_CLUES.map((clue) => {
            const unlocked = storySave.unlockedClueIds.includes(clue.id);
            return (
              <div
                key={clue.id}
                className={`board-clue-card ${unlocked ? 'unlocked' : 'locked'}`}
              >
                <div className="board-clue-pin" aria-hidden="true" />
                <div className="board-clue-head">
                  <span className={`board-clue-icon ${unlocked ? 'unlocked' : ''}`}>
                    {unlocked ? <IconKey size={15} /> : <IconLock size={14} />}
                  </span>
                  <span className="board-clue-title">
                    {unlocked ? clue.title : 'LOCKED'}
                  </span>
                  <span className={`evidence-badge ${unlocked ? 'unlocked' : 'locked'}`}>
                    {unlocked ? 'PROOF' : 'SEALED'}
                  </span>
                </div>
                {unlocked ? (
                  <>
                    <p className="board-clue-summary">{clue.summary}</p>
                    <div className="board-clue-found">{clue.foundAt}</div>
                  </>
                ) : (
                  <p className="board-clue-summary">{clue.lockedHint}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function ChapterBriefingScreen({ onLaunchMode }: StoryScreensProps) {
  const storySave = useGameStore((s) => s.storySave);
  const setMenuScreen = useGameStore((s) => s.setMenuScreen);

  return (
    <div className="menu-panel-overlay">
      <div className="menu-panel-card briefing-card">
        <div className="wordmark-center-row">
          <Wordmark size="sm" />
        </div>
        <div className="results-eyebrow">{CHAPTER_01_FIRST_LIGHT.kicker}</div>
        <div className="menu-panel-title">{CHAPTER_01_FIRST_LIGHT.title}</div>

        <div className="briefing-objective-bar">
          <span className="briefing-obj-tag">OBJECTIVE</span>
          <span className="briefing-obj-text">
            {CHAPTER_01_FIRST_LIGHT.objectiveDetail}
          </span>
        </div>

        <div className="briefing-dialogue-list">
          {CHAPTER_01_FIRST_LIGHT.briefingLines.map((line, idx) => (
            <div
              key={idx}
              className={`briefing-line ${line.speaker === 'Dario' ? 'rival' : 'pim'}`}
            >
              <span className="briefing-speaker">
                {line.speaker === 'Pim' && <IconRadio size={12} />}
                <span>{line.speaker === 'Dario' ? 'DARIO KADE' : 'PIM · NIGHT SHIFT'}</span>
              </span>
              <p className="briefing-text">
                {formatDialogueText(line.text, storySave.driverName)}
              </p>
            </div>
          ))}
        </div>

        <div className="briefing-actions">
          <button
            type="button"
            className="start-game-btn"
            onClick={() => onLaunchMode('chapter01')}
          >
            START RACE
          </button>
          <button
            type="button"
            className="pause-secondary-btn"
            onClick={() => setMenuScreen('story_hub')}
          >
            BACK TO HUB
          </button>
        </div>
      </div>
    </div>
  );
}
