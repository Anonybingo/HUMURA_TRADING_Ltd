'use client';

/**
 * The five stations of the line, as clean industrial abstractions: intake pens and weighbridge, an
 * overhead rail with hooks, frosted blast-chill and cold-holding chambers, a cutting hall and a
 * refrigerated truck with its route. Each is built around its own origin and placed along x by the
 * scene. Static parts are merged by <Baked>; only what moves is separate.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StorySignals } from '../signals';
import {
  beefSide,
  HOOK_X,
  lambCarcass,
  outlineShell,
  tagBand,
  tagCheck,
  tagPlate,
} from './carcasses';
import { Baked, BAKE, Block, Rod, unitBoxEdges, useKit } from './kit';
import { useLoop, useStill } from './motion';
import {
  beltFragment,
  frostFragment,
  frostVertex,
  glassFragment,
  glassVertex,
  lightFragment,
  mistFragment,
  ribbonFragment,
  routeFragment,
  scanFragment,
  uvVertex,
} from './shaders';

const X_AXIS_UP: [number, number, number] = [0, 0, Math.PI / 2];
const Z_AXIS_UP: [number, number, number] = [Math.PI / 2, 0, 0];

/** Chambers of the chill room, relative to the station. */
export const BLAST_X = -1.28;
export const HOLDING_X = 1.28;
const CHAMBER = { width: 2.36, height: 2.75, depth: 3.5 };

const frameStep = (delta: number) => Math.min(delta, 0.1);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** A shader material whose uTime uniform follows the clock. */
function useTimed() {
  const ref = useRef<THREE.ShaderMaterial>(null);
  useLoop((now) => {
    const time = ref.current?.uniforms.uTime;
    if (time) time.value = now;
  });
  return ref;
}

