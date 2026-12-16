/// <reference types="vite/client" />
/**
 * Privacy-first, lazy-loaded Firebase Analytics wrapper.
 *   - Reads config strictly from import.meta.env.VITE_FIREBASE_*
 *   - Silently no-ops if any required env var is missing, if user disabled Analytics,
 *     if isSupported() is false, or if an ad-blocker blocks Firebase.
 *   - Never sends Driver's name or any user-typed text — numbers and short labels only.
 */

import type { Analytics } from 'firebase/analytics';

export const ANALYTICS_PREF_KEY = 'fc-analytics-enabled';

export type AnalyticsEventMap = {
  game_start: Record<string, never>;
  race_finish: { position: number; lap_time_sec: number; laps: number };
  prologue_complete: Record<string, never>;
  controls_used: { type: 'touch' | 'keyboard' };
  quality_tier: { tier: 'low' | 'medium' | 'high' };
  mode_select: { mode: 'story' | 'quick_race' | 'garage' };
  chapter_start: { chapter: string };
  chapter_complete: { chapter: string; position: number };
  story_easier_rivals: { enabled: number };
  feedback_open: Record<string, never>;
  feedback_submit: { category: string; rating: number };
  feedback_prompt_dismiss: Record<string, never>;
};

export type AnalyticsEventName = keyof AnalyticsEventMap;

interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId: string;
}

function readFirebaseConfig(): FirebaseEnvConfig | null {
  try {
    // Access each VITE_FIREBASE_* property directly so Vite statically bakes them at build time
    const cfg: FirebaseEnvConfig = {
      apiKey: (import.meta.env?.VITE_FIREBASE_API_KEY ?? '').trim(),
      authDomain: (import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim(),
      projectId: (import.meta.env?.VITE_FIREBASE_PROJECT_ID ?? '').trim(),
      storageBucket: (import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET ?? '').trim(),
      messagingSenderId: (import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '').trim(),
      appId: (import.meta.env?.VITE_FIREBASE_APP_ID ?? '').trim(),
      measurementId: (import.meta.env?.VITE_FIREBASE_MEASUREMENT_ID ?? '').trim(),
    };
    if (
      !cfg.apiKey ||
      !cfg.authDomain ||
      !cfg.projectId ||
      !cfg.storageBucket ||
      !cfg.messagingSenderId ||
      !cfg.appId ||
      !cfg.measurementId
    ) {
      return null;
    }
    return cfg;
  } catch {
    return null;
  }
}

export function isAnalyticsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const v = window.localStorage.getItem(ANALYTICS_PREF_KEY);
    if (v === 'false') return false;
    return true; // default ON
  } catch {
    return true;
  }
}

export function setAnalyticsEnabled(enabled: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ANALYTICS_PREF_KEY, String(enabled));
    } catch {
      // Ignore storage restrictions
    }
  }
  if (!enabled) {
    // Immediately stop sending events
    analyticsInstance = null;
    logEventFn = null;
    initPromise = null;
  }
}

type FirebaseModulesLoader = () => Promise<{
  appMod: typeof import('firebase/app');
  analyticsMod: typeof import('firebase/analytics');
}>;

const defaultLoader: FirebaseModulesLoader = async () => {
  const [appMod, analyticsMod] = await Promise.all([
    import('firebase/app'),
    import('firebase/analytics'),
  ]);
  return { appMod, analyticsMod };
};

let moduleLoader: FirebaseModulesLoader = defaultLoader;
let analyticsInstance: Analytics | null = null;
let logEventFn: ((a: Analytics, name: string, params?: Record<string, unknown>) => void) | null =
  null;
let initPromise: Promise<boolean> | null = null;
let controlsTrackedThisSession = false;

/** Test-only hook to simulate blocked/failing dynamic imports or inspect state */
export function __setAnalyticsLoaderForTest(loader: FirebaseModulesLoader | null) {
  moduleLoader = loader ?? defaultLoader;
  analyticsInstance = null;
  logEventFn = null;
  initPromise = null;
  controlsTrackedThisSession = false;
}

/**
 * Lazily initializes Firebase App + Analytics after first user input.
 * Safe against ad-blockers, missing env vars, and unsupported environments.
 */
