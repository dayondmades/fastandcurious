/// <reference types="vite/client" />

/**
 * In-game Feedback service (lazy-loaded Firestore client).
 *   - Completely independent of Analytics opt-out in Settings.
 *   - Enforces client-side validation, hidden honeypot, 10s cooldown, and 3/day limit.
 *   - Stores no IP and no analytics user ID.
 */

export const FEEDBACK_CATEGORIES = [
  'BUG',
  'IDEA',
  'LOVED IT',
  'TOO HARD',
  'TOO EASY',
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_MAX_COMMENT = 500;
export const FEEDBACK_MAX_EMAIL = 120;
export const FEEDBACK_DAILY_LIMIT = 3;
export const FEEDBACK_COOLDOWN_MS = 10_000;
export const FEEDBACK_PROMPT_KEY = 'fc-feedback-prompt-v1';
export const FEEDBACK_RATE_KEY = 'fc-feedback-rate-v1';
export const APP_VERSION = '0.1.0';

export interface FeedbackContext {
  appVersion: string;
  gameMode: string;
  trackId: string;
  chapterId: string;
  deviceType: 'touch' | 'desktop';
  viewportWidth: number;
  viewportHeight: number;
  userAgent: string;
}

export interface FeedbackInput {
  rating: number;
  category: FeedbackCategory;
  comment: string;
  email: string;
  honeypot?: string;
  context: FeedbackContext;
}

export interface FeedbackDocumentPayload {
  rating: number;
  category: FeedbackCategory;
  comment: string;
  email: string;
  context: FeedbackContext;
}

export type FeedbackSubmitResult =
  | { ok: true; honeypotTriggered?: boolean }
  | {
      ok: false;
      code:
        | 'invalid_rating'
        | 'invalid_category'
        | 'comment_too_long'
        | 'invalid_email'
        | 'cooldown'
        | 'daily_limit'
        | 'missing_config'
        | 'network_error';
      message: string;
    };

interface RateLimitRecord {
  day: string;
  count: number;
  lastSentAt: number;
}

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
    const cfg: FirebaseEnvConfig = {
      apiKey: (import.meta.env?.VITE_FIREBASE_API_KEY ?? '').trim(),
      authDomain: (import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim(),
      projectId: (import.meta.env?.VITE_FIREBASE_PROJECT_ID ?? '').trim(),
      storageBucket: (import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET ?? '').trim(),
      messagingSenderId: (import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '').trim(),
      appId: (import.meta.env?.VITE_FIREBASE_APP_ID ?? '').trim(),
      measurementId: (import.meta.env?.VITE_FIREBASE_MEASUREMENT_ID ?? '').trim(),
    };
    if (!cfg.apiKey || !cfg.projectId || !cfg.appId) return null;
    return cfg;
  } catch {
    return null;
  }
}

export function isValidFeedbackEmail(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return true;
  if (trimmed.length > FEEDBACK_MAX_EMAIL) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function hasSeenFeedbackPrompt(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(FEEDBACK_PROMPT_KEY) === '1';
  } catch {
    return false;
  }
}

export function markFeedbackPromptSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FEEDBACK_PROMPT_KEY, '1');
  } catch {
    // Ignore storage restrictions
  }
}

function getTodayKey(nowMs: number): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function readRateLimit(nowMs: number): RateLimitRecord {
  const today = getTodayKey(nowMs);
  if (typeof window === 'undefined') {
    return { day: today, count: 0, lastSentAt: 0 };
  }
  try {
    const raw = window.localStorage.getItem(FEEDBACK_RATE_KEY);
    if (!raw) return { day: today, count: 0, lastSentAt: 0 };
    const parsed = JSON.parse(raw) as Partial<RateLimitRecord>;
    const lastSentAt =
      typeof parsed.lastSentAt === 'number' && Number.isFinite(parsed.lastSentAt)
        ? parsed.lastSentAt
        : 0;
    if (parsed.day !== today) {
      return { day: today, count: 0, lastSentAt };
    }
    const count =
      typeof parsed.count === 'number' && Number.isFinite(parsed.count)
        ? Math.max(0, Math.floor(parsed.count))
        : 0;
    return { day: today, count, lastSentAt };
  } catch {
    return { day: today, count: 0, lastSentAt: 0 };
  }
}

function writeRateLimit(rec: RateLimitRecord): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FEEDBACK_RATE_KEY, JSON.stringify(rec));
  } catch {
    // Ignore storage restrictions
  }
}

type FeedbackTransport = (doc: FeedbackDocumentPayload) => Promise<void>;

const defaultFirestoreTransport: FeedbackTransport = async (docPayload) => {
  const cfg = readFirebaseConfig();
  if (!cfg) {
    throw new Error('MISSING_FIREBASE_CONFIG');
  }
  const [appMod, firestoreMod] = await Promise.all([
    import('firebase/app'),
    import('firebase/firestore'),
  ]);
  const existing = appMod.getApps();
  const app = existing.length > 0 ? existing[0] : appMod.initializeApp(cfg);
  const db = firestoreMod.getFirestore(app);
  await firestoreMod.addDoc(firestoreMod.collection(db, 'feedback'), {
    rating: docPayload.rating,
    category: docPayload.category,
    comment: docPayload.comment,
    email: docPayload.email,
    createdAt: firestoreMod.serverTimestamp(),
    context: docPayload.context,
  });
};

