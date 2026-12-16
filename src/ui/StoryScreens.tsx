import { useState } from 'react';
import { useGameStore } from '../game/store';
import { CASE_01 } from '../story/cases/case01/case01';
import { CASE01_CLUES } from '../story/cases/case01/clues';
import { CHAPTER_01_FIRST_LIGHT } from '../story/cases/case01/chapter01';
import { getChapterStatus, getNextMissionChapter } from '../story/storySave';
import { track } from '../analytics/analytics';
import {
  QUICK_RACE_DIFFICULTY_MULTIPLIER,
  type QuickRaceDifficulty,
  type QuickRaceLaps,
  type QuickRaceRivals,
} from '../game/quickRace';
import { NoirDialogueScene } from './NoirDialogueScene';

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

/**
 * Story Hub — Noir dossier layout:
 * Single case title, file-folder Next Mission row, and plain text rows
 * for Case Files / Evidence Board / Garage separated by thin brass rules.
 */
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
    <div className="dossier-overlay">
      <div className="dossier-sheet story-dossier">
        <div className="dossier-topbar">
          <span className="dossier-stamp">
            CASE 01 · {CASE_01.city.toUpperCase()} · {(storySave.driverName ?? 'DRIVER').toUpperCase()}
          </span>
          <button
            type="button"
            className="dossier-text-back"
            onClick={() => setMenuScreen('main')}
          >
            MAIN MENU
          </button>
        </div>

        <div className="dossier-title-block">
          <h1 className="dossier-case-title">{CASE_01.title.toUpperCase()}</h1>
          <p className="dossier-case-lead">{CASE_01.summary}</p>
        </div>

        {/* File-folder style Next Mission row */}
        <div className="dossier-folder-wrap">
          <div className="dossier-folder-tab">
            NEXT MISSION · {nextChapter.label}
          </div>
          <button
            type="button"
            className={`dossier-folder-row ${nextChapter.playable ? 'open' : 'sealed'}`}
            disabled={!nextChapter.playable}
            onClick={() => handleLaunchChapter(nextChapter.id)}
          >
            <div className="dossier-folder-copy">
              <span className="dossier-folder-title">{nextChapter.title}</span>
              <span className="dossier-folder-desc">{nextChapter.summary}</span>
            </div>
            <span className="dossier-folder-action">
              {nextChapter.playable ? 'OPEN FILE' : 'COMING SOON'}
            </span>
          </button>
        </div>

        {/* Plain text rows with thin brass rules */}
        <nav className="dossier-nav-rows" aria-label="Story Dossier Navigation">
          <button
            type="button"
            className="dossier-nav-row"
            onClick={() => setMenuScreen('case_files')}
          >
            <span className="dossier-nav-label">Case Files</span>
            <span className="dossier-nav-meta">
              {storySave.completedChapterIds.length} / {CASE_01.chapters.length}
            </span>
          </button>

          <button
            type="button"
            className="dossier-nav-row"
            onClick={() => setMenuScreen('evidence_board')}
          >
            <span className="dossier-nav-label">Evidence Board</span>
            <span className="dossier-nav-meta">
              {unlockedClueCount} / {CASE01_CLUES.length}
            </span>
          </button>

          <button
            type="button"
            className="dossier-nav-row"
            onClick={() => {
              track('mode_select', { mode: 'garage' });
              openGarage('story_hub');
            }}
          >
            <span className="dossier-nav-label">Garage</span>
            <span className="dossier-nav-meta">Ember</span>
          </button>
        </nav>
      </div>
    </div>
  );
}