export function initAnalytics(): Promise<boolean> {
  if (!isAnalyticsEnabled()) return Promise.resolve(false);
  if (analyticsInstance) return Promise.resolve(true);
  if (initPromise) return initPromise;

  const cfg = readFirebaseConfig();
  if (!cfg) return Promise.resolve(false);

  initPromise = (async () => {
    try {
      const { appMod, analyticsMod } = await moduleLoader();
      if (!isAnalyticsEnabled()) return false;

      const supported = await analyticsMod.isSupported();
      if (!supported || !isAnalyticsEnabled()) return false;

      const existing = appMod.getApps();
      const app = existing.length > 0 ? existing[0] : appMod.initializeApp(cfg);
      analyticsInstance = analyticsMod.getAnalytics(app);
      logEventFn = analyticsMod.logEvent as unknown as (
        a: Analytics,
        name: string,
        params?: Record<string, unknown>
      ) => void;
      return true;
    } catch {
      // Ad-blockers, offline mode, or CSP blocks must never throw or log console errors
      analyticsInstance = null;
      logEventFn = null;
      return false;
    }
  })();

  return initPromise;
}

/**
 * Strictly sanitizes event parameters to finite numbers and short allowed labels.
 * Guarantees no Driver name or user-typed text is ever transmitted.
 */
function sanitizeParams(
  eventName: AnalyticsEventName,
  params?: Record<string, unknown>
): Record<string, number | string> | undefined {
  if (!params) return undefined;
  switch (eventName) {
    case 'race_finish': {
      const pos = Number(params.position);
      const lapTime = Number(params.lap_time_sec);
      const laps = Number(params.laps);
      return {
        position: Number.isFinite(pos) ? Math.round(pos) : 0,
        lap_time_sec: Number.isFinite(lapTime) ? Math.round(lapTime * 100) / 100 : 0,
        laps: Number.isFinite(laps) ? Math.round(laps) : 0,
      };
    }
    case 'controls_used': {
      const t = params.type === 'touch' ? 'touch' : 'keyboard';
      return { type: t };
    }
    case 'quality_tier': {
      const tier =
        params.tier === 'low' || params.tier === 'medium' || params.tier === 'high'
          ? params.tier
          : 'low';
      return { tier };
    }
    case 'mode_select': {
      const mode =
        params.mode === 'story' || params.mode === 'quick_race' || params.mode === 'garage'
          ? params.mode
          : 'story';
      return { mode };
    }
    case 'chapter_start': {
      const rawCh = typeof params.chapter === 'string' ? params.chapter : '';
      const chapter = rawCh.replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'unknown';
      return { chapter };
    }
    case 'chapter_complete': {
      const rawCh = typeof params.chapter === 'string' ? params.chapter : '';
      const chapter = rawCh.replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'unknown';
      const pos = Number(params.position);
      return {
        chapter,
        position: Number.isFinite(pos) ? Math.round(pos) : 0,
      };
    }
    case 'story_easier_rivals': {
      const enabled = Number(params.enabled) ? 1 : 0;
      return { enabled };
    }
    case 'feedback_submit': {
      const allowedCats = ['BUG', 'IDEA', 'LOVED IT', 'TOO HARD', 'TOO EASY'];
      const rawCat = typeof params.category === 'string' ? params.category : '';
      const category = allowedCats.includes(rawCat) ? rawCat : 'OTHER';
      const r = Number(params.rating);
      const rating = Number.isFinite(r) ? Math.max(1, Math.min(5, Math.round(r))) : 0;
      return { category, rating };
    }
    case 'feedback_open':
    case 'feedback_prompt_dismiss':
    case 'game_start':
    case 'prologue_complete':
    default:
      return undefined;
  }
}

/**
 * Sends a privacy-safe analytics event. Silently no-ops if disabled, uninitialized, or blocked.
 */
export function track<K extends AnalyticsEventName>(
  eventName: K,
  params?: AnalyticsEventMap[K]
): void {
  if (!isAnalyticsEnabled()) return;
  try {
    const cleanParams = sanitizeParams(eventName, params as Record<string, unknown> | undefined);
    if (analyticsInstance && logEventFn) {
      logEventFn(analyticsInstance, eventName, cleanParams);
      return;
    }
    // If init is in flight or hasn't started yet (and user already interacted), queue once
    if (initPromise) {
      initPromise
        .then((ok) => {
          if (ok && isAnalyticsEnabled() && analyticsInstance && logEventFn) {
            try {
              logEventFn(analyticsInstance, eventName, cleanParams);
            } catch {
              // Silent
            }
          }
        })
        .catch(() => {});
    }
  } catch {
    // Silent
  }
}

/**
 * Tracks controls_used { type: "touch" | "keyboard" } once per browser session.
 */
export function trackControlsUsedOnce(type: 'touch' | 'keyboard'): void {
  if (controlsTrackedThisSession || !isAnalyticsEnabled()) return;
  controlsTrackedThisSession = true;
  track('controls_used', { type });
}