/** Geometry built once for this mount and freed with it. */
function useGeometry<T extends THREE.BufferGeometry>(build: () => T) {
  const geometry = useMemo(() => build(), [build]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

function merge(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

/** A dimension line on the floor, as on a drawing. */
export function Dimension({ width, z = 2.8 }: { width: number; z?: number }) {
  return (
    <group position={[0, 0.012, z]}>
      <Baked>
        <Block at={[0, 0, 0]} size={[width, 0.01, 0.025]} finish="ink" outline={false} />
        <Block at={[-width / 2, 0, 0]} size={[0.025, 0.01, 0.4]} finish="ink" outline={false} />
        <Block at={[width / 2, 0, 0]} size={[0.025, 0.01, 0.4]} finish="ink" outline={false} />
      </Baked>
    </group>
  );
}

/** Flat chevrons showing the direction of travel. */
export function Arrow({ at }: { at: [number, number, number] }) {
  return (
    <group position={at}>
      <Block
        at={[0, 0, -0.16]}
        size={[0.46, 0.02, 0.1]}
        rotation={[0, -0.7, 0]}
        finish="crimson"
        outline={false}
      />
      <Block
        at={[0, 0, 0.16]}
        size={[0.46, 0.02, 0.1]}
        rotation={[0, 0.7, 0]}
        finish="crimson"
        outline={false}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ 1. Intake */

const CYCLE = 9;
const BATCH_KG = 412.5;

/** Where the incoming pallet is, and what the weighbridge reads, at a moment of the loop. */
function weighing(time: number) {
  const t = time % CYCLE;
  const x = t < 3 ? -2.9 * (1 - easeInOut(t / 3)) : t < 6.2 ? 0 : 2.9 * easeInOut((t - 6.2) / 2.8);
  const scale = clamp01(t / 0.35) * clamp01((CYCLE - t) / 0.35);
  const settling = clamp01((t - 2.6) / 1.5);
  const onBridge = Math.abs(x) < 1.1 && t > 2;
  const wobble = Math.sin(time * 23) * 14 * (1 - settling);
  const weight = onBridge ? Math.max(0, BATCH_KG * (1 - Math.exp(-4 * settling)) + wobble) : 0;
  return { x, scale, weight, stable: onBridge && settling >= 1, empty: !onBridge };
}

function Pallet() {
  const pallet = useRef<THREE.Group>(null);
  useLoop((time) => {
    const group = pallet.current;
    if (!group) return;
    const { x, scale } = weighing(time);
    group.position.x = x;
    group.scale.setScalar(Math.max(0.001, scale));
  });
  return (
    <group ref={pallet} position={[-2.9, 0.16, 0.5]}>
      <Baked>
        <Block at={[0, 0.06, 0]} size={[1.15, 0.12, 0.86]} finish="darkSteel" />
        <Block at={[-0.28, 0.36, 0]} size={[0.5, 0.48, 0.66]} finish="paint" />
        <Block at={[0.29, 0.31, 0]} size={[0.5, 0.38, 0.66]} finish="paint" />
        <Block
          at={[-0.28, 0.42, 0.335]}
          size={[0.24, 0.09, 0.01]}
          finish="crimson"
          outline={false}
        />
        <Block
          at={[0.29, 0.36, 0.335]}
          size={[0.24, 0.07, 0.01]}
          finish="crimson"
          outline={false}
        />
      </Baked>
    </group>
  );
}

/** A digital weight display with its status lamp, turned towards the camera. */
function Readout() {
  const faceRef = useRef<THREE.MeshBasicMaterial>(null);
  const screenRef = useRef<THREE.CanvasTexture>(null);
  useLayoutEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    screenRef.current = texture;
    if (faceRef.current) {
      faceRef.current.map = texture;
      faceRef.current.needsUpdate = true;
    }
    return () => texture.dispose();
  }, []);

  const lamp = useRef<THREE.Mesh>(null);
  const colour = useRef<THREE.MeshBasicMaterial>(null);
  const shown = useRef({ text: '', at: -1 });

  useLoop((time) => {
    const { weight, stable, empty } = weighing(time);
    colour.current?.color.set(empty ? '#94a3b8' : stable ? '#22c55e' : '#f59e0b');
    lamp.current?.scale.setScalar(stable ? 1 + Math.sin(time * 6) * 0.18 : 1);

    const text = (stable ? BATCH_KG : weight).toFixed(1);
    const state = `${text}${stable}`;
    if (state === shown.current.text || Math.abs(time - shown.current.at) < 0.1) return;
    const texture = screenRef.current;
    const context = (texture?.image as HTMLCanvasElement | undefined)?.getContext('2d');
    if (!texture || !context) return;
    shown.current = { text: state, at: time };
    context.fillStyle = '#0b1220';
    context.fillRect(0, 0, 256, 128);
    context.font = '600 22px ui-monospace, Menlo, Consolas, monospace';
    context.fillStyle = stable ? '#4ade80' : '#94a3b8';
    context.textAlign = 'left';
    context.fillText(stable ? '● STABLE' : 'NET WEIGHT', 16, 32);
    context.fillStyle = '#a5f3fc';
    context.textAlign = 'right';
    context.font = '700 62px ui-monospace, Menlo, Consolas, monospace';
    context.fillText(text, 196, 102);
    context.font = '600 28px ui-monospace, Menlo, Consolas, monospace';
    context.fillText('kg', 244, 102);
    texture.needsUpdate = true;
  });

  return (
    <group position={[2.15, 0, 1.45]} rotation={[0, 0.55, 0]}>
      <Baked>
        <Rod at={[0, 0.66, 0]} radius={0.04} length={1.32} finish="darkSteel" />
        <Block at={[0, 1.55, 0]} size={[1.1, 0.6, 0.1]} finish="darkSteel" />
      </Baked>
      <mesh position={[0, 1.55, 0.056]}>
        <planeGeometry args={[0.98, 0.49]} />
        <meshBasicMaterial ref={faceRef} toneMapped={false} />
      </mesh>
      <mesh ref={lamp} position={[0.42, 1.92, 0]}>
        <sphereGeometry args={[0.065, 14, 10]} />
        <meshBasicMaterial ref={colour} color="#94a3b8" />
      </mesh>
    </group>
  );
}

export function Intake() {
  const pens = [-1.7, 0, 1.7];
  return (
    <group>
      <Baked>
        {/* weighbridge */}
        <Block at={[0, 0.08, 0.5]} size={[3.4, 0.16, 2.2]} finish="darkSteel" />
        {Array.from({ length: 9 }, (_, i) => (
          <Block
            key={i}
            at={[-1.6 + i * 0.4, 0.17, 1.5]}
            size={[0.03, 0.01, 0.18]}
            finish="ink"
            outline={false}
          />
        ))}
        {/* gate */}
        <Block at={[-1.75, 1.35, 0.5]} size={[0.18, 2.7, 0.18]} />
        <Block at={[1.75, 1.35, 0.5]} size={[0.18, 2.7, 0.18]} />
        <Block at={[0, 2.75, 0.5]} size={[3.68, 0.2, 0.24]} />
        <Block at={[0, 2.38, 0.5]} size={[1.3, 0.3, 0.08]} finish="crimson" />
        {/* one pen per batch: species never share */}
        {pens.map((x) => (
          <group key={x} position={[x, 0, -1.7]}>
            <Block at={[0, 0.03, 0]} size={[1.42, 0.05, 1.26]} finish="paint" />
            {[-0.68, 0.68].map((px) =>
              [-0.6, 0.6].map((pz) => (
                <Block
                  key={`${px}${pz}`}
                  at={[px, 0.5, pz]}
                  size={[0.12, 1, 0.12]}
                  finish="darkSteel"
                />
              )),
            )}
            {[0.45, 0.8].map((y) => (
              <group key={y}>
                {[-0.6, 0.6].map((pz) => (
                  <Rod
                    key={`x${pz}`}
                    at={[0, y, pz]}
                    radius={0.05}
                    length={1.36}
                    rotation={X_AXIS_UP}
                    finish="darkSteel"
                  />
                ))}
                {[-0.68, 0.68].map((px) => (
                  <Rod
                    key={`z${px}`}
                    at={[px, y, 0]}
                    radius={0.05}
                    length={1.2}
                    rotation={Z_AXIS_UP}
                    finish="darkSteel"
                  />
                ))}
              </group>
            ))}
            <Block at={[0, 0.66, 0.64]} size={[0.5, 0.22, 0.03]} finish="paint" />
          </group>
        ))}
        <Arrow at={[2.2, 0.02, 0.5]} />
        <Arrow at={[2.7, 0.02, 0.5]} />
      </Baked>
      <Pallet />
      <Readout />
    </group>
  );
}

/* ------------------------------------------------------- 2. Rail and inspection */

/** Where the inspection scan plane crosses the rail. */
const ARCH_X = 1;
const RAIL_SPAN = 7.4;
/** Height the trolleys swing about: where their wheels sit on the beam. */
const PIVOT = 2.99;
/** Where the hocks rest in the hooks, and where each trolley's inspection tag hangs. */
const HOCK_Y = 1.81;
const TAG_Y = 1.87;
const TAG_Z = 0.14;
/**
 * How far the line has run when the page opens. Under reduced motion this is the whole picture, so
 * pending batches stand before the gate and a passed one well clear of it, as the camera sees them.
 */
const RAIL_START = 2.2;
const PENDING = new THREE.Color('#f59e0b');
const PASSED = new THREE.Color('#16a34a');

/** A trolley on the beam with a swivel, a spreader bar, two open hooks and a tag bracket. */
function trolleyShape() {
  const rod = (radius: number, length: number) =>
    new THREE.CylinderGeometry(radius, radius, length, 14);
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-0.11, 0.11]) {
    for (const z of [-0.075, 0.075]) {
      parts.push(
        rod(0.065, 0.04)
          .rotateX(Math.PI / 2)
          .translate(x, PIVOT, z),
      );
    }
  }
  for (const z of [-0.115, 0.115]) {
    parts.push(new THREE.BoxGeometry(0.32, 0.3, 0.025).translate(0, 2.84, z));
  }
  parts.push(new THREE.BoxGeometry(0.12, 0.05, 0.25).translate(0, 2.7, 0));
  parts.push(new THREE.TorusGeometry(0.055, 0.017, 8, 20).translate(0, 2.62, 0));
  parts.push(rod(0.022, 0.5).translate(0, 2.32, 0));
  parts.push(
    rod(0.028, 0.58)
      .rotateZ(Math.PI / 2)
      .translate(0, 2.06, 0),
  );
  for (const x of [-HOOK_X, HOOK_X]) {
    parts.push(rod(0.015, 0.17).translate(x, 1.99, 0));
    parts.push(
      new THREE.TorusGeometry(0.08, 0.019, 8, 24, Math.PI * 1.45)
        .rotateZ(Math.PI / 2)
        .translate(x, 1.83, 0),
    );
  }
  parts.push(new THREE.BoxGeometry(0.022, 0.022, TAG_Z).translate(0, 2.06, TAG_Z / 2));
  parts.push(rod(0.01, 0.08).translate(0, 2.025, TAG_Z - 0.005));
  return merge(parts);
}

/** Shapes and materials for what the trolleys carry. Each is drawn once, as instances. */
function useLoad() {
  const load = useMemo(() => {
    const beef = beefSide();
    const lamb = lambCarcass();
    const skin = (color: string) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0 });
    return {
      geometry: {
        beef,
        lamb,
        beefShell: outlineShell(beef, 0.012),
        lambShell: outlineShell(lamb, 0.012),
        plate: tagPlate(),
        band: tagBand(),
        check: tagCheck(),
      },
      material: {
        // warm stone-rose and pale alabaster: clean forms, no detail
        beef: skin('#d9b3a8'),
        lamb: skin('#e8d2c6'),
        shell: new THREE.MeshBasicMaterial({ color: '#64748b', side: THREE.BackSide }),
        plate: new THREE.MeshBasicMaterial({ vertexColors: true }),
        band: new THREE.MeshBasicMaterial(),
        check: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      },
    };
  }, []);
  useEffect(
    () => () => {
      Object.values(load.geometry).forEach((geometry) => geometry.dispose());
      Object.values(load.material).forEach((material) => material.dispose());
    },
    [load],
  );
  return load;
}

