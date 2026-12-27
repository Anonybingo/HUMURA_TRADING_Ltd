'use client';

import { useCallback, useEffect, useRef, type PointerEvent } from 'react';

/** Mouse hover that waits a moment before acting, so merely passing over a control does not choose it. */
export function useHoverIntent(delay = 90) {
  const timerRef = useRef(0);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const enter = useCallback(
    (event: PointerEvent, act: () => void) => {
      if (event.pointerType !== 'mouse') return;
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(act, delay);
    },
    [delay],
  );
  const leave = useCallback(() => window.clearTimeout(timerRef.current), []);

  return { enter, leave };
}
