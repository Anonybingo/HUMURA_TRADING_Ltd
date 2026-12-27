/** Browser-side store for the landing page's view (3D or Lite). */
import {
  asQuality,
  parseQualityOverride,
  readDeviceSignals,
  resolveQuality,
  type DeviceSignals,
  type Quality,
  type Resolved,
} from '@/lib/experience/quality';

/** Keeps the visitor's choice for this browser tab, so a reload or language switch keeps it. */
const STORAGE_KEY = 'humura.view';

/* Probing WebGL creates a context, so the device is checked once and then remembered. */
let signals: DeviceSignals | null = null;
let cache: Resolved | null = null;
/** `?quality=` as it was when the page was opened, or the last use of the view switch. */
let choice: Quality | null | undefined;
const listeners = new Set<() => void>();

function initialChoice(): Quality | null {
  const fromAddress = parseQualityOverride(window.location.search);
  if (fromAddress) return fromAddress;
  try {
    return asQuality(window.sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function detectedQuality(): Resolved {
  if (choice === undefined) choice = initialChoice();
  signals ??= readDeviceSignals();
  cache ??= resolveQuality(signals, choice);
  return cache;
}

function refresh() {
  cache = null;
  listeners.forEach((listener) => listener());
}

/** The view switch: an explicit choice by the visitor, which automatic step-downs then respect. */
export function chooseView(quality: Quality) {
  choice = quality;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, quality);
  } catch {
    // Private browsing: the choice lasts until the page is closed.
  }
  refresh();
}

/** Checks the device again, for the retry button shown when 3D cannot be drawn. */
export function recheckDevice() {
  signals = null;
  refresh();
}

export function subscribeQuality(onChange: () => void) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const handle = () => {
    signals = null;
    refresh();
  };
  listeners.add(onChange);
  motion.addEventListener('change', handle);
  return () => {
    listeners.delete(onChange);
    motion.removeEventListener('change', handle);
  };
}