type Part = 'beef' | 'beefShell' | 'lamb' | 'lambShell' | 'plate' | 'band' | 'check';

/**
 * The trolleys gliding along the rail with their load: every other one carries two sides of beef,
 * the rest a whole small carcass. Each has a tag whose band turns from amber to green as it passes the
 * inspection scan.
 */
function Trolleys({ count, hitRef }: { count: number; hitRef: RefObject<number> }) {
  const kit = useKit();
  const still = useStill();
  const shape = useGeometry(trolleyShape);
  const outline = useMemo(() => new THREE.EdgesGeometry(shape, 35), [shape]);
  useEffect(() => () => outline.dispose(), [outline]);
  const load = useLoad();

  const bodies = useRef<THREE.InstancedMesh>(null);
  const outlines = useRef<Array<THREE.LineSegments | null>>([]);
  const cargo = useRef<Partial<Record<Part, THREE.InstancedMesh | null>>>({});
  const travelled = useRef(RAIL_START);
  const places = useRef<number[]>([]);
  const scratch = useMemo(
    () => ({ trolley: new THREE.Matrix4(), part: new THREE.Matrix4(), step: new THREE.Matrix4() }),
    [],
  );
  const beefTrolleys = Math.ceil(count / 2);

  const arrange = (time: number) => {
    const mesh = bodies.current;
    if (!mesh) return;
    const { trolley, part, step } = scratch;
    const parts = cargo.current;
    const set = (name: Part, index: number) => parts[name]?.setMatrixAt(index, part);

    for (let i = 0; i < count; i += 1) {
      const x = ((i * (RAIL_SPAN / count) + travelled.current) % RAIL_SPAN) - RAIL_SPAN / 2;
      if ((places.current[i] ?? x) < ARCH_X && x >= ARCH_X) hitRef.current = 1;
      places.current[i] = x;

      // A trolley grows in at one end of the rail and shrinks away at the other.
      const size = Math.max(
        0.001,
        clamp01((x + RAIL_SPAN / 2) / 0.3) * clamp01((RAIL_SPAN / 2 - x) / 0.3),
      );
      const beat = time * 1.9 + i * 2.1;
      trolley
        .makeTranslation(x, PIVOT, 0)
        .multiply(step.makeRotationZ(still ? 0 : Math.sin(beat) * 0.018))
        .multiply(step.makeScale(size, size, size))
        .multiply(step.makeTranslation(0, -PIVOT, 0));
      mesh.setMatrixAt(i, trolley);
      outlines.current[i]?.matrix.copy(trolley);

      // The load swings a little in its hooks, a beat behind the trolley.
      const swing = still ? 0 : Math.sin(beat - 1) * 0.028;
      const slot = Math.floor(i / 2);
      if (i % 2 === 0) {
        for (const side of [-1, 1]) {
          part
            .copy(trolley)
            .multiply(step.makeTranslation(side * HOOK_X, HOCK_Y, 0))
            .multiply(step.makeRotationZ(swing));
          // The second side is turned about, so the two are a matching left and right.
          if (side > 0) part.multiply(step.makeRotationY(Math.PI));
          const index = slot * 2 + (side > 0 ? 1 : 0);
          set('beef', index);
          set('beefShell', index);
        }
      } else {
        part
          .copy(trolley)
          .multiply(step.makeTranslation(0, HOCK_Y, 0))
          .multiply(step.makeRotationZ(swing));
        set('lamb', slot);
        set('lambShell', slot);
      }

      const passed = x >= ARCH_X;
      part.copy(trolley).multiply(step.makeTranslation(0, TAG_Y, TAG_Z));
      set('plate', i);
      set('band', i);
      parts.band?.setColorAt(i, passed ? PASSED : PENDING);
      if (!passed) part.multiply(step.makeScale(0, 0, 0));
      set('check', i);
    }

    mesh.instanceMatrix.needsUpdate = true;
    Object.values(parts).forEach((instances) => {
      if (instances) instances.instanceMatrix.needsUpdate = true;
    });
    if (parts.band?.instanceColor) parts.band.instanceColor.needsUpdate = true;
  };

  useLayoutEffect(() => arrange(0));
  useLoop((time, delta) => {
    travelled.current = (travelled.current + delta * 0.42) % RAIL_SPAN;
    arrange(time);
  });

  const instances = (name: Part, material: THREE.Material, total: number, shadow = false) => (
    <instancedMesh
      ref={(node) => {
        cargo.current[name] = node;
      }}
      args={[load.geometry[name], material, total]}
      castShadow={shadow}
      frustumCulled={false}
    />
  );

  return (
    <>
      <instancedMesh
        ref={bodies}
        args={[shape, kit.materials.darkSteel, count]}
        castShadow
        frustumCulled={false}
      />
      {Array.from({ length: count }, (_, i) => (
        <lineSegments
          key={i}
          ref={(node) => {
            outlines.current[i] = node;
          }}
          geometry={outline}
          material={kit.edge}
          matrixAutoUpdate={false}
        />
      ))}
      {instances('beef', load.material.beef, beefTrolleys * 2, true)}
      {instances('beefShell', load.material.shell, beefTrolleys * 2)}
      {instances('lamb', load.material.lamb, count - beefTrolleys, true)}
      {instances('lambShell', load.material.shell, count - beefTrolleys)}
      {instances('plate', load.material.plate, count)}
      {instances('band', load.material.band, count)}
      {instances('check', load.material.check, count)}
    </>
  );
}

