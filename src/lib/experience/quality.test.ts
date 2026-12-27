import { describe, expect, it } from 'vitest';
import {
  asQuality,
  chooseQuality,
  createFrameBudget,
  isAppleMobileDevice,
  isModestGpu,
  parseQualityOverride,
  resolveQuality,
  startingDetail,
  stepDown,
  type DeviceSignals,
} from './quality';

const desktop: DeviceSignals = {
  reducedMotion: false,
  saveData: false,
  effectiveType: '4g',
  webgl: 'ok',
  modestGpu: false,
  deviceMemory: 8,
  cores: 8,
  coarsePointer: false,
  viewportWidth: 1440,
  isAppleMobile: false,
};
const with_ = (change: Partial<DeviceSignals>): DeviceSignals => ({ ...desktop, ...change });

/** What Safari on an iPhone XR reports: two cores, no memory figure, no network information. */
const iphone = with_({
  isAppleMobile: true,
  cores: 2,
  deviceMemory: undefined,
  effectiveType: undefined,
  coarsePointer: true,
  viewportWidth: 414,
});

const UA = {
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iosChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
  ipod: 'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15',
  macintosh:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  android:
    'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
};

describe('isAppleMobileDevice', () => {
  it.each([
    ['an iPhone', UA.iphone, 5],
    ['Chrome on an iPhone', UA.iosChrome, 5],
    ['an iPod', UA.ipod, 5],
    ['an iPad or iPhone asking for the desktop site', UA.macintosh, 5],
  ])('recognises %s', (_, userAgent, touches) => {
    expect(isAppleMobileDevice(userAgent, touches)).toBe(true);
  });

  it.each([
    ['a Mac', UA.macintosh, 0],
    ['an Android phone', UA.android, 5],
    ['a Windows laptop with a touch screen', UA.windows, 10],
  ])('does not take %s for one', (_, userAgent, touches) => {
    expect(isAppleMobileDevice(userAgent, touches)).toBe(false);
  });
});

