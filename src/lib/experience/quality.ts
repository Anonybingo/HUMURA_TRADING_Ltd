/**
 * Which version of the landing experience a device gets. Both are live, interactive 3D:
 *  - full: the line with shadows and reflections ("3D" on the view switch)
 *  - lite: a lighter line that draws at full rate only while something changes ("Lite")
 * Nothing falls back to a flat drawing. Only a browser without WebGL 2 gets neither.
 */
export type Quality = 'full' | 'lite';

/**
 * How much Lite has given up to keep up: 0 nothing; 1 draws one pixel per CSS pixel, and only when
 * something changes; 2 draws smaller still, without the mist.
 */
export type Detail = 0 | 1 | 2;

export type Level = { quality: Quality; detail: Detail };

export type DeviceSignals = {
  reducedMotion: boolean;
  saveData: boolean;
  effectiveType: string | undefined;
  webgl: 'ok' | 'software' | 'none';
  /** Graphics known to struggle with shadows and reflections. */
  modestGpu: boolean;
  deviceMemory: number | undefined;
  cores: number | undefined;
  coarsePointer: boolean;
  viewportWidth: number;
  /** Any iPhone, iPad or iPod, including one asking for the desktop site. */
  isAppleMobile: boolean;
};

/**
 * Safari never says which model it runs on, so this only asks "is it an iPhone, iPad or iPod?".
 * iPadOS, and iPhones on "Request Desktop Website", call themselves a Macintosh but have touch.
 */
export function isAppleMobileDevice(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}

/** Older Intel chips (HD and UHD Graphics) and software rendering, by the name WebGL reports. */
export function isModestGpu(renderer: string): boolean {
  return /intel(\(r\))? u?hd graphics|swiftshader|llvmpipe|softpipe|basic render/i.test(renderer);
}

/** Where a visitor who has not chosen starts. */
export function chooseQuality(signals: DeviceSignals): Quality {
  const { reducedMotion, saveData, effectiveType, webgl, modestGpu, deviceMemory, cores } = signals;
  if (reducedMotion || saveData || webgl !== 'ok' || modestGpu) return 'lite';
  if (effectiveType === 'slow-2g' || effectiveType === '2g') return 'lite';

  // Phones, tablets and small windows. WebKit also caps the core count on iOS and hides memory, so
  // those figures say nothing about an iPhone or iPad.
  if (signals.isAppleMobile || signals.coarsePointer || signals.viewportWidth < 768) return 'lite';

  return (deviceMemory ?? 8) <= 4 || (cores ?? 8) <= 4 ? 'lite' : 'full';
}

/** How light Lite starts, before any frame has been timed. */
export function startingDetail({ webgl, deviceMemory }: DeviceSignals): Detail {
  if (webgl === 'software') return 2;
  return deviceMemory !== undefined && deviceMemory <= 2 ? 1 : 0;
}

/** `?quality=lite|full` lets you check each version on any device. */
export function parseQualityOverride(search: string): Quality | null {
  return asQuality(new URLSearchParams(search).get('quality'));
}

export function asQuality(value: string | null): Quality | null {
  return value === 'full' || value === 'lite' ? value : null;
}

/** Why a view cannot be offered: the full view under reduced motion, or both without WebGL 2. */
export type Blocked = 'reducedMotion' | 'noWebgl' | null;

export type Resolved = Level & { forced: boolean; blocked: Blocked };

/**
 * Combines the device check with a choice made by the visitor (the view switch or `?quality=`).
 * A choice never forces motion on someone who asked for less.
 */
export function resolveQuality(signals: DeviceSignals, choice: Quality | null): Resolved {
  const detail = startingDetail(signals);
  // Nothing can be drawn: the page shows a short note instead.
  if (signals.webgl === 'none') {
    return { quality: 'lite', detail, forced: true, blocked: 'noWebgl' };
  }
  // Reduced motion stays on the calm, lighter line, whatever was chosen before.
  if (signals.reducedMotion) {
    return { quality: 'lite', detail, forced: true, blocked: 'reducedMotion' };
  }
  if (choice) return { quality: choice, detail, forced: true, blocked: null };
  return { quality: chooseQuality(signals), detail, forced: false, blocked: null };
}

/** The next lighter setting when frames are too slow. There is nothing below the lightest Lite. */
export function stepDown({ quality, detail }: Level): Level {
  if (quality === 'full') return { quality: 'lite', detail };
  return { quality: 'lite', detail: detail === 0 ? 1 : 2 };
}

/**
 * Judges whether the 3D line keeps up, from the time between frames drawn while it is animating. A gap
 * of 1.5 seconds or more is a pause (an idle or hidden canvas) and starts a short settling period that
 * is not counted. A shorter freeze is slowness like any other, so it is counted. The verdict uses the
 * middle frame time of a full window, so a few spikes change nothing.
 */
export function createFrameBudget(limitMs: number, window = 90, settle = 20) {
  let last: number | null = null;
  let settling = settle;
  let freezes = 0;
  let samples: number[] = [];

  /** Returns true when the frames have been too slow for long enough. */
  return (now: number, visible: boolean): boolean => {
    const gap = last === null ? Number.POSITIVE_INFINITY : now - last;
    last = now;
    if (!visible || gap >= 1500) {
      freezes = 0;
      settling = settle;
      return false;
    }
    // Many freezes in a row, with nothing quick between them, is decided without a full window.
    freezes = gap > 250 ? freezes + 1 : 0;
    if (freezes >= 12) {
      freezes = 0;
      return true;
    }
    if (settling > 0) {
      settling -= 1;
      return false;
    }
    samples.push(gap);
    if (samples.length < window) return false;
    const median = [...samples].sort((a, b) => a - b)[Math.floor(window / 2)] ?? 0;
    samples = [];
    return median > limitMs;
  };
}

function probeWebgl(): Pick<DeviceSignals, 'webgl' | 'modestGpu'> {
  /** The graphics renderer's name, or null if no context can be made. */
  const probe = (failIfSlow: boolean): string | null => {
    const gl = document
      .createElement('canvas')
      .getContext('webgl2', { failIfMajorPerformanceCaveat: failIfSlow });
    if (!gl) return null;
    let renderer = String(gl.getParameter(gl.RENDERER));
    // Chrome and Safari only name the chip through this extension; Firefox already does above.
    if (renderer === 'WebKit WebGL') {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      if (info) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return renderer;
  };
  try {
    const fast = probe(true);
    if (fast !== null) return { webgl: 'ok', modestGpu: isModestGpu(fast) };
    return probe(false) === null
      ? { webgl: 'none', modestGpu: false }
      : { webgl: 'software', modestGpu: true };
  } catch {
    return { webgl: 'none', modestGpu: false };
  }
}

/** Browser only. */
export function readDeviceSignals(): DeviceSignals {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  return {
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    saveData: nav.connection?.saveData === true,
    effectiveType: nav.connection?.effectiveType,
    ...probeWebgl(),
    deviceMemory: nav.deviceMemory,
    cores: nav.hardwareConcurrency || undefined,
    coarsePointer: matchMedia('(pointer: coarse)').matches,
    viewportWidth: window.innerWidth,
    isAppleMobile: isAppleMobileDevice(nav.userAgent, nav.maxTouchPoints || 0),
  };
}