/** The inspection scan: a sweeping plane that flashes and shows green as each batch passes. */
function ScanGate({ hitRef }: { hitRef: RefObject<number> }) {
  const planeRef = useRef<THREE.ShaderMaterial>(null);
  const lamp = useRef<THREE.MeshBasicMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uHit: { value: 0 },
      uColor: { value: new THREE.Color('#e11d48') },
    }),
    [],
  );
  useLoop((time, delta) => {
    hitRef.current = delta === 0 ? 0 : Math.max(0, hitRef.current - delta * 1.4);
    const current = planeRef.current?.uniforms;
    if (current?.uTime && current.uHit) {
      current.uTime.value = time;
      current.uHit.value = hitRef.current;
    }
    lamp.current?.color.set(hitRef.current > 0.2 ? '#22c55e' : '#64748b');
  });

  return (
    <group position={[ARCH_X, 0, 0]}>
      <mesh position={[0, 1.38, 0]} rotation={[0, Math.PI / 2, 0]} renderOrder={2}>
        <planeGeometry args={[1.66, 2.72]} />
        <shaderMaterial
          ref={planeRef}
          uniforms={uniforms}
          vertexShader={uvVertex}
          fragmentShader={scanFragment}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 3.64, 0.5]}>
        <sphereGeometry args={[0.09, 14, 10]} />
        <meshBasicMaterial ref={lamp} color="#64748b" />
      </mesh>
    </group>
  );
}

export function Rail({ trolleys }: { trolleys: number }) {
  const hitRef = useRef(0);
  return (
    <group>
      <Baked>
        {[-3.8, -0.4, 3.4].map((x) => (
          <group key={x}>
            <Block at={[x, 1.65, -1.2]} size={[0.14, 3.3, 0.14]} />
            <Block at={[x, 1.65, 1.2]} size={[0.14, 3.3, 0.14]} />
            <Block at={[x, 3.3, 0]} size={[0.14, 0.14, 2.54]} />
          </group>
        ))}
        {/* I-beam */}
        <Block at={[0, 3.16, 0]} size={[8, 0.08, 0.26]} />
        <Block at={[0, 3.02, 0]} size={[8, 0.2, 0.06]} finish="darkSteel" outline={false} />
        <Block at={[0, 2.9, 0]} size={[8, 0.06, 0.18]} />
        {/* inspection station: a portal that clears the trolleys, with scanner heads on its posts */}
        <group position={[ARCH_X, 0, 0]}>
          <Block at={[0, 1.72, -0.95]} size={[0.12, 3.44, 0.12]} finish="darkSteel" />
          <Block at={[0, 1.72, 0.95]} size={[0.12, 3.44, 0.12]} finish="darkSteel" />
          <Block at={[0, 3.49, 0]} size={[0.2, 0.14, 2.02]} finish="darkSteel" />
          {[-1, 1].map((side) =>
            [0.8, 2.15].map((y) => (
              <group key={`${side}${y}`}>
                <Block at={[0, y, side * 0.88]} size={[0.22, 0.28, 0.08]} finish="ink" />
                <Block
                  at={[0, y, side * 0.835]}
                  size={[0.1, 0.16, 0.012]}
                  finish="crimson"
                  outline={false}
                />
              </group>
            )),
          )}
          <Block at={[0, 0.015, 0]} size={[0.06, 0.012, 1.9]} finish="crimson" outline={false} />
        </group>
        {/* control pedestal */}
        <Block at={[2.1, 0.5, 1.9]} size={[0.5, 1, 0.36]} finish="paint" />
        <Block at={[2.1, 0.82, 2.09]} size={[0.38, 0.24, 0.02]} finish="screen" />
      </Baked>
      <Trolleys count={trolleys} hitRef={hitRef} />
      <ScanGate hitRef={hitRef} />
    </group>
  );
}

/* --------------------------------------------------- 3. Blast chill and holding */

/** Back and side walls of one chamber as a single mesh. The front stays open to look in. */
function wallShape() {
  const { width, height, depth } = CHAMBER;
  return merge([
    new THREE.PlaneGeometry(width, height).translate(0, 0, -depth / 2),
    new THREE.PlaneGeometry(depth, height).rotateY(Math.PI / 2).translate(-width / 2, 0, 0),
    new THREE.PlaneGeometry(depth, height).rotateY(-Math.PI / 2).translate(width / 2, 0, 0),
  ]);
}

