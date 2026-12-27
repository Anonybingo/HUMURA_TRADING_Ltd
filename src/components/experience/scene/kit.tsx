'use client';

/**
 * Shared geometry and materials for the drawing. One unit box and one unit cylinder (plus their ink
 * edges) are scaled per part, so the whole factory costs very little GPU memory.
 */
import { createContext, use, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

export const INK = '#0f172a';

export const unitBox = new THREE.BoxGeometry(1, 1, 1);
export const unitBoxEdges = new THREE.EdgesGeometry(unitBox);
export const unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 18);
export const unitCylinderEdges = new THREE.EdgesGeometry(unitCylinder, 30);

/* Horizontal streaks in the roughness map give the stainless its brushed look. */
function brushedTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#9a9a9a';
    context.fillRect(0, 0, size, size);
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 700; i += 1) {
      const y = next() * size;
      const shade = Math.round(100 + next() * 120);
      context.strokeStyle = `rgba(${shade},${shade},${shade},0.4)`;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(size, y + (next() - 0.5) * 2);
      context.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function createKit() {
  const brushed = brushedTexture();
  const standard = (color: string, options: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...options });

  return {
    brushed,
    materials: {
      steel: standard('#cbd5e1', { metalness: 0.78, roughness: 0.6, roughnessMap: brushed }),
      darkSteel: standard('#7c8aa0', { metalness: 0.8, roughness: 0.55, roughnessMap: brushed }),
      paint: standard('#f8fafc'),
      ink: standard('#1e293b', { roughness: 0.7 }),
      crimson: standard('#dc2626', { roughness: 0.45 }),
      screen: standard('#bae6fd', {
        emissive: new THREE.Color('#38bdf8'),
        emissiveIntensity: 0.45,
      }),
      /* temperature coding: blast chill cyan, cold holding slate blue */
      blast: standard('#22d3ee', { roughness: 0.4 }),
      holding: standard('#7189b0', { roughness: 0.5 }),
      glass: standard('#bae6fd', {
        transparent: true,
        opacity: 0.2,
        roughness: 0.08,
        metalness: 0.1,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    },
    edge: new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.55 }),
  };
}

type Kit = ReturnType<typeof createKit>;
export type Finish = keyof Kit['materials'];
const KitContext = createContext<Kit | null>(null);

export function KitProvider({ children }: { children: React.ReactNode }) {
  const kit = useMemo(() => createKit(), []);
  useEffect(
    () => () => {
      kit.brushed.dispose();
      kit.edge.dispose();
      Object.values(kit.materials).forEach((material) => material.dispose());
      // Shared shapes: disposing frees their GPU buffers; they upload again if the scene returns.
      [unitBox, unitBoxEdges, unitCylinder, unitCylinderEdges].forEach((shape) => shape.dispose());
    },
    [kit],
  );
  return <KitContext value={kit}>{children}</KitContext>;
}

export function useKit() {
  const kit = use(KitContext);
  if (!kit) throw new Error('Scene parts must be rendered inside <KitProvider>');
  return kit;
}

/** Marks a mesh or outline that <Baked> may merge. */
export const BAKE = { bake: true };

type PartProps = {
  at: [number, number, number];
  finish?: Finish;
  rotation?: [number, number, number];
  /** Draw the dark drawing-style outline. */
  outline?: boolean;
};

export function Block({
  at,
  size,
  finish = 'steel',
  rotation,
  outline = true,
}: PartProps & { size: [number, number, number] }) {
  const kit = useKit();
  return (
    <group position={at} rotation={rotation ?? [0, 0, 0]} scale={size}>
      <mesh
        geometry={unitBox}
        material={kit.materials[finish]}
        castShadow
        receiveShadow
        userData={BAKE}
      />
      {outline && <lineSegments geometry={unitBoxEdges} material={kit.edge} userData={BAKE} />}
    </group>
  );
}

export function Rod({
  at,
  radius,
  length,
  finish = 'steel',
  rotation,
  outline = false,
}: PartProps & { radius: number; length: number }) {
  const kit = useKit();
  return (
    <group position={at} rotation={rotation ?? [0, 0, 0]} scale={[radius, length, radius]}>
      <mesh geometry={unitCylinder} material={kit.materials[finish]} castShadow userData={BAKE} />
      {outline && <lineSegments geometry={unitCylinderEdges} material={kit.edge} userData={BAKE} />}
    </group>
  );
}

/**
 * Draws every static part inside it with one instanced mesh per shape and material, and one set of
 * outlines, so a station costs a handful of draw calls instead of hundreds. Moving the group that
 * surrounds it moves the whole assembly; parts that move on their own belong outside.
 */
export function Baked({ children }: { children: React.ReactNode }) {
  const kit = useKit();
  const group = useRef<THREE.Group>(null);

  useLayoutEffect(() => {
    const root = group.current;
    if (!root) return;
    root.updateWorldMatrix(true, true);
    const toRoot = root.matrixWorld.clone().invert();
    type Batch = { mesh: THREE.Mesh; matrices: THREE.Matrix4[] };
    const solids = new Map<string, Batch>();
    const edges: number[] = [];
    const originals: THREE.Object3D[] = [];
    const point = new THREE.Vector3();

    root.traverse((object) => {
      if (!object.userData.bake) return;
      const matrix = new THREE.Matrix4().multiplyMatrices(toRoot, object.matrixWorld);
      if (object instanceof THREE.Mesh) {
        const key = `${object.geometry.uuid}:${(object.material as THREE.Material).uuid}`;
        const entry: Batch = solids.get(key) ?? { mesh: object, matrices: [] };
        entry.matrices.push(matrix);
        solids.set(key, entry);
      } else if (object instanceof THREE.LineSegments) {
        const position = object.geometry.getAttribute('position');
        for (let i = 0; i < position.count; i += 1) {
          point.fromBufferAttribute(position, i).applyMatrix4(matrix);
          edges.push(point.x, point.y, point.z);
        }
      }
      originals.push(object);
    });

    const merged: THREE.Object3D[] = [];
    solids.forEach(({ mesh, matrices }) => {
      const instanced = new THREE.InstancedMesh(mesh.geometry, mesh.material, matrices.length);
      matrices.forEach((matrix, i) => instanced.setMatrixAt(i, matrix));
      instanced.computeBoundingSphere();
      instanced.castShadow = mesh.castShadow;
      instanced.receiveShadow = mesh.receiveShadow;
      merged.push(instanced);
    });
    if (edges.length > 0) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(edges, 3));
      merged.push(new THREE.LineSegments(geometry, kit.edge));
    }
    originals.forEach((object) => {
      object.visible = false;
    });
    merged.forEach((object) => root.add(object));

    return () => {
      originals.forEach((object) => {
        object.visible = true;
      });
      merged.forEach((object) => {
        root.remove(object);
        if (object instanceof THREE.InstancedMesh) object.dispose();
        else if (object instanceof THREE.LineSegments) object.geometry.dispose();
      });
    };
  }, [kit]);

  return <group ref={group}>{children}</group>;
}
