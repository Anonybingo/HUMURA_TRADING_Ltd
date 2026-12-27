/**
 * Pure maths for the scroll story: where each station stands, where the camera looks at each stage,
 * and how far through the story the page has been scrolled.
 */
export type Vec3 = readonly [number, number, number];

/** Station positions along the line, in metres. The line runs along +x. */
export const STATION_X = { intake: -14, rail: -7, chill: 0, cutting: 7, truck: 14 } as const;
export const STAGE_COUNT = 5;

type Keyframe = { target: Vec3; direction: Vec3; distance: number };

/* Index 0 is the opening view of the whole line; 1 to 5 are the stages. */
const KEYFRAMES: readonly Keyframe[] = [
  { target: [3.1, 0.2, -0.45], direction: [0.64, 0.56, 0.53], distance: 47 },
  { target: [STATION_X.intake, 0.9, -0.3], direction: [0.55, 0.55, 0.63], distance: 14 },
  { target: [STATION_X.rail, 1.7, 0], direction: [-0.35, 0.34, 0.87], distance: 13 },
  { target: [STATION_X.chill, 1.3, 0], direction: [0.62, 0.42, 0.66], distance: 13 },
  { target: [STATION_X.cutting, 1.1, 0], direction: [-0.45, 0.62, 0.64], distance: 12 },
  { target: [STATION_X.truck + 0.8, 1.1, 0], direction: [0.6, 0.4, 0.69], distance: 16.5 },
];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];

/**
 * Camera for a story position between 0 and 5. Narrow canvases back away so the same things stay in
 * frame.
 */
export function cameraAt(progress: number, aspect: number): { position: Vec3; target: Vec3 } {
  const last = KEYFRAMES.length - 1;
  const p = clamp(Number.isFinite(progress) ? progress : 0, 0, last);
  const from = KEYFRAMES[Math.floor(p)] as Keyframe;
  const to = KEYFRAMES[Math.ceil(p)] as Keyframe;
  const t = smooth(p - Math.floor(p));

  const target = mix3(from.target, to.target, t);
  const direction = mix3(from.direction, to.direction, t);
  const length = Math.hypot(...direction) || 1;
  const fit = Math.max(1, 1.1 / clamp(aspect, 0.55, 4));
  const distance = mix(from.distance, to.distance, t) * fit;

  return {
    target,
    position: [
      target[0] + (direction[0] / length) * distance,
      target[1] + (direction[1] / length) * distance,
      target[2] + (direction[2] / length) * distance,
    ],
  };
}

export type PanelRect = { top: number; bottom: number };

/**
 * Story position from the stage panels' viewport rectangles. The value rests on a stage while the
 * focus line is well inside its panel and travels between stages near the edges, so the camera can
 * settle.
 *
 * @param focusY    the reading line, in viewport pixels
 * @param leadIn    how far before the first panel the camera starts to move, in pixels
 * @param maxInset  caps the travelling part at each edge, so tall panels rest for longer
 */
export function progressFromPanels(
  panels: readonly PanelRect[],
  focusY: number,
  leadIn: number,
  maxInset = Number.POSITIVE_INFINITY,
): number {
  const first = panels[0];
  if (!first) return 0;

  const points: Array<readonly [y: number, value: number]> = [[first.top - leadIn, 0]];
  panels.forEach((panel, index) => {
    const height = Math.max(0, panel.bottom - panel.top);
    const inset = Math.min(height * 0.35, maxInset);
    points.push([panel.top + inset, index + 1], [panel.top + height - inset, index + 1]);
  });

  let [previousY, previousValue] = points[0] as (typeof points)[number];
  if (focusY <= previousY) return previousValue;
  for (const [y, value] of points) {
    if (focusY <= y) {
      const span = y - previousY;
      return span > 0 ? mix(previousValue, value, (focusY - previousY) / span) : value;
    }
    [previousY, previousValue] = [y, value];
  }
  return previousValue;
}
