/**
 * Keeps the reader's place when they change language.
 *
 * The language links already ask Next.js not to scroll. Next can still land at the top when it has to
 * redo a navigation (its retry does not carry `scroll={false}`) or falls back to a full page load, for
 * example just after a new deployment. This puts the reader back, and lets go as soon as they scroll,
 * click or type.
 */
const KEY = 'humura:keep-place';
const HOLD_MS = 6000;
/** A jump lands above this line, and a reader above it has no place worth restoring. */
const NEAR_TOP = 100;
/** Enough for a retry or two. A cap, because dragging the scrollbar raises no input event to yield to. */
const MAX_CORRECTIONS = 3;
const READER_INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'click'] as const;

/** The parts of `window` used here, so the behaviour can be tested without a browser. */
export interface PlaceWindow {
  readonly scrollY: number;
  scrollTo(options: { top: number; behavior: 'instant' }): void;
  addEventListener(
    type: string,
    listener: () => void,
    options: { capture?: boolean; passive: boolean },
  ): void;
  removeEventListener(type: string, listener: () => void, options: { capture?: boolean }): void;
  setTimeout(handler: () => void, ms: number): number;
  clearTimeout(id: number): void;
  sessionStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

let release: (() => void) | undefined;

function forget(win: PlaceWindow) {
  try {
    win.sessionStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked; the record then only lived in memory.
  }
}

function hold(win: PlaceWindow, top: number, until: number) {
  release?.(); // one hold at a time
  let timer = 0;
  let corrections = 0;
  const restore = () => {
    if (win.scrollY >= NEAR_TOP) return;
    win.scrollTo({ top, behavior: 'instant' });
    corrections += 1;
    if (corrections === MAX_CORRECTIONS) letGo();
  };
  const stop = () => {
    win.removeEventListener('scroll', restore, {});
    for (const type of READER_INPUT) win.removeEventListener(type, letGo, { capture: true });
    win.clearTimeout(timer);
    release = undefined;
  };
  const letGo = () => {
    stop();
    forget(win);
  };
  release = stop;
  win.addEventListener('scroll', restore, { passive: true });
  for (const type of READER_INPUT)
    win.addEventListener(type, letGo, { capture: true, passive: true });
  timer = win.setTimeout(letGo, Math.max(0, until - Date.now()));
  restore();
}

/** Call when the reader asks for another language. */
export function rememberPlace(win: PlaceWindow) {
  const top = Math.round(win.scrollY);
  if (top < NEAR_TOP) return;
  const until = Date.now() + HOLD_MS;
  try {
    win.sessionStorage.setItem(KEY, JSON.stringify({ top, until }));
  } catch {
    // Without storage the place still survives an in-app navigation.
  }
  hold(win, top, until);
}

/** Call when a page mounts: picks the place up again after a full page load. */
export function resumePlace(win: PlaceWindow) {
  try {
    const saved: unknown = JSON.parse(win.sessionStorage.getItem(KEY) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return;
    const { top, until } = saved as { top?: unknown; until?: unknown };
    if (typeof top !== 'number' || typeof until !== 'number' || Date.now() >= until) return;
    hold(win, top, until);
  } catch {
    // Unreadable or blocked storage: nothing to resume.
  }
}