/** Vertical sheets of mist inside a chamber, each showing a different part of the noise. */
function mistShape(sheets: readonly number[]) {
  return merge(
    sheets.map((z, i) => {
      const plane = new THREE.PlaneGeometry(CHAMBER.width - 0.12, 1.7);
      const uv = plane.getAttribute('uv');
      for (let v = 0; v < uv.count; v += 1) uv.setX(v, uv.getX(v) + i * 0.001);
      return plane.translate(0, 0.85, z);
    }),
  );
}

type ChamberColours = { tint: string; rim: string; line: string; mist: string };

function Chamber({
  x,
  colours,
  rich,
  mist: misty,
}: {
  x: number;
  colours: ChamberColours;
  rich: boolean;
  mist: boolean;
}) {
  const walls = useGeometry(wallShape);
  const sheets = useMemo(() => mistShape(rich ? [-0.85, 0.55] : [-0.3]), [rich]);
  useEffect(() => () => sheets.dispose(), [sheets]);
  const mist = useTimed();
  const frame = useMemo(() => new THREE.LineBasicMaterial({ color: colours.line }), [colours.line]);
  useEffect(() => () => frame.dispose(), [frame]);
  const glass = useMemo(
    () => ({
      uTint: { value: new THREE.Color(colours.tint) },
      uRim: { value: new THREE.Color(colours.rim) },
    }),
    [colours],
  );
  const air = useMemo(
    () => ({
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colours.mist) },
      uStrength: { value: rich ? 0.5 : 0.65 },
    }),
    [colours, rich],
  );

  return (
    <group position={[x, 0.08, 0]}>
      <mesh geometry={walls} position={[0, CHAMBER.height / 2, 0]} renderOrder={1}>
        <shaderMaterial
          uniforms={glass}
          vertexShader={glassVertex}
          fragmentShader={glassFragment}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      {misty && (
        <mesh geometry={sheets} renderOrder={2}>
          <shaderMaterial
            ref={mist}
            uniforms={air}
            vertexShader={uvVertex}
            fragmentShader={mistFragment}
            transparent
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      <lineSegments
        geometry={unitBoxEdges}
        material={frame}
        position={[0, CHAMBER.height / 2, 0]}
        scale={[CHAMBER.width, CHAMBER.height, CHAMBER.depth]}
      />
    </group>
  );
}

/** Five pitched blades and a hub. */
function fanShape() {
  const blades = Array.from({ length: 5 }, (_, i) =>
    new THREE.BoxGeometry(0.085, 0.15, 0.012)
      .rotateY(0.5)
      .translate(0, 0.09, 0)
      .rotateZ((i * Math.PI * 2) / 5),
  );
  return merge([...blades, new THREE.CylinderGeometry(0.04, 0.04, 0.06, 14).rotateX(Math.PI / 2)]);
}

const FANS = [BLAST_X - 0.34, BLAST_X + 0.34, HOLDING_X - 0.34, HOLDING_X + 0.34];

function Fans() {
  const kit = useKit();
  const shape = useGeometry(fanShape);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const angle = useRef(0);
  const scratch = useMemo(() => new THREE.Matrix4(), []);
  const turn = () => {
    if (!mesh.current) return;
    FANS.forEach((x, i) => {
      scratch.makeRotationZ(angle.current + i * 0.7).setPosition(x, 2.42, -1.26);
      mesh.current?.setMatrixAt(i, scratch);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  };
  useLayoutEffect(turn);
  useLoop((_, delta) => {
    // Slow enough to read as blades turning rather than a blur.
    angle.current -= delta * 2.2;
    turn();
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[shape, kit.materials.darkSteel, FANS.length]}
      frustumCulled={false}
    />
  );
}

/** Ribbons of cold air curving down from the fans to the floor of one chamber. */
function ribbonShape(x: number) {
  return merge(
    [-0.62, 0, 0.62].map((offset) => {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(x + offset * 0.6, 2.3, -1.2),
        new THREE.Vector3(x + offset * 0.8, 2.3, 0.05),
        new THREE.Vector3(x + offset, 0.16, 0.85),
      );
      const ribbon = new THREE.PlaneGeometry(1, 1, 1, 24);
      const position = ribbon.getAttribute('position');
      const uv = ribbon.getAttribute('uv');
      const point = new THREE.Vector3();
      for (let i = 0; i < position.count; i += 1) {
        const along = 1 - uv.getY(i);
        const across = uv.getX(i) - 0.5;
        curve.getPoint(along, point);
        position.setXYZ(i, point.x + across * (0.12 + along * 0.2), point.y, point.z);
        uv.setY(i, along);
      }
      return ribbon;
    }),
  );
}

function AirFlow({ x, colour }: { x: number; colour: string }) {
  const shape = useMemo(() => ribbonShape(x), [x]);
  useEffect(() => () => shape.dispose(), [shape]);
  const material = useTimed();
  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uColor: { value: new THREE.Color(colour) } }),
    [colour],
  );
  return (
    <mesh geometry={shape} renderOrder={3}>
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        vertexShader={uvVertex}
        fragmentShader={ribbonFragment}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function Frost({ count, x }: { count: number; x: number }) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const pixelRatio = useThree((state) => state.viewport.dpr);
  const { positions, seeds } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    let seed = 11;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i += 1) {
      positions.set([(next() - 0.5) * 2.1, next() * 2.5, (next() - 0.5) * 3.1], i * 3);
      seeds[i] = next();
    }
    return { positions, seeds };
  }, [count]);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uHeight: { value: 2.5 },
      uScale: { value: 1 },
      uColor: { value: new THREE.Color('#22d3ee') },
    }),
    [],
  );
  useLoop((time) => {
    const current = material.current?.uniforms;
    if (!current?.uTime || !current.uScale) return;
    current.uTime.value = time;
    current.uScale.value = pixelRatio;
  });

  return (
    <points position={[x, 0.12, 0]} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aSeed" args={[seeds, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        vertexShader={frostVertex}
        fragmentShader={frostFragment}
        transparent
        depthWrite={false}
      />
    </points>
  );
}

