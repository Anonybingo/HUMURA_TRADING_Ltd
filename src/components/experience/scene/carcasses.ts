/**
 * The load on the overhead rail: dressed carcasses as smooth, clean forms, and the inspection tag
 * plate that hangs on each trolley. Shapes only, built in the browser; the rail moves them.
 *
 * Each carcass is a stack of rounded cross-sections ("rings") from the hock downwards, so it reads as
 * a solid sculpted form from any angle. Its origin is the point that rests in the hook.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Height, centre across, half width, half depth, and how far the centre stands forward. */
type Ring = readonly [y: number, x: number, rx: number, rz: number, z?: number];

const INK = '#0f172a';
/** Where the two hooks of a trolley are, either side of its centre. */
export const HOOK_X = 0.27;

/** A closed, smooth solid through the rings. `square` above 2 flattens the faces of each section. */
function loft(rings: readonly Ring[], segments = 22, square = 2.4) {
  const centres = new THREE.CatmullRomCurve3(
    rings.map(([y, x, , , z = 0]) => new THREE.Vector3(x, y, z)),
    false,
    'catmullrom',
  );
  const radii = new THREE.CatmullRomCurve3(
    rings.map(([, , rx, rz]) => new THREE.Vector3(rx, rz, 0)),
    false,
    'catmullrom',
  );
  const rows = (rings.length - 1) * 4;
  const positions: number[] = [];
  const index: number[] = [];
  const centre = new THREE.Vector3();
  const radius = new THREE.Vector3();
  const rounded = (value: number) => Math.sign(value) * Math.abs(value) ** (2 / square);

  for (let i = 0; i <= rows; i += 1) {
    centres.getPoint(i / rows, centre);
    radii.getPoint(i / rows, radius);
    const rx = Math.max(radius.x, 0.0005);
    const rz = Math.max(radius.y, 0.0005);
    for (let j = 0; j < segments; j += 1) {
      const angle = (j / segments) * Math.PI * 2;
      positions.push(
        centre.x + rounded(Math.cos(angle)) * rx,
        centre.y,
        centre.z + rounded(Math.sin(angle)) * rz,
      );
    }
  }
  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < segments; j += 1) {
      const a = i * segments + j;
      const b = i * segments + ((j + 1) % segments);
      index.push(a, b, b + segments, a, b + segments, a + segments);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function merge(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

const mirrored = (rings: readonly Ring[]): Ring[] =>
  rings.map(([y, x, rx, rz, z]) => [y, -x, rx, rz, z]);

/** One side of beef, split lengthways: shank, round, loin, ribs, shoulder and neck. */
export function beefSide() {
  // A half carcass is broad and fairly flat, with a fuller round and shoulder.
  const body: Ring[] = [
    [0.035, 0, 0.001, 0.001],
    [0.02, 0, 0.034, 0.034],
    [-0.1, 0.004, 0.04, 0.04],
    [-0.2, 0.002, 0.07, 0.056],
    [-0.32, -0.004, 0.158, 0.08],
    [-0.46, -0.004, 0.192, 0.087],
    [-0.61, 0.008, 0.18, 0.084],
    [-0.76, 0.022, 0.154, 0.07],
    [-0.93, 0.006, 0.173, 0.075],
    [-1.11, -0.006, 0.189, 0.082],
    [-1.27, 0.002, 0.19, 0.088],
    [-1.4, 0.022, 0.145, 0.08],
    [-1.49, 0.046, 0.09, 0.064],
    [-1.57, 0.056, 0.062, 0.05],
    [-1.6, 0.056, 0.001, 0.001],
  ];
  // The foreshank, folded against the brisket.
  const foreleg: Ring[] = [
    [-1.09, -0.08, 0.001, 0.001, 0.06],
    [-1.14, -0.1, 0.05, 0.034, 0.064],
    [-1.27, -0.152, 0.04, 0.032, 0.068],
    [-1.36, -0.176, 0.028, 0.026, 0.062],
    [-1.41, -0.182, 0.024, 0.024, 0.06],
    [-1.425, -0.183, 0.001, 0.001, 0.06],
  ];
  return merge([loft(body, 24, 2.8), loft(foreleg, 14)]);
}

/** A whole small carcass (sheep or goat), its hind legs spread across both hooks. */
export function lambCarcass() {
  const leg: Ring[] = [
    [0.035, -HOOK_X, 0.001, 0.001],
    [0.02, -HOOK_X, 0.027, 0.027],
    [-0.08, -0.255, 0.03, 0.03],
    [-0.18, -0.214, 0.052, 0.046],
    [-0.3, -0.14, 0.092, 0.074],
    [-0.43, -0.085, 0.098, 0.082],
    [-0.56, -0.05, 0.062, 0.064],
    [-0.6, -0.045, 0.001, 0.001],
  ];
  const trunk: Ring[] = [
    [-0.34, 0, 0.001, 0.001],
    [-0.39, 0, 0.12, 0.08],
    [-0.5, 0, 0.155, 0.1],
    [-0.66, 0, 0.128, 0.088],
    [-0.82, 0, 0.168, 0.11],
    [-0.96, 0, 0.165, 0.1],
    [-1.05, 0, 0.11, 0.078],
    [-1.12, 0, 0.054, 0.048],
    [-1.21, 0, 0.042, 0.04],
    [-1.222, 0, 0.001, 0.001],
  ];
  // The forelegs, folded flat against the chest: a ridge on each side, inside the outline.
  const foreleg: Ring[] = [
    [-0.78, 0.105, 0.001, 0.001, 0.076],
    [-0.83, 0.104, 0.038, 0.03, 0.082],
    [-0.93, 0.082, 0.026, 0.028, 0.092],
    [-1, 0.064, 0.02, 0.022, 0.082],
    [-1.02, 0.06, 0.001, 0.001, 0.078],
  ];
  return merge([
    loft(leg, 16),
    loft(mirrored(leg), 16),
    loft(trunk),
    loft(foreleg, 12),
    loft(mirrored(foreleg), 12),
  ]);
}

/**
 * A copy pushed out along its normals. Drawn from the inside in ink, it gives the form the same dark
 * outline as the rest of the drawing, from every angle.
 */
export function outlineShell(geometry: THREE.BufferGeometry, by: number) {
  const shell = geometry.clone();
  const position = shell.getAttribute('position');
  const normal = shell.getAttribute('normal');
  for (let i = 0; i < position.count; i += 1) {
    position.setXYZ(
      i,
      position.getX(i) + normal.getX(i) * by,
      position.getY(i) + normal.getY(i) * by,
      position.getZ(i) + normal.getZ(i) * by,
    );
  }
  return shell;
}

function painted(geometry: THREE.BufferGeometry, colour: string) {
  const { r, g, b } = new THREE.Color(colour);
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colours.set([r, g, b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/** The tag plate: white card, ink border and a batch barcode. The status band is drawn separately. */
export function tagPlate() {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const bars = [-0.12, -0.096, -0.079, -0.05, -0.024, 0.002, 0.018, 0.046, 0.072, 0.1, 0.12];
  return merge([
    painted(box(0.36, 0.26, 0.02, 0, 0, 0), '#ffffff'),
    ...[0.123, -0.123].map((y) => painted(box(0.36, 0.014, 0.004, 0, y, 0.012), INK)),
    ...[0.173, -0.173].map((x) => painted(box(0.014, 0.26, 0.004, x, 0, 0.012), INK)),
    ...bars.map((x, i) =>
      painted(box(i % 3 === 0 ? 0.016 : 0.008, 0.072, 0.004, x, 0.052, 0.012), INK),
    ),
  ]);
}

/** The lower band of the tag, whose colour says whether the batch has passed inspection. */
export function tagBand() {
  return new THREE.BoxGeometry(0.3, 0.085, 0.004).translate(0, -0.06, 0.014);
}

/** A check mark over the band, shown once the batch has passed. */
export function tagCheck() {
  const stroke = (length: number, turn: number, x: number, y: number) =>
    new THREE.BoxGeometry(length, 0.017, 0.004).rotateZ(turn).translate(x, y, 0.018);
  return merge([
    stroke(0.05, -Math.PI / 4, -0.028, -0.067),
    stroke(0.09, Math.PI / 4, 0.016, -0.056),
  ]);
}
