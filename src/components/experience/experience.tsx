'use client';

/**
 * The scroll story: text panels (rendered on the server and passed in as children) beside a drawing
 * sheet that follows along. The sheet shows the factory line in live 3D, loaded after the page itself.
 * The visitor can switch between the full and the light view at any time; an automatic choice steps
 * down if the device cannot keep up, and says so. There is no flat fallback: only a browser without
 * WebGL 2 gets a short note and a retry button instead.
 */
import 'lenis/dist/lenis.css';
import './experience.css';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import {
  Component,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { progressFromPanels, STAGE_COUNT } from '@/lib/experience/choreography';
import { stepDown, type Level, type Quality } from '@/lib/experience/quality';
import { chooseView, detectedQuality, recheckDevice, subscribeQuality } from './detect';
import { bindScroll } from './scroll';
import { noop, PICK_EVENT, type StorySignals } from './signals';

const Scene = dynamic(() => import('./scene/scene'), { ssr: false });

const STAGES = ['intake', 'rail', 'chill', 'cuts', 'dispatch'] as const;
const VIEWS = [
  { quality: 'full', text: '3D' },
  { quality: 'lite', text: 'Lite' },
] as const;
const DESKTOP = '(min-width: 1024px)';

/** The site header covers the top of the screen only where it stays put (wide screens). */
function headerHeight() {
  const header = document.querySelector<HTMLElement>('[data-site-header]');
  return header && getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0;
}

/**
 * How much of the screen's top is covered, and the reading line: mid-screen beside the text,
 * otherwise the middle of what the drawing above the text leaves free.
 */
function measure(sheet: HTMLElement) {
  const header = headerHeight();
  const above =
    !window.matchMedia(DESKTOP).matches && getComputedStyle(sheet).position === 'sticky';
  const covered = above ? header + sheet.offsetHeight : header;
  return {
    covered,
    focus: above ? (covered + window.innerHeight) / 2 : window.innerHeight / 2,
  };
}

class SceneBoundary extends Component<
  { onFail: () => void; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch() {
    this.props.onFail();
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Experience({ hero, children }: { hero: ReactNode; children: ReactNode }) {
  const hud = useTranslations('Hud');
  const line = useTranslations('Line');
  const blueprint = useTranslations('Blueprint');
  const viewLabel = useId();
  const viewNote = useId();

  const detected = useSyncExternalStore(subscribeQuality, detectedQuality, () => null);
  /* Set when the device cannot keep up. The view switch clears it. */
  const [stepped, setStepped] = useState<Level | null>(null);
  const [notice, setNotice] = useState(false);
  /* The canvas that lost its graphics context or failed, and whether only a reload can fix it. */
  const [failure, setFailure] = useState<{ key: string; reload: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const losses = useRef(0);

  const unsupported = detected?.blocked === 'noWebgl';
  /* Reduced motion keeps the live 3D line, with gentle camera moves and nothing looping. */
  const calm = detected?.blocked === 'reducedMotion';
  // Null until the browser has been checked, and where it cannot draw 3D at all.
  const level: Level | null = !detected || unsupported ? null : (stepped ?? detected);
  const quality = level?.quality ?? null;
  const sceneKey = `${quality}-${attempt}`;
  const failed = quality !== null && failure?.key === sceneKey;

  const [stage, setStage] = useState(0);
  const [visible, setVisible] = useState(true);
  const [near, setNear] = useState(false);
  const [readyFor, setReadyFor] = useState<string | null>(null);
  if (!quality && readyFor !== null) setReadyFor(null);
  const ready = quality !== null && !failed && readyFor === sceneKey;

  const sheetRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const xRef = useRef<HTMLSpanElement>(null);
  const zRef = useRef<HTMLSpanElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const signalsRef = useRef<StorySignals>({
    progress: 0,
    pointerX: 0,
    pointerY: 0,
    velocity: 0,
    inset: 0,
    picks: 0,
    travelling: false,
    wake: noop,
  });

  const forced = detected?.forced ?? true;
  const handleSlow = useCallback(() => {
    // A visitor's own choice of 3D stands. Lite may still make itself lighter.
    if (!level || (level.quality === 'full' && forced)) return;
    setStepped(stepDown(level));
    if (level.quality === 'full') setNotice(true);
  }, [level, forced]);
  const handleReady = useCallback(() => setReadyFor(sceneKey), [sceneKey]);
  const handleFail = useCallback(() => setFailure({ key: sceneKey, reload: true }), [sceneKey]);
  // Phones drop WebGL contexts under memory pressure. The sheet waits for it, or offers a retry.
  const handleLost = useCallback(() => {
    losses.current += 1;
    setFailure({ key: sceneKey, reload: false });
    // Losing it twice means the device is short of graphics memory: come back lighter.
    if (losses.current > 1) handleSlow();
  }, [sceneKey, handleSlow]);
  const handleRestored = useCallback(() => setAttempt((value) => value + 1), []);

  const retry = () => {
    if (unsupported) recheckDevice();
    else if (failure?.reload) window.location.reload();
    else setAttempt((value) => value + 1);
  };

  const pick = (next: Quality) => {
    losses.current = 0;
    setStepped(null);
    setNotice(false);
    setFailure(null);
    if (next !== quality || failed) setAttempt((value) => value + 1);
    chooseView(next);
  };

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(false), 9000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Load the scene when the sheet is near the screen, and pause it when it is not.
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        setVisible(entry.isIntersecting);
        if (entry.isIntersecting) setNear(true);
      },
      { rootMargin: '120px' },
    );
    observer.observe(sheet);
    return () => observer.disconnect();
  }, []);

  // Turn the scroll position into a story position. Smooth scrolling is for the full view only, and
  // reduced motion (or no 3D) gets plain scroll events.
  const scrolling = !detected
    ? null
    : calm || !quality
      ? 'plain'
      : quality === 'full'
        ? 'smooth'
        : 'tracked';
  useEffect(() => {
    const story = storyRef.current;
    const sheet = sheetRef.current;
    if (!scrolling || !story || !sheet) return;

    let frame = 0;
    let cancelled = false;
    let release = noop;
    let last = { y: window.scrollY, at: performance.now() };

    const update = () => {
      frame = 0;
      const panels = Array.from(story.querySelectorAll<HTMLElement>('[data-stage]'));
      const rects = panels.map((panel) => panel.getBoundingClientRect());
      const first = rects[0];
      if (!first) return;

      const { focus } = measure(sheet);
      // Stay on the overview until the first panel has been scrolled towards.
      const rest = first.top + window.scrollY - focus;
      const height = window.innerHeight;
      const value = progressFromPanels(
        rects,
        focus,
        Math.min(Math.max(rest, 40), height * 0.6),
        height * 0.3,
      );
      const current = Math.round(value);

      const now = performance.now();
      const speed = (window.scrollY - last.y) / Math.max(16, now - last.at);
      last = { y: window.scrollY, at: now };

      const signals = signalsRef.current;
      signals.progress = value;
      signals.velocity = Math.max(-1, Math.min(1, speed / 3));
      signals.inset = window.matchMedia(DESKTOP).matches ? (footRef.current?.offsetHeight ?? 0) : 0;
      sheet.style.setProperty('--progress', (value / STAGE_COUNT).toFixed(4));
      // Past the last stage the sheet fades as it leaves, instead of hanging over what follows.
      const end = story.parentElement?.getBoundingClientRect().bottom ?? height;
      const exit = Math.min(1, Math.max(0, (height - end) / (height * 0.3)));
      sheet.style.setProperty('--exit', exit.toFixed(3));

      panels.forEach((panel, index) => {
        panel.toggleAttribute('data-active', index + 1 === current);
        // Reveal as soon as a panel comes into view, well before it is the active one.
        const box = rects[index];
        if (box && box.top < height * 0.88) panel.setAttribute('data-seen', '');
      });
      setStage(current);
      signals.wake();
    };
    const schedule = () => {
      frame ||= window.requestAnimationFrame(update);
    };
    const listen = () => {
      window.addEventListener('scroll', schedule, { passive: true });
      release = () => window.removeEventListener('scroll', schedule);
    };

    if (scrolling === 'plain') listen();
    else {
      bindScroll({ smooth: scrolling === 'smooth', onScroll: schedule })
        .then((stop) => {
          if (cancelled) stop();
          else release = stop;
        })
        // Offline or blocked: plain scroll events still drive the story.
        .catch(() => {
          if (!cancelled) listen();
        });
    }
    window.addEventListener('resize', schedule);
    schedule();

    return () => {
      cancelled = true;
      release();
      window.removeEventListener('resize', schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [scrolling]);

  // A mouse tilts the camera a little; choices in the cut explorer reach the cutting hall.
  const live = quality !== null;
  useEffect(() => {
    if (!live) return;
    const move = (event: globalThis.PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const signals = signalsRef.current;
      signals.pointerX = (event.clientX / window.innerWidth) * 2 - 1;
      signals.pointerY = 1 - (event.clientY / window.innerHeight) * 2;
      signals.wake();
    };
    const picked = () => {
      signalsRef.current.picks += 1;
      signalsRef.current.wake();
    };
    if (!calm) window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener(PICK_EVENT, picked);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener(PICK_EVENT, picked);
    };
  }, [live, calm]);

  const goTo = (target: number) => {
    const sheet = sheetRef.current;
    const panel = storyRef.current?.querySelector<HTMLElement>(`[data-stage="${target}"]`);
    if (!sheet || !panel) return;
    const box = panel.getBoundingClientRect();
    const { covered } = measure(sheet);
    const spare = Math.max(0, window.innerHeight - covered - box.height);
    window.scrollTo({
      top: window.scrollY + box.top - covered - spare / 2,
      behavior: calm || !quality ? 'auto' : 'smooth',
    });
  };

  const crosshair = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--cx', `${event.clientX - box.left}px`);
    event.currentTarget.style.setProperty('--cy', `${event.clientY - box.top}px`);
  };

  const stationNames = [
    blueprint('intake'),
    blueprint('rail'),
    blueprint('chill'),
    blueprint('cutting'),
    blueprint('dispatch'),
  ];
  const stageKey = STAGES[stage - 1];

  return (
    <div className="experience">
      <div className="experience-hero">{hero}</div>

      <div ref={sheetRef} className="experience-stage" data-active-stage={stage}>
        <div className="sheet">
          <div className="sheet-view" onPointerMove={live ? crosshair : undefined}>
            {quality && (
              <>
                <div
                  className="sheet-layer sheet-canvas"
                  data-ready={ready ? '' : undefined}
                  role="img"
                  aria-label={hud('sceneAlt')}
                >
                  {near && (
                    <SceneBoundary key={sceneKey} onFail={handleFail}>
                      <Scene
                        quality={quality}
                        detail={level?.detail ?? 0}
                        calm={calm}
                        running={visible && !failed}
                        stage={stage}
                        stationNames={stationNames}
                        tags={STAGES.map((key) => line(`${key}.tag`))}
                        holdingTag={line('chill.holdingTag')}
                        routeTag={line('dispatch.route')}
                        signalsRef={signalsRef}
                        xRef={xRef}
                        zRef={zRef}
                        labelsRef={labelsRef}
                        onReady={handleReady}
                        onSlow={handleSlow}
                        onLost={handleLost}
                        onRestored={handleRestored}
                      />
                    </SceneBoundary>
                  )}
                </div>
                <div ref={labelsRef} className="sheet-layer sheet-labels" aria-hidden="true" />
                <span className="crosshair" aria-hidden="true" />
                <span ref={xRef} className="axis-tag axis-x" aria-hidden="true" />
                <span ref={zRef} className="axis-tag axis-z" aria-hidden="true" />
              </>
            )}

            {detected && !unsupported && !failed && !ready && (
              <p className="sheet-state sheet-loading">{hud('loading')}</p>
            )}
            {(failed || unsupported) && (
              <div className="sheet-state" role="status">
                <p>{hud(unsupported ? 'unavailable' : 'paused')}</p>
                <button type="button" className="sheet-retry" onClick={retry}>
                  {hud('retry')}
                </button>
              </div>
            )}
          </div>

          <p className="sheet-notice" role="status">
            {notice && <span>{hud('auto.lite')}</span>}
          </p>

          <div ref={footRef} className="sheet-foot">
            <nav className="ruler" aria-label={hud('progress')}>
              <span className="ruler-ticks" aria-hidden="true" />
              <span className="ruler-fill" aria-hidden="true" />
              <ol>
                {STAGES.map((key, index) => (
                  <li key={key} style={{ '--at': (index + 1) / STAGE_COUNT } as CSSProperties}>
                    <button
                      type="button"
                      aria-current={stage === index + 1 ? 'step' : undefined}
                      data-done={stage > index + 1 ? '' : undefined}
                      aria-label={hud('goTo', { number: index + 1, name: line(`${key}.name`) })}
                      onClick={() => goTo(index + 1)}
                    >
                      {index + 1}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>

            <div className="title-block">
              <p className="title-cell title-name">
                <strong>HUMURA Trading Ltd</strong>
                <span>
                  {hud('drawing')}
                  <span className="title-site">, {hud('site')}</span>
                </span>
              </p>
              <p className="title-cell title-stage">
                <span>
                  {stageKey
                    ? hud('sheet', { current: stage, total: STAGE_COUNT })
                    : hud('wholeLine')}
                </span>
                <strong>{stageKey ? line(`${stageKey}.name`) : hud('overview')}</strong>
              </p>
              {!unsupported && (
                <div className="title-cell title-view">
                  <span id={viewLabel}>{hud('view')}</span>
                  <div className="view-switch" role="group" aria-labelledby={viewLabel}>
                    {VIEWS.map((view) => {
                      const unavailable = calm && view.quality === 'full';
                      return (
                        <button
                          key={view.quality}
                          type="button"
                          aria-pressed={quality === view.quality}
                          aria-label={hud(`views.${view.quality}`)}
                          aria-describedby={unavailable ? viewNote : undefined}
                          title={unavailable ? hud('reducedMotion') : hud(`views.${view.quality}`)}
                          disabled={!detected || unavailable}
                          onClick={() => pick(view.quality)}
                        >
                          {view.text}
                        </button>
                      );
                    })}
                  </div>
                  {calm && (
                    <p id={viewNote} className="view-note">
                      {hud('reducedMotion')}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div ref={storyRef} className="experience-story" data-quality={quality ?? undefined}>
        {children}
      </div>
    </div>
  );
}