const BLAST: ChamberColours = { tint: '#a5f3fc', rim: '#06b6d4', line: '#0e7490', mist: '#cffafe' };
const HOLDING: ChamberColours = {
  tint: '#cbd5e1',
  rim: '#64748b',
  line: '#475569',
  mist: '#e2e8f0',
};

export function ChillRoom({
  particles,
  rich,
  mist,
}: {
  particles: number;
  /** Two sheets of mist in each chamber rather than one. */
  rich: boolean;
  /** Off on a device that cannot keep up: the mist is the costliest effect. */
  mist: boolean;
}) {
  const ring = useMemo(() => new THREE.TorusGeometry(0.2, 0.022, 8, 28), []);
  useEffect(() => () => ring.dispose(), [ring]);
  const kit = useKit();

  return (
    <group>
      <Baked>
        <Block at={[0, 0.04, 0]} size={[5, 0.08, 3.8]} finish="paint" />
        {/* a strip of each chamber's temperature colour along its threshold */}
        <Block at={[BLAST_X, 0.09, 1.82]} size={[2.3, 0.02, 0.12]} finish="blast" outline={false} />
        <Block
          at={[HOLDING_X, 0.09, 1.82]}
          size={[2.3, 0.02, 0.12]}
          finish="holding"
          outline={false}
        />
        {/* evaporators and their fan guards */}
        {[BLAST_X, HOLDING_X].map((x) => (
          <Block key={x} at={[x, 2.42, -1.5]} size={[1.5, 0.56, 0.4]} finish="paint" />
        ))}
        {FANS.map((x) => (
          <mesh
            key={x}
            geometry={ring}
            material={kit.materials.ink}
            position={[x, 2.42, -1.27]}
            userData={BAKE}
          />
        ))}
        {/* blast chill: an open trolley of trays */}
        {[-0.62, 0.62].map((px) =>
          [-1.05, -0.35].map((pz) => (
            <Block
              key={`${px}${pz}`}
              at={[BLAST_X + px, 0.92, pz]}
              size={[0.05, 1.68, 0.05]}
              finish="darkSteel"
              outline={false}
            />
          )),
        )}
        {[0.45, 0.85, 1.25, 1.65].map((y) => (
          <group key={y}>
            <Block at={[BLAST_X, y, -0.7]} size={[1.3, 0.035, 0.76]} />
            {[-0.42, 0, 0.42].map((px) => (
              <Block
                key={px}
                at={[BLAST_X + px, y + 0.07, -0.7]}
                size={[0.34, 0.09, 0.56]}
                finish="paint"
              />
            ))}
          </group>
        ))}
        {/* cold holding: racked cartons */}
        {[-0.55, 0.55].map((px) => (
          <Block
            key={px}
            at={[HOLDING_X + px, 1, -0.7]}
            size={[0.06, 1.9, 0.62]}
            finish="darkSteel"
          />
        ))}
        {[0.45, 1.05, 1.65].map((y) => (
          <group key={y}>
            <Block at={[HOLDING_X, y, -0.7]} size={[1.1, 0.04, 0.62]} />
            <Block
              at={[HOLDING_X - 0.25, y + 0.17, -0.7]}
              size={[0.4, 0.28, 0.48]}
              finish="paint"
            />
            <Block
              at={[HOLDING_X + 0.25, y + 0.14, -0.7]}
              size={[0.4, 0.22, 0.48]}
              finish="paint"
            />
            <Block
              at={[HOLDING_X - 0.25, y + 0.2, -0.45]}
              size={[0.2, 0.05, 0.01]}
              finish="crimson"
              outline={false}
            />
          </group>
        ))}
      </Baked>
      <Fans />
      <Chamber x={BLAST_X} colours={BLAST} rich={rich} mist={mist} />
      <Chamber x={HOLDING_X} colours={HOLDING} rich={rich} mist={mist} />
      <AirFlow x={BLAST_X} colour="#06b6d4" />
      <AirFlow x={HOLDING_X} colour="#64748b" />
      <Frost count={particles} x={BLAST_X} />
    </group>
  );
}

/* ------------------------------------------------------- 4. Cutting and packing */

const TRAYS = 4;
const BELT = 4.3;

/** Sealed trays gliding under the light bar: tray, cut and film, one draw call each. */
function Trays() {
  const kit = useKit();
  const tray = useGeometry(trayShape);
  const cut = useGeometry(cutShape);
  const film = useGeometry(filmShape);
  const label = useGeometry(labelShape);
  const meat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#9f2a3c', roughness: 0.42 }),
    [],
  );
  useEffect(() => () => meat.dispose(), [meat]);
  const meshes = useRef<Array<THREE.InstancedMesh | null>>([]);
  const travelled = useRef(0.3);
  const scratch = useMemo(() => new THREE.Matrix4(), []);

  const glide = () => {
    for (let i = 0; i < TRAYS; i += 1) {
      const x = ((i * (BELT / TRAYS) + travelled.current) % BELT) - BELT / 2;
      // Trays grow in at one end of the belt and shrink away at the other.
      const size = clamp01((x + BELT / 2) / 0.3) * clamp01((BELT / 2 - x) / 0.3);
      scratch.makeScale(size, size, size).setPosition(x, 0.89, 0);
      meshes.current.forEach((mesh) => mesh?.setMatrixAt(i, scratch));
    }
    meshes.current.forEach((mesh) => {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    });
  };
  useLayoutEffect(glide);
  useLoop((_, delta) => {
    travelled.current = (travelled.current + delta * 0.34) % BELT;
    glide();
  });

  const parts = [
    { geometry: tray, material: kit.materials.paint },
    { geometry: cut, material: meat },
    { geometry: film, material: kit.materials.glass },
    { geometry: label, material: kit.materials.crimson },
  ];
  return parts.map(({ geometry, material }, index) => (
    <instancedMesh
      key={index}
      ref={(node) => {
        meshes.current[index] = node;
      }}
      args={[geometry, material, TRAYS]}
      castShadow={index === 0}
      frustumCulled={false}
    />
  ));
}

