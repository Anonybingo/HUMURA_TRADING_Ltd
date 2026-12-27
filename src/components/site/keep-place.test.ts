import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rememberPlace, resumePlace, type PlaceWindow } from './keep-place';

function fakeWindow(scrollY: number, store = new Map<string, string>()) {
  const listeners = new Map<string, Set<() => void>>();
  const win = {
    scrollY,
    scrollTo({ top }: { top: number }) {
      win.scrollY = top;
    },
    addEventListener(type: string, listener: () => void) {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
    },
    removeEventListener(type: string, listener: () => void) {
      listeners.get(type)?.delete(listener);
    },
    setTimeout: (handler: () => void, ms: number) => setTimeout(handler, ms) as unknown as number,
    clearTimeout: (id: number) => clearTimeout(id),
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
    fire(type: string) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener();
    },
    /** What the router does: move the page without any input from the reader. */
    jumpTo(y: number) {
      win.scrollY = y;
      win.fire('scroll');
    },
  };
  return { win: win satisfies PlaceWindow, store };
}

describe('keeping the place across a language switch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('puts the reader back when the page jumps to the top', () => {
    const { win } = fakeWindow(1204);
    rememberPlace(win);
    win.jumpTo(0);
    expect(win.scrollY).toBe(1204);
    win.jumpTo(0); // a second jump, from a retry
    expect(win.scrollY).toBe(1204);
  });

  it('stops correcting after three jumps, so a scrollbar drag wins', () => {
    const { win, store } = fakeWindow(1204);
    rememberPlace(win);
    for (let jump = 0; jump < 3; jump += 1) win.jumpTo(0);
    expect(win.scrollY).toBe(1204);
    win.jumpTo(0);
    expect(win.scrollY).toBe(0);
    expect(store.size).toBe(0);
  });

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown', 'click'])(
    'lets go after %s',
    (input) => {
      const { win, store } = fakeWindow(1204);
      rememberPlace(win);
      win.fire(input);
      win.jumpTo(0);
      expect(win.scrollY).toBe(0);
      expect(store.size).toBe(0);
    },
  );

  it('lets go after a few seconds', () => {
    const { win, store } = fakeWindow(1204);
    rememberPlace(win);
    vi.advanceTimersByTime(6000);
    win.jumpTo(0);
    expect(win.scrollY).toBe(0);
    expect(store.size).toBe(0);
  });

  it('returns to the place after a full page load', () => {
    const before = fakeWindow(1204);
    rememberPlace(before.win);
    const after = fakeWindow(0, before.store);
    resumePlace(after.win);
    expect(after.win.scrollY).toBe(1204);
  });

  it('ignores an old record', () => {
    const before = fakeWindow(1204);
    rememberPlace(before.win);
    vi.setSystemTime(Date.now() + 60_000);
    const after = fakeWindow(0, before.store);
    resumePlace(after.win);
    expect(after.win.scrollY).toBe(0);
  });

  it('does nothing for a reader who is at the top', () => {
    const { win, store } = fakeWindow(40);
    rememberPlace(win);
    expect(store.size).toBe(0);
    win.jumpTo(0);
    expect(win.scrollY).toBe(0);
  });

  it('still works when storage is blocked', () => {
    const { win } = fakeWindow(1204);
    win.sessionStorage.setItem = () => {
      throw new Error('blocked');
    };
    rememberPlace(win);
    win.jumpTo(0);
    expect(win.scrollY).toBe(1204);
    expect(() => resumePlace(win)).not.toThrow();
  });
});