let activeTransport: FeedbackTransport = defaultFirestoreTransport;
let nowProvider: () => number = () => Date.now();

/** Test-only hooks for deterministic transport and clock testing */
export function __setFeedbackTransportForTest(transport: FeedbackTransport | null) {
  activeTransport = transport ?? defaultFirestoreTransport;
}

export function __setFeedbackNowForTest(fn: (() => number) | null) {
  nowProvider = fn ?? (() => Date.now());
}

export function buildFeedbackContext(params: {
  sessionPhase: string;
  gameMode: string;
  trackId: string;
  touchUiVisible: boolean;
}): FeedbackContext {
  const modeLabel =
    params.sessionPhase !== 'race' ? 'menu' : params.gameMode || 'race';
  const chapterId =
    params.sessionPhase === 'race' && params.gameMode === 'prologue'
      ? 'prologue-dusk'
      : params.sessionPhase === 'race' && params.gameMode === 'chapter01'
        ? 'ch01-first-light'
        : '';
  const vw =
    typeof window !== 'undefined' && Number.isFinite(window.innerWidth)
      ? Math.max(1, Math.min(10000, Math.round(window.innerWidth)))
      : 1280;
  const vh =
    typeof window !== 'undefined' && Number.isFinite(window.innerHeight)
      ? Math.max(1, Math.min(10000, Math.round(window.innerHeight)))
      : 720;
  const ua =
    typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
      ? navigator.userAgent.slice(0, 300)
      : '';

  return {
    appVersion: APP_VERSION.slice(0, 40),
    gameMode: modeLabel.slice(0, 32),
    trackId: params.trackId.slice(0, 40),
    chapterId: chapterId.slice(0, 40),
    deviceType: params.touchUiVisible ? 'touch' : 'desktop',
    viewportWidth: vw,
    viewportHeight: vh,
    userAgent: ua,
  };
}

export async function submitFeedback(input: FeedbackInput): Promise<FeedbackSubmitResult> {
  // 1. Validate required fields & formats
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    return { ok: false, code: 'invalid_rating', message: 'PICK A RATING (1-5).' };
  }
  if (!FEEDBACK_CATEGORIES.includes(input.category)) {
    return { ok: false, code: 'invalid_category', message: 'PICK A CATEGORY.' };
  }
  if (input.comment.length > FEEDBACK_MAX_COMMENT) {
    return {
      ok: false,
      code: 'comment_too_long',
      message: `MAX ${FEEDBACK_MAX_COMMENT} CHARACTERS.`,
    };
  }
  const trimmedEmail = input.email.trim();
  if (!isValidFeedbackEmail(trimmedEmail)) {
    return { ok: false, code: 'invalid_email', message: 'CHECK EMAIL FORMAT.' };
  }

  // 2. Honeypot trap: if filled by a bot, pretend success and never send
  if (input.honeypot && input.honeypot.trim().length > 0) {
    markFeedbackPromptSeen();
    return { ok: true, honeypotTriggered: true };
  }

  // 3. Cooldown (10s) and daily limit (3/day per device)
  const now = nowProvider();
  const rate = readRateLimit(now);
  if (rate.lastSentAt > 0 && now - rate.lastSentAt < FEEDBACK_COOLDOWN_MS) {
    const waitSec = Math.ceil((FEEDBACK_COOLDOWN_MS - (now - rate.lastSentAt)) / 1000);
    return {
      ok: false,
      code: 'cooldown',
      message: `WAIT ${waitSec}S BEFORE SENDING AGAIN.`,
    };
  }
  if (rate.count >= FEEDBACK_DAILY_LIMIT) {
    return {
      ok: false,
      code: 'daily_limit',
      message: 'DAILY LIMIT REACHED (3/DAY).',
    };
  }

  const payload: FeedbackDocumentPayload = {
    rating: input.rating,
    category: input.category,
    comment: input.comment.trim().slice(0, FEEDBACK_MAX_COMMENT),
    email: trimmedEmail.slice(0, FEEDBACK_MAX_EMAIL),
    context: input.context,
  };

  // 4. Send to Firestore
  try {
    await activeTransport(payload);
    writeRateLimit({
      day: rate.day,
      count: rate.count + 1,
      lastSentAt: now,
    });
    markFeedbackPromptSeen();
    return { ok: true };
  } catch (err) {
    if (err instanceof Error && err.message === 'MISSING_FIREBASE_CONFIG') {
      return {
        ok: false,
        code: 'missing_config',
        message: "COULDN'T SEND. TRY AGAIN.",
      };
    }
    return {
      ok: false,
      code: 'network_error',
      message: "COULDN'T SEND. TRY AGAIN.",
    };
  }
}