function trayShape() {
  return new RoundedBoxGeometry(0.66, 0.11, 0.5, 2, 0.035);
}
function cutShape() {
  return new RoundedBoxGeometry(0.46, 0.08, 0.3, 3, 0.04).translate(0, 0.07, 0);
}
function filmShape() {
  return new RoundedBoxGeometry(0.56, 0.11, 0.4, 3, 0.05).translate(0, 0.075, 0);
}
function labelShape() {
  return new THREE.BoxGeometry(0.2, 0.006, 0.13).translate(0.14, 0.135, 0.07);
}

/**
 * The hygienic light bar over the belt, and the floor ring that answers a choice made in the cut
 * explorer beside the drawing.
 */
function Lighting({ signalsRef }: { signalsRef: RefObject<StorySignals> }) {
  const cone = useRef<THREE.ShaderMaterial>(null);
  const ring = useRef<THREE.Mesh>(null);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const seen = useRef(-1);
  const age = useRef(9);
  const still = useStill();
  const uniforms = useMemo(
    () => ({ uColor: { value: new THREE.Color('#38bdf8') }, uBoost: { value: 0 } }),
    [],
  );
  useFrame((_, delta) => {
    const { picks } = signalsRef.current;
    if (seen.current < 0) seen.current = picks;
    if (picks !== seen.current) {
      seen.current = picks;
      age.current = 0;
    }
    age.current = Math.min(9, age.current + frameStep(delta));
    const t = clamp01(age.current / 1.2);
    const boost = 1 - t;
    const value = cone.current?.uniforms.uBoost;
    if (value) value.value = boost;
    if (ring.current) {
      ring.current.visible = t < 1;
      ring.current.scale.setScalar(still ? 1 : 0.65 + easeInOut(t) * 0.55);
    }
    if (glow.current) glow.current.opacity = 0.55 * boost;
  });

  return (
    <>
      <mesh position={[0, 1.72, 0]}>
        <boxGeometry args={[4.1, 0.03, 0.12]} />
        <meshBasicMaterial color="#e0f7ff" />
      </mesh>
      <mesh position={[0, 1.27, 0]} renderOrder={2}>
        <planeGeometry args={[4.1, 0.9]} />
        <shaderMaterial
          ref={cone}
          uniforms={uniforms}
          vertexShader={uvVertex}
          fragmentShader={lightFragment}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh ref={ring} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[2.5, 2.62, 64]} />
        <meshBasicMaterial ref={glow} color="#dc2626" transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  );
}

export function CuttingHall({ signalsRef }: { signalsRef: RefObject<StorySignals> }) {
  const belt = useTimed();
  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
  return (
    <group>
      <Baked>
        {[-1.45, 1.45].map((z) => (
          <group key={z} position={[0, 0, z]}>
            <Block at={[-0.3, 0.95, 0]} size={[2.3, 0.1, 0.85]} />
            {[-1.35, 0.75].map((x) =>
              [-0.34, 0.34].map((pz) => (
                <Block
                  key={`${x}${pz}`}
                  at={[x, 0.45, pz]}
                  size={[0.08, 0.9, 0.08]}
                  finish="darkSteel"
                  outline={false}
                />
              )),
            )}
            <Block at={[-0.7, 1.05, 0]} size={[0.6, 0.06, 0.45]} finish="paint" />
          </group>
        ))}
        {/* conveyor frame */}
        <Block at={[0, 0.74, -0.45]} size={[4.3, 0.12, 0.08]} />
        <Block at={[0, 0.74, 0.45]} size={[4.3, 0.12, 0.08]} />
        {[-1.9, 1.9].map((x) => (
          <Block key={x} at={[x, 0.36, 0]} size={[0.1, 0.72, 0.8]} finish="darkSteel" />
        ))}
        {/* light bar posts and housing */}
        {[-2.1, 2.1].map((x) => (
          <group key={x}>
            <Block at={[x, 0.92, -0.62]} size={[0.08, 1.84, 0.08]} finish="darkSteel" />
            <Block at={[x, 1.8, -0.31]} size={[0.08, 0.08, 0.7]} finish="darkSteel" />
          </group>
        ))}
        <Block at={[0, 1.78, 0]} size={[4.28, 0.09, 0.18]} />
        {/* catch-weight scale */}
        <group position={[1.55, 0, 1.45]}>
          <Block at={[0, 0.45, 0]} size={[0.55, 0.9, 0.55]} finish="paint" />
          <Block at={[0, 0.94, 0]} size={[0.66, 0.06, 0.66]} />
          <Rod at={[0, 1.3, -0.28]} radius={0.03} length={0.72} finish="darkSteel" />
          <Block at={[0, 1.7, -0.28]} size={[0.5, 0.26, 0.07]} finish="screen" />
        </group>
      </Baked>
      <mesh position={[0, 0.815, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[BELT, 0.82]} />
        <shaderMaterial
          ref={belt}
          uniforms={uniforms}
          vertexShader={uvVertex}
          fragmentShader={beltFragment}
        />
      </mesh>
      <Trays />
      <Lighting signalsRef={signalsRef} />
    </group>
  );
}

/* ---------------------------------------------------------------- 5. Dispatch */

/** Where the Kigali marker stands, relative to the truck. */
export const KIGALI: [number, number, number] = [3, 0, -3.8];

function routeCurve() {
  return new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(2.55, 0.025, 0),
      new THREE.Vector3(3.35, 0.025, -0.15),
      new THREE.Vector3(3.8, 0.025, -0.95),
      new THREE.Vector3(3.65, 0.025, -2.3),
      new THREE.Vector3(KIGALI[0], 0.025, KIGALI[2] + 0.2),
    ],
    false,
    'centripetal',
  );
}

/** A flat strip along the route; uv.y runs from the truck to Kigali. */
function routeShape() {
  const curve = routeCurve();
  const strip = new THREE.PlaneGeometry(1, 1, 1, 60);
  const position = strip.getAttribute('position');
  const uv = strip.getAttribute('uv');
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    const along = uv.getY(i);
    const across = (uv.getX(i) - 0.5) * 0.14;
    curve.getPointAt(along, point);
    curve.getTangentAt(along, tangent);
    position.setXYZ(i, point.x - tangent.z * across, point.y, point.z + tangent.x * across);
  }
  return strip;
}

