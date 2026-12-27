import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  beefSide,
  HOOK_X,
  lambCarcass,
  outlineShell,
  tagBand,
  tagCheck,
  tagPlate,
} from './carcasses';

function bounds(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox();
  return geometry.boundingBox as THREE.Box3;
}

/** Positive when the faces of a closed mesh point outwards. */
function signedVolume(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex() as THREE.BufferAttribute;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let volume = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1));
    c.fromBufferAttribute(position, index.getX(i + 2));
    volume += a.dot(b.cross(c)) / 6;
  }
  return volume;
}

/** Where the hooks hang, above the floor. */
const HOCK_HEIGHT = 1.81;

describe('the carcasses on the rail', () => {
  it('hang clear of the floor', () => {
    for (const shape of [beefSide(), lambCarcass()]) {
      expect(HOCK_HEIGHT + bounds(shape).min.y).toBeGreaterThan(0.15);
      expect(bounds(shape).max.y).toBeLessThan(0.05);
    }
  });

  it('leave room between the two sides on one trolley', () => {
    const side = bounds(beefSide());
    expect(HOOK_X + side.min.x).toBeGreaterThan(0.01);
    expect(HOOK_X - side.max.x).toBeGreaterThan(0.01);
  });

  it('spread a whole carcass across both hooks', () => {
    const lamb = bounds(lambCarcass());
    expect(lamb.min.x).toBeLessThan(-HOOK_X);
    expect(lamb.max.x).toBeGreaterThan(HOOK_X);
  });

  it('never reach the inspection posts, half a metre to each side of them', () => {
    for (const shape of [beefSide(), lambCarcass()]) {
      expect(bounds(shape).max.z).toBeLessThan(0.3);
      expect(bounds(shape).min.z).toBeGreaterThan(-0.3);
    }
  });

  it('face outwards, with an outline shell just outside them', () => {
    for (const shape of [beefSide(), lambCarcass()]) {
      expect(signedVolume(shape)).toBeGreaterThan(0.01);
      expect(signedVolume(outlineShell(shape, 0.012))).toBeGreaterThan(signedVolume(shape));
    }
  });
});

describe('the inspection tag', () => {
  it('fits between the two hooks of a trolley', () => {
    expect(bounds(tagPlate()).max.x).toBeLessThan(HOOK_X - 0.08);
  });

  it('keeps its status band and check mark on the face of the plate', () => {
    const plate = bounds(tagPlate());
    for (const part of [tagBand(), tagCheck()]) {
      const box = bounds(part);
      expect(box.min.x).toBeGreaterThan(plate.min.x);
      expect(box.max.x).toBeLessThan(plate.max.x);
      expect(box.min.y).toBeGreaterThan(plate.min.y);
      expect(box.max.y).toBeLessThan(plate.max.y);
      expect(box.max.z).toBeGreaterThan(0.01);
    }
  });
});