/**
 * Case Files — Typed chapter index with plain small-caps state words
 * (Completed, Open, Sealed). No pill badges.
 */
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
    <div className="dossier-overlay">
      <div className="dossier-sheet dossier-scroll-sheet">
        <div className="dossier-topbar">
          <span className="dossier-stamp">
            CASE FILES · CASE 01 · {CASE_01.title.toUpperCase()}
          </span>
          <button
            type="button"
            className="dossier-text-back"
            onClick={() => setMenuScreen('story_hub')}
          >
            BACK
          </button>
        </div>

        <div className="case-index-list">
          {CASE_01.chapters.map((ch) => {
            const status = getChapterStatus(storySave, ch.id);
            const canLaunch = status !== 'locked' && ch.playable;
            const stateWord =
              status === 'completed'
                ? 'Completed'
                : status === 'available'
                  ? ch.playable
                    ? 'Open'
                    : 'Open · Soon'
                  : 'Sealed';

            return (
              <button
                key={ch.id}
                type="button"
                className={`case-index-row ${status} ${canLaunch ? 'playable' : 'unplayable'}`}
                disabled={!canLaunch}
                onClick={() => handleOpenChapter(ch.id, ch.playable)}
              >
                <span className="case-index-num">
                  {String(ch.number).padStart(2, '0')}
                </span>
                <div className="case-index-body">
                  <div className="case-index-head">
                    <span className="case-index-title">{ch.title}</span>
                    <span className="case-index-type">{ch.missionTypeLabel}</span>
                  </div>
                  <div className="case-index-summary">{ch.summary}</div>
                </div>
                <span className={`case-index-state ${status}`}>{stateWord}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Evidence Board — Pinned items on a dark noir board, each with a small tag
 * and one-line summary; sealed items shown as covered slots.
 */
export function EvidenceBoardScreen() {
  const storySave = useGameStore((s) => s.storySave);
  const setMenuScreen = useGameStore((s) => s.setMenuScreen);

  return (
    <div className="dossier-overlay">
      <div className="dossier-sheet dossier-scroll-sheet noir-pinboard-sheet">
        <div className="dossier-topbar">
          <span className="dossier-stamp">
            EVIDENCE BOARD · CASE 01 · {CASE_01.title.toUpperCase()}
          </span>
          <button
            type="button"
            className="dossier-text-back"
            onClick={() => setMenuScreen('story_hub')}
          >
            BACK
          </button>
        </div>

        <div className="pinboard-grid">
          {CASE01_CLUES.map((clue, idx) => {
            const unlocked = storySave.unlockedClueIds.includes(clue.id);
            const exhibitTag = `EXHIBIT ${String(idx + 1).padStart(2, '0')}`;
            return (
              <div
                key={clue.id}
                className={`pinboard-item ${unlocked ? 'pinned' : 'covered'}`}
              >
                <span className="pinboard-pin" aria-hidden="true" />
                {unlocked ? (
                  <>
                    <div className="pinboard-tag">{exhibitTag}</div>
                    <div className="pinboard-title">{clue.title}</div>
                    <p className="pinboard-summary">{clue.summary}</p>
                    <div className="pinboard-origin">{clue.foundAt}</div>
                  </>
                ) : (
                  <div className="pinboard-cover">
                    <span className="pinboard-tag muted">{exhibitTag}</span>
                    <span className="pinboard-sealed-word">Sealed</span>
                    <span className="pinboard-sealed-hint">{clue.lockedHint}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Chapter 1 Briefing — Cinematic letterboxed dialogue sequence,
 * ending on the Chapter Title Card ("CHAPTER 1 · FIRST LIGHT") with
 * one plain objective line and a single START RACE button visible without scrolling.
 */
export function ChapterBriefingScreen({ onLaunchMode }: StoryScreensProps) {
  const storySave = useGameStore((s) => s.storySave);
  const setMenuScreen = useGameStore((s) => s.setMenuScreen);
  const [phase, setPhase] = useState<'dialogue' | 'title_card'>('dialogue');

  if (phase === 'dialogue') {
    return (
      <NoirDialogueScene
        stamp="CASE 01 · PORT MARROW"
        clockTime="00:14"
        lines={CHAPTER_01_FIRST_LIGHT.briefingLines}
        driverName={storySave.driverName}
        onComplete={() => setPhase('title_card')}
      />
    );
  }

  return (
    <div className="noir-scene-backdrop" role="dialog" aria-label="Chapter 1 Title Card">
      <div className="noir-letterbox-bar top">
        <span className="noir-stamp">CASE 01 · PORT MARROW</span>
        <span className="noir-clock">00:16</span>
      </div>

      <div className="noir-titlecard-stage">
        <div className="noir-titlecard-kicker">CHAPTER 1 · FIRST LIGHT</div>
        <div className="noir-brass-rule center" aria-hidden="true" />
        <p className="noir-titlecard-objective">
          {CHAPTER_01_FIRST_LIGHT.objectiveDetail}
        </p>
        <div className="noir-titlecard-actions">
          <button
            type="button"
            className="noir-primary-btn"
            onClick={() => onLaunchMode('chapter01')}
          >
            START RACE
          </button>
          <button
            type="button"
            className="dossier-text-back"
            onClick={() => setMenuScreen('story_hub')}
          >
            BACK TO HUB
          </button>
        </div>
      </div>

      <div className="noir-letterbox-bar bottom">
        <span className="noir-stamp">PORT MARROW CIRCUIT · 2 LAPS</span>
        <button
          type="button"
          className="noir-skip-btn"
          onClick={() => setPhase('dialogue')}
        >
          REPLAY BRIEFING
        </button>
      </div>
    </div>
  );
}