function Route() {
  const shape = useGeometry(routeShape);
  const material = useTimed();
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#dc2626') },
      uLength: { value: routeCurve().getLength() },
    }),
    [],
  );
  return (
    <mesh geometry={shape} frustumCulled={false}>
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        vertexShader={uvVertex}
        fragmentShader={routeFragment}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

/** Taillights, the docking beacon and the pulse around the Kigali marker. */
function Signals() {
  const tail = useRef<THREE.MeshBasicMaterial>(null);
  const beacon = useRef<THREE.MeshBasicMaterial>(null);
  const halo = useRef<THREE.Mesh>(null);
  const haloInk = useRef<THREE.MeshBasicMaterial>(null);
  const arrival = useRef<THREE.Mesh>(null);
  const arrivalInk = useRef<THREE.MeshBasicMaterial>(null);
  const colours = useMemo(
    () => ({
      tailDim: new THREE.Color('#7f1d1d'),
      tailLit: new THREE.Color('#f87171'),
      beaconDim: new THREE.Color('#92400e'),
      beaconLit: new THREE.Color('#fbbf24'),
    }),
    [],
  );

  useLoop((t) => {
    const lit = 0.5 + 0.5 * Math.sin(t * 2.4);
    tail.current?.color.copy(colours.tailDim).lerp(colours.tailLit, lit);
    const flash = Math.max(0, Math.sin(t * 4.2)) ** 3;
    beacon.current?.color.copy(colours.beaconDim).lerp(colours.beaconLit, flash);
    const wave = (t * 0.7) % 1;
    halo.current?.scale.setScalar(0.4 + wave * 1.2);
    if (haloInk.current) haloInk.current.opacity = 0.45 * (1 - wave);
    const beat = (t * 0.5) % 1;
    arrival.current?.scale.setScalar(0.5 + beat * 1.1);
    if (arrivalInk.current) arrivalInk.current.opacity = 0.5 * (1 - beat);
  });

  return (
    <>
      {[-0.72, 0.72].map((z) => (
        <mesh key={z} position={[-2.015, 0.86, z]}>
          <boxGeometry args={[0.04, 0.13, 0.24]} />
          <meshBasicMaterial ref={z < 0 ? undefined : tail} color="#ef4444" />
        </mesh>
      ))}
      <mesh position={[-2.95, 1.06, 1.3]}>
        <sphereGeometry args={[0.09, 16, 12]} />
        <meshBasicMaterial ref={beacon} color="#92400e" />
      </mesh>
      <mesh ref={halo} position={[-2.95, 0.03, 1.3]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.34, 0.4, 40]} />
        <meshBasicMaterial ref={haloInk} color="#f59e0b" transparent depthWrite={false} />
      </mesh>
      <mesh ref={arrival} position={[KIGALI[0], 0.03, KIGALI[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.42, 0.5, 40]} />
        <meshBasicMaterial ref={arrivalInk} color="#dc2626" transparent depthWrite={false} />
      </mesh>
    </>
  );
}

function Wheel({ at }: { at: [number, number, number] }) {
  return (
    <group position={at} rotation={Z_AXIS_UP}>
      <Rod at={[0, 0, 0]} radius={0.38} length={0.28} finish="ink" outline />
      <Rod at={[0, 0, 0]} radius={0.16} length={0.3} />
    </group>
  );
}

export function Truck() {
  return (
    <group>
      <Baked>
        {/* chassis */}
        <Block at={[0.15, 0.62, 0]} size={[4.3, 0.16, 1.2]} finish="ink" />
        {/* insulated body */}
        <Block at={[-0.55, 1.65, 0]} size={[2.9, 1.9, 1.85]} finish="paint" />
        <Block at={[-0.55, 1.15, 0]} size={[2.92, 0.14, 1.87]} finish="crimson" outline={false} />
        <Block at={[-2.01, 1.65, 0]} size={[0.02, 1.8, 0.03]} finish="ink" outline={false} />
        {/* refrigeration unit */}
        <Block at={[1.05, 2.28, 0]} size={[0.34, 0.62, 1.3]} finish="darkSteel" />
        {[-0.4, -0.13, 0.14, 0.41].map((z) => (
          <Block
            key={z}
            at={[1.23, 2.28, z]}
            size={[0.02, 0.4, 0.14]}
            finish="ink"
            outline={false}
          />
        ))}
        {/* cab */}
        <Block at={[1.75, 1.33, 0]} size={[1.15, 1.26, 1.78]} finish="paint" />
        <Block at={[2.34, 1.6, 0]} size={[0.04, 0.55, 1.5]} finish="screen" />
        <Block at={[2.36, 0.88, 0]} size={[0.06, 0.16, 1.6]} finish="darkSteel" />
        {[-1.6, -0.82, 1.8].map((x) => (
          <group key={x}>
            <Wheel at={[x, 0.38, -0.82]} />
            <Wheel at={[x, 0.38, 0.82]} />
          </group>
        ))}
        {/* loading dock with bumpers, and the beacon post */}
        <Block at={[-2.62, 0.31, 0]} size={[0.6, 0.62, 2.2]} finish="paint" />
        {[-0.62, 0.62].map((z) => (
          <Block key={z} at={[-2.29, 0.5, z]} size={[0.07, 0.2, 0.32]} finish="ink" />
        ))}
        <Rod at={[-2.95, 0.5, 1.3]} radius={0.035} length={1} finish="darkSteel" />
        {/* Kigali marker */}
        <group position={KIGALI}>
          <Rod at={[0, 0.9, 0]} radius={0.045} length={1.8} finish="ink" />
          <Block at={[0.34, 1.6, 0]} size={[0.62, 0.36, 0.04]} finish="crimson" />
        </group>
      </Baked>
      <Route />
      <Signals />
    </group>
  );
}
