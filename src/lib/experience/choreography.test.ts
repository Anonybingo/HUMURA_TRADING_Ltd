import { describe, expect, it } from 'vitest';
import { cameraAt, progressFromPanels, STAGE_COUNT, STATION_X } from './choreography';

const distance = (view: ReturnType<typeof cameraAt>) =>
  Math.hypot(...view.position.map((value, i) => value - (view.target[i] as number)));

describe('cameraAt', () => {
  it('looks at each station at its stage', () => {
    const xs = [STATION_X.intake, STATION_X.rail, STATION_X.chill, STATION_X.cutting];
    xs.forEach((x, index) => expect(cameraAt(index + 1, 1.6).target[0]).toBeCloseTo(x));
    // The last view leans ahead of the truck so the road to Kigali stays in frame.
    expect(cameraAt(5, 1.6).target[0]).toBeCloseTo(STATION_X.truck + 0.8);
  });

  it('starts further out than any stage', () => {
    const overview = distance(cameraAt(0, 1.6));
    for (let stage = 1; stage <= STAGE_COUNT; stage += 1) {
      expect(distance(cameraAt(stage, 1.6))).toBeLessThan(overview);
    }
  });

  it('backs away on narrow canvases', () => {
    expect(distance(cameraAt(3, 0.7))).toBeGreaterThan(distance(cameraAt(3, 1.6)));
  });

  it('clamps out-of-range and non-numeric input', () => {
    expect(cameraAt(-4, 1.6)).toEqual(cameraAt(0, 1.6));
    expect(cameraAt(99, 1.6)).toEqual(cameraAt(5, 1.6));
    expect(cameraAt(Number.NaN, 1.6)).toEqual(cameraAt(0, 1.6));
  });
});

describe('progressFromPanels', () => {
  /* Five 800px panels, the first starting 1000px down the page, seen at a scroll offset. */
  const panels = (scroll: number, height = 800) =>
    Array.from({ length: 5 }, (_, i) => ({
      top: 1000 + i * height - scroll,
      bottom: 1000 + (i + 1) * height - scroll,
    }));
  const at = (scroll: number, height = 800, inset?: number) =>
    progressFromPanels(panels(scroll, height), 400, 480, inset);

  it('is 0 before the story starts and with no panels', () => {
    expect(at(0)).toBe(0);
    expect(progressFromPanels([], 400, 100)).toBe(0);
  });

  it('rests on each stage while its panel is being read', () => {
    for (let stage = 1; stage <= 5; stage += 1) {
      const centred = 1000 + (stage - 1) * 800 + 400 - 400;
      expect(at(centred)).toBe(stage);
      expect(at(centred - 100)).toBe(stage);
      expect(at(centred + 100)).toBe(stage);
    }
  });

  it('travels between stages and never goes backwards', () => {
    let previous = 0;
    for (let scroll = 0; scroll <= 6000; scroll += 25) {
      const value = at(scroll);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
    expect(previous).toBe(5);
    expect(at(1400)).toBeGreaterThan(1);
    expect(at(1400)).toBeLessThan(2);
  });

  it('rests longer on tall panels when the travel is capped', () => {
    const nearTop = 1000 + 3 * 2000 + 300 - 400; // 300px into the fourth of five 2000px panels
    expect(at(nearTop, 2000)).toBeLessThan(4);
    expect(at(nearTop, 2000, 250)).toBe(4);
  });
});