describe('isModestGpu', () => {
  it.each([
    [
      'Intel HD 520 in Chrome or Brave',
      'ANGLE (Intel, Intel(R) HD Graphics 520 (0x00001916) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ],
    ['Intel UHD 620', 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0)'],
    ['Firefox on Intel HD', 'ANGLE (Intel, Intel(R) HD Graphics Direct3D11 vs_5_0), or similar'],
    ['an old Mac', 'Intel HD Graphics 4000 OpenGL Engine'],
    ['SwiftShader', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader)'],
    ['llvmpipe', 'llvmpipe (LLVM 15.0.7, 256 bits)'],
    ['the Windows fallback driver', 'ANGLE (Microsoft, Microsoft Basic Render Driver)'],
  ])('counts %s', (_, renderer) => {
    expect(isModestGpu(renderer)).toBe(true);
  });

  it.each([
    ['Intel Iris Xe', 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0)'],
    ['an NVIDIA card', 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)'],
    ['an AMD chip', 'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0)'],
    ['an Apple chip', 'Apple GPU'],
    ['a hidden name', 'WebKit WebGL'],
  ])('does not count %s', (_, renderer) => {
    expect(isModestGpu(renderer)).toBe(false);
  });
});

describe('chooseQuality', () => {
  it('gives a capable desktop the full scene', () => {
    expect(chooseQuality(desktop)).toBe('full');
  });

  it('does not require the optional hints that some browsers hide', () => {
    expect(
      chooseQuality(with_({ deviceMemory: undefined, cores: undefined, effectiveType: undefined })),
    ).toBe('full');
  });

  it('starts an iPhone on the lighter 3D line although Safari reports two cores', () => {
    expect(chooseQuality(iphone)).toBe('lite');
  });

  it('starts an iPad in desktop mode on the lighter 3D line', () => {
    const ipad = with_({
      isAppleMobile: isAppleMobileDevice(UA.macintosh, 5),
      cores: 8,
      deviceMemory: undefined,
      coarsePointer: false,
      viewportWidth: 1180,
    });
    expect(chooseQuality(ipad)).toBe('lite');
  });

  it.each([
    ['reduced motion', { reducedMotion: true }],
    ['data saver', { saveData: true }],
    ['software WebGL', { webgl: 'software' as const }],
    ['a modest graphics chip', { modestGpu: true }],
    ['2G', { effectiveType: '2g' }],
    ['slow 2G', { effectiveType: 'slow-2g' }],
    ['2 GB of memory', { deviceMemory: 2 }],
    ['4 GB of memory', { deviceMemory: 4 }],
    ['4 cores', { cores: 4 }],
    ['a desktop that reports 2 cores, as privacy settings can', { cores: 2 }],
    ['a touch screen', { coarsePointer: true }],
    ['a narrow window', { viewportWidth: 500 }],
    ['an old 2-core Android phone', { cores: 2, coarsePointer: true, viewportWidth: 360 }],
  ])('uses the lighter 3D line for %s', (_, change) => {
    expect(chooseQuality(with_(change))).toBe('lite');
  });
});

describe('the view switch and ?quality=', () => {
  it('reads only full or lite from the query string or storage', () => {
    expect(parseQualityOverride('?quality=lite')).toBe('lite');
    expect(parseQualityOverride('?quality=full')).toBe('full');
    expect(parseQualityOverride('?quality=ultra')).toBeNull();
    expect(parseQualityOverride('')).toBeNull();
    expect(asQuality(null)).toBeNull();
    // The flat drawing is gone: an old link or stored choice falls back to the automatic pick.
    expect(parseQualityOverride('?quality=static')).toBeNull();
    expect(asQuality('static')).toBeNull();
  });

  it.each(['full', 'lite'] as const)('lets an iPhone visitor switch to %s', (choice) => {
    expect(resolveQuality(iphone, choice)).toEqual({
      quality: choice,
      detail: 0,
      forced: true,
      blocked: null,
    });
  });

  it('lets a choice go beyond the automatic pick, including on software WebGL', () => {
    expect(resolveQuality(with_({ webgl: 'software' }), 'full').quality).toBe('full');
    expect(resolveQuality(with_({ modestGpu: true }), 'full').quality).toBe('full');
  });

  it.each(['full', 'lite', null] as const)(
    'keeps reduced motion on the lighter line whatever the choice (%s)',
    (choice) => {
      expect(resolveQuality({ ...iphone, reducedMotion: true }, choice)).toEqual({
        quality: 'lite',
        detail: 0,
        forced: true,
        blocked: 'reducedMotion',
      });
    },
  );

  it('says when there is no WebGL at all, even under reduced motion', () => {
    expect(resolveQuality(with_({ webgl: 'none' }), 'full').blocked).toBe('noWebgl');
    expect(resolveQuality(with_({ webgl: 'none', reducedMotion: true }), null).blocked).toBe(
      'noWebgl',
    );
  });

  it('marks automatic choices as not forced, so they can step down', () => {
    expect(resolveQuality(desktop, null)).toEqual({
      quality: 'full',
      detail: 0,
      forced: false,
      blocked: null,
    });
  });
});

describe('adapting when frames are slow', () => {
  it('starts Lite lighter on software rendering and very little memory', () => {
    expect(startingDetail(desktop)).toBe(0);
    expect(startingDetail(iphone)).toBe(0);
    expect(startingDetail(with_({ deviceMemory: 2 }))).toBe(1);
    expect(startingDetail(with_({ webgl: 'software' }))).toBe(2);
  });

  it('steps from 3D down to Lite, keeping the detail', () => {
    expect(stepDown({ quality: 'full', detail: 0 })).toEqual({ quality: 'lite', detail: 0 });
  });

  it('then lightens Lite itself, and never goes below it', () => {
    let level = stepDown({ quality: 'lite', detail: 0 });
    expect(level).toEqual({ quality: 'lite', detail: 1 });
    level = stepDown(level);
    expect(level).toEqual({ quality: 'lite', detail: 2 });
    expect(stepDown(level)).toEqual({ quality: 'lite', detail: 2 });
  });
});

describe('createFrameBudget', () => {
  /** Feeds frames `gap` ms apart and reports whether the budget ever complained. */
  function run(budget: (now: number, visible: boolean) => boolean, gaps: number[], start = 0) {
    let now = start;
    let slow = false;
    for (const gap of gaps) {
      now += gap;
      slow = budget(now, true) || slow;
    }
    return slow;
  }

  it('accepts a smooth 60 frames a second', () => {
    expect(run(createFrameBudget(45), Array(600).fill(16.7))).toBe(false);
  });

  it('complains after a sustained run of slow frames', () => {
    expect(run(createFrameBudget(45), Array(130).fill(60))).toBe(true);
  });

  it('does not count the pauses between bursts of scrolling', () => {
    // Short bursts with idle gaps of 0.3 to 3 seconds, as when reading and scrolling back.
    const gaps = Array.from({ length: 40 }, (_, i) => [300 + (i % 9) * 300, ...Array(15).fill(17)]);
    expect(run(createFrameBudget(45), gaps.flat())).toBe(false);
  });

  it('ignores a few spikes among good frames', () => {
    const gaps = Array.from({ length: 300 }, (_, i) => (i % 20 === 0 ? 180 : 17));
    expect(run(createFrameBudget(45), gaps)).toBe(false);
  });

  it('does not judge a hidden tab', () => {
    const budget = createFrameBudget(45);
    let now = 0;
    let slow = false;
    for (let i = 0; i < 300; i += 1) slow = budget((now += 1000), false) || slow;
    expect(slow).toBe(false);
  });

  it('is not blinded by freezes between slow frames', () => {
    // A struggling laptop: about 7 frames a second, with a longer freeze every few frames.
    const gaps = Array.from({ length: 200 }, (_, i) => (i % 5 === 4 ? 300 : 137));
    expect(run(createFrameBudget(45), gaps)).toBe(true);
  });

  it('still complains when every frame takes hundreds of milliseconds', () => {
    expect(run(createFrameBudget(45), Array(40).fill(400))).toBe(true);
  });
});
