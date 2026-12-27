'use client';

/**
 * The 3D line. Loaded only through `next/dynamic` with `ssr: false`, so three.js stays out of the
 * first load. The page writes scroll and pointer values into `signalsRef`; the camera reads them on
 * each frame without re-rendering React.
 */
import { Environment, Grid, Html, Lightformer } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import {
  memo,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import * as THREE from 'three';
import { cameraAt, STATION_X } from '@/lib/experience/choreography';
import { createFrameBudget, type Detail, type Quality } from '@/lib/experience/quality';
import { noop, type StorySignals } from '../signals';
import { Baked, KitProvider } from './kit';
import { StillContext } from './motion';
import {
  Arrow,
  BLAST_X,
  ChillRoom,
  CuttingHall,
  Dimension,
  HOLDING_X,
  Intake,
  KIGALI,
  Rail,
  Truck,
} from './stations';

export type SceneProps = {
  quality: Quality;
  /** How much Lite has given up to keep up (see quality.ts). */
  detail: Detail;
  /** Reduced motion: nothing loops, and the camera moves gently from stage to stage. */
  calm: boolean;
  /** False while the canvas is off screen: nothing renders. */
  running: boolean;
  /** 0 is the whole line, 1 to 5 the stages. */
  stage: number;
  stationNames: readonly string[];
  tags: readonly string[];
  holdingTag: string;
  routeTag: string;
  signalsRef: RefObject<StorySignals>;
  xRef: RefObject<HTMLSpanElement | null>;
  zRef: RefObject<HTMLSpanElement | null>;
  /** An overlay the size of the canvas that the labels are drawn into. */
  labelsRef: RefObject<HTMLDivElement | null>;
  onReady: () => void;
  onSlow: () => void;
  onLost: () => void;
  onRestored: () => void;
};

type Point = [number, number, number];

const TAG_AT: ReadonlyArray<Point> = [
  [STATION_X.intake, 3.5, 0.5],
  [STATION_X.rail + 1, 4.15, 0],
  [STATION_X.chill + BLAST_X, 3.45, 0],
  [STATION_X.cutting, 2.9, 0],
  [STATION_X.truck, 3.3, 0],
];
const KIGALI_AT: Point = [STATION_X.truck + KIGALI[0], 2.3, KIGALI[2]];

/**
 * Camera choreography: eases between stages, leans a little with the pointer on a damped spring,
 * tips into fast scrolling, and moves the key light so highlights slide across the steel.
 */
function Rig({
  signalsRef,
  shadows,
  calm,
}: {
  signalsRef: RefObject<StorySignals>;
  shadows: boolean;
  calm: boolean;
}) {
  const placed = useRef(false);
  const goal = useRef(new THREE.Vector3());
  const aim = useRef(new THREE.Vector3());
  const look = useRef(new THREE.Vector3());
  const side = useRef(new THREE.Vector3());
  const spring = useRef({ x: 0, y: 0, vx: 0, vy: 0, tilt: 0 });
  const lamp = useRef<THREE.DirectionalLight>(null);

  useFrame(({ camera, size, invalidate }, delta) => {
    const signals = signalsRef.current;
    const s = spring.current;
    const dt = Math.min(delta, 1 / 30);
    if (calm) {
      // No leaning with the pointer and no tipping into the scroll.
      s.x = s.y = s.vx = s.vy = s.tilt = 0;
    } else {
      s.vx += (90 * (signals.pointerX - s.x) - 16 * s.vx) * dt;
      s.vy += (90 * (signals.pointerY - s.y) - 16 * s.vy) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.tilt += (signals.velocity - s.tilt) * (1 - Math.exp(-6 * dt));
    }
    signals.velocity *= Math.exp(-5 * dt);

    // Under reduced motion the camera goes from stage to stage rather than following every pixel.
    const progress = calm ? Math.round(signals.progress) : signals.progress;
    const view = cameraAt(progress, size.width / size.height);
    goal.current.set(...view.position);
    aim.current.set(...view.target);
    const distance = goal.current.distanceTo(aim.current);
    side.current.subVectors(aim.current, goal.current).cross(camera.up).normalize();
    goal.current.addScaledVector(side.current, s.x * distance * 0.045);
    goal.current.y += (s.y * 0.03 + s.tilt * 0.022) * distance;

    const rate = calm ? 4 : 5;
    const ease = placed.current ? 1 - Math.exp(-rate * Math.min(delta, calm ? 0.25 : 0.1)) : 1;
    camera.position.lerp(goal.current, ease);
    const left = camera.position.distanceTo(goal.current);
    signals.travelling = calm && left > 0.6;
    // Lite may be drawing on demand: keep the frames coming until the camera has arrived.
    if (left > 0.01) invalidate();
    look.current.lerp(aim.current, ease);
    camera.lookAt(look.current);
    camera.rotateZ(-s.tilt * 0.012);
    placed.current = true;

    // Centre the line in the part of the sheet the title block leaves free.
    const lens = camera as THREE.PerspectiveCamera;
    if (signals.inset > 0) {
      lens.setViewOffset(size.width, size.height, 0, signals.inset / 2, size.width, size.height);
    } else if (lens.view?.enabled) lens.clearViewOffset();

    lamp.current?.position.set(8 + s.x * 10, 18, 10 - s.y * 8);
  });

  return (
    <directionalLight
      ref={lamp}
      position={[8, 18, 10]}
      intensity={1.3}
      castShadow={shadows}
      shadow-mapSize={[2048, 2048]}
      shadow-camera-left={-26}
      shadow-camera-right={26}
      shadow-camera-top={18}
      shadow-camera-bottom={-18}
      shadow-camera-near={1}
      shadow-camera-far={70}
      shadow-bias={-0.0004}
    />
  );
}

/** A label pinned to the drawing. It leans towards the pointer on hover. */
function Tag({ text }: { text: string }) {
  const pull = (event: PointerEvent<HTMLSpanElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - (box.left + box.width / 2);
    const dy = event.clientY - (box.top + box.height / 2);
    event.currentTarget.style.translate = `${dx * 0.25}px ${dy * 0.5}px`;
  };
  return (
    <span
      className="scene-tag"
      onPointerMove={pull}
      onPointerLeave={(event) => {
        event.currentTarget.style.translate = '0px 0px';
      }}
    >
      <span className="live-dot" />
      {text}
    </span>
  );
}

const projected = new THREE.Vector3();
const within = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

type Placing = {
  /** Lets another label measure this one. */
  boxRef?: RefObject<HTMLDivElement | null>;
  /** A label to step above or below when the two would collide. */
  avoidRef?: RefObject<HTMLDivElement | null>;
  side?: 'above' | 'below';
};

/**
 * A label at a point in the scene, kept inside the frame: it never clips at the edges of the sheet
 * or slides under its title block, and it moves aside for the label it is told to avoid.
 */
function Pinned({
  position,
  boxRef,
  avoidRef,
  side,
  portal,
  signalsRef,
  children,
}: Placing & {
  position: Point;
  portal: RefObject<HTMLDivElement>;
  signalsRef: RefObject<StorySignals>;
  children: ReactNode;
}) {
  const ownRef = useRef<HTMLDivElement>(null);
  const measureRef = boxRef ?? ownRef;
  const place = (
    object: THREE.Object3D,
    camera: THREE.Camera,
    size: { width: number; height: number },
  ) => {
    projected.setFromMatrixPosition(object.matrixWorld).project(camera);
    const width = measureRef.current?.offsetWidth ?? 0;
    const height = measureRef.current?.offsetHeight ?? 0;
    const lowest = size.height - signalsRef.current.inset - height / 2 - 8;
    const x = within(
      (projected.x * size.width) / 2 + size.width / 2,
      width / 2 + 8,
      size.width - width / 2 - 8,
    );
    let y = within(size.height / 2 - (projected.y * size.height) / 2, height / 2 + 8, lowest);
    const other = avoidRef?.current?.getBoundingClientRect();
    const frame = portal.current?.getBoundingClientRect();
    if (other && frame) {
      const top = other.top - frame.top;
      const bottom = other.bottom - frame.top;
      const clash =
        x + width / 2 + 6 > other.left - frame.left &&
        x - width / 2 - 6 < other.right - frame.left &&
        y + height / 2 + 4 > top &&
        y - height / 2 - 4 < bottom;
      if (clash) y = side === 'above' ? top - height / 2 - 6 : bottom + height / 2 + 6;
    }
    return [x, y];
  };
  return (
    <Html portal={portal} position={position} center zIndexRange={[5, 0]} calculatePosition={place}>
      <div ref={measureRef}>{children}</div>
    </Html>
  );
}

function Labels({
  stage,
  stationNames,
  tags,
  holdingTag,
  routeTag,
  labelsRef,
  signalsRef,
  calm,
}: Pick<
  SceneProps,
  | 'stage'
  | 'stationNames'
  | 'tags'
  | 'holdingTag'
  | 'routeTag'
  | 'labelsRef'
  | 'signalsRef'
  | 'calm'
>) {
  const width = useThree((state) => state.size.width);
  const blastRef = useRef<HTMLDivElement>(null);
  const kigaliRef = useRef<HTMLDivElement>(null);
  // A fixed container: without it drei moves each label after mounting, which breaks its React root.
  const portal = labelsRef as RefObject<HTMLDivElement>;
  const pin = (key: string, position: Point, content: ReactNode, placing?: Placing) => (
    <Pinned key={key} position={position} portal={portal} signalsRef={signalsRef} {...placing}>
      {content}
    </Pinned>
  );
  const moving = useRef(false);
  const invalidate = useThree((state) => state.invalidate);

  // A new label is only put in place by a frame, and Lite may not be drawing any.
  useEffect(() => {
    invalidate();
    const later = window.setTimeout(() => invalidate(), 250);
    return () => window.clearTimeout(later);
  }, [stage, width, invalidate]);

  // While the camera travels between stages, the labels step aside rather than skim the edges.
  useFrame(() => {
    const { progress, travelling } = signalsRef.current;
    const next = calm ? travelling : Math.abs(progress - Math.round(progress)) > 0.25;
    if (next === moving.current) return;
    moving.current = next;
    labelsRef.current?.toggleAttribute('data-moving', next);
  });

  if (stage === 0) {
    if (width <= 480) return null;
    return (
      <>
        {Object.values(STATION_X).map((x, index) =>
          pin(
            `station-${x}`,
            [x, 0, 3.6],
            <span className="station-name">
              {index + 1}. {stationNames[index]}
            </span>,
          ),
        )}
        {pin('kigali', KIGALI_AT, <span className="station-name">{routeTag}</span>)}
      </>
    );
  }

  const at = TAG_AT[stage - 1];
  const text = tags[stage - 1];
  if (!at || !text) return null;
  return (
    <>
      {pin(
        `tag-${stage}`,
        at,
        <Tag text={text} />,
        stage === 3
          ? { boxRef: blastRef }
          : stage === 5
            ? { avoidRef: kigaliRef, side: 'above' }
            : undefined,
      )}
      {/* Side by side where there is room; otherwise the second label drops below the first. */}
      {stage === 3 &&
        pin('holding', [STATION_X.chill + HOLDING_X, 3.45, 0], <Tag text={holdingTag} />, {
          avoidRef: blastRef,
          side: 'below',
        })}
      {stage === 5 &&
        pin('kigali', KIGALI_AT, <span className="station-name">{routeTag}</span>, {
          boxRef: kigaliRef,
        })}
    </>
  );
}

function Floor({ xRef, zRef }: Pick<SceneProps, 'xRef' | 'zRef'>) {
  const report = (event: ThreeEvent<globalThis.PointerEvent>) => {
    if (xRef.current) xRef.current.textContent = `X ${event.point.x.toFixed(2)}`;
    if (zRef.current) zRef.current.textContent = `Z ${event.point.z.toFixed(2)}`;
  };
  return (
    <>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.004, 0]}
        receiveShadow
        onPointerMove={report}
      >
        <planeGeometry args={[90, 44]} />
        <shadowMaterial transparent opacity={0.14} />
      </mesh>
      {/* offset so the heavier lines fall between stations */}
      <Grid
        position={[3.5, 0.002, 0]}
        args={[90, 44]}
        cellSize={1}
        cellThickness={0.6}
        cellColor="#dbe3ec"
        sectionSize={7}
        sectionThickness={1}
        sectionColor="#b3c0d1"
        fadeDistance={100}
        fadeStrength={1.5}
      />
      {/* direction of flow between stations */}
      <Baked>
        <Arrow at={[3.7, 0.02, 0.5]} />
        <Arrow at={[10.4, 0.02, 0.5]} />
      </Baked>
    </>
  );
}

/**
 * Studio lighting, built in the browser from plain light panels: nothing is downloaded. Memoised,
 * because drei draws the environment map again whenever its children are new objects, which would be
 * on every render of the scene: each time Lite wakes, settles or changes stage.
 */
const Studio = memo(function Studio({ resolution }: { resolution: number }) {
  return (
    <Environment resolution={resolution} frames={1} environmentIntensity={0.85}>
      <color attach="background" args={['#dbe3ec']} />
      <Lightformer
        intensity={2}
        position={[0, 10, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[24, 8, 1]}
      />
      <Lightformer
        intensity={1.2}
        position={[-16, 4, 6]}
        rotation={[0, Math.PI / 2, 0]}
        scale={[12, 3, 1]}
        color="#e0f2fe"
      />
      <Lightformer
        intensity={0.8}
        position={[16, 3, -8]}
        rotation={[0, -Math.PI / 2, 0]}
        scale={[12, 2, 1]}
      />
      <Lightformer
        intensity={0.6}
        position={[0, 3, 16]}
        rotation={[0, Math.PI, 0]}
        scale={[20, 1.5, 1]}
      />
    </Environment>
  );
});

/** Judges frames only while the scene animates continuously; see `createFrameBudget`. */
function FrameBudget({
  limit,
  continuous,
  onSlow,
}: {
  limit: number;
  continuous: boolean;
  onSlow: () => void;
}) {
  const [budget] = useState(() => createFrameBudget(limit));
  useFrame(() => {
    if (budget(performance.now(), continuous && document.visibilityState === 'visible')) onSlow();
  });
  return null;
}

/** Keeps the line moving gently while nobody is scrolling, then rests to save the battery. */
function Ambient() {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    const tick = window.setInterval(() => invalidate(), 40);
    const rest = window.setTimeout(() => window.clearInterval(tick), 60_000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(rest);
    };
  }, [invalidate]);
  return null;
}

/** Reports the first drawn frame, and a lost or restored WebGL context. */
function Watchdog({
  onReady,
  onLost,
  onRestored,
}: Pick<SceneProps, 'onReady' | 'onLost' | 'onRestored'>) {
  const canvas = useThree((state) => state.gl.domElement);
  const frames = useRef(0);
  useFrame(() => {
    frames.current += 1;
    if (frames.current === 2) onReady();
  });
  useEffect(() => {
    const lost = (event: Event) => {
      // Asking the browser to give the context back, so the 3D line can return.
      event.preventDefault();
      onLost();
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [canvas, onLost, onRestored]);
  return null;
}

export default function Scene({
  quality,
  detail,
  calm,
  running,
  stage,
  stationNames,
  tags,
  holdingTag,
  routeTag,
  signalsRef,
  xRef,
  zRef,
  labelsRef,
  onReady,
  onSlow,
  onLost,
  onRestored,
}: SceneProps) {
  const full = quality === 'full';
  const [active, setActive] = useState(true);
  const idle = useRef(0);

  // The lighter tier draws at full rate only while the page is being scrolled or touched.
  useEffect(() => {
    if (full) return;
    const signals = signalsRef.current;
    const settle = () => {
      window.clearTimeout(idle.current);
      idle.current = window.setTimeout(() => setActive(false), 1600);
    };
    signals.wake = () => {
      setActive(true);
      settle();
    };
    settle();
    return () => {
      window.clearTimeout(idle.current);
      signals.wake = noop;
    };
  }, [full, signalsRef]);

  const limit = full ? 30 : detail === 0 ? 45 : 50;
  // Lite gives up sharpness first: down to three quarters of a pixel per CSS pixel.
  const dpr: number | [number, number] = full
    ? [1, 1.75]
    : detail === 0
      ? [1, 1.5]
      : detail === 1
        ? 1
        : 0.75;

  return (
    <Canvas
      flat
      shadows={full ? 'percentage' : false}
      dpr={dpr}
      frameloop={running ? (full || active ? 'always' : 'demand') : 'never'}
      camera={{ fov: 35, near: 0.5, far: 220 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
    >
      <hemisphereLight args={['#ffffff', '#cbd5e1', 0.9]} />
      <Rig signalsRef={signalsRef} shadows={full} calm={calm} />
      <Studio resolution={full ? 128 : 64} />

      <StillContext value={calm}>
        <KitProvider>
          <Floor xRef={xRef} zRef={zRef} />
          <group position={[STATION_X.intake, 0, 0]}>
            <Intake />
            <Dimension width={5} />
          </group>
          <group position={[STATION_X.rail, 0, 0]}>
            <Rail trolleys={full ? 5 : 4} />
            <Dimension width={7.6} />
          </group>
          <group position={[STATION_X.chill, 0, 0]}>
            <ChillRoom
              particles={full ? 260 : detail < 2 ? 90 : 45}
              rich={full}
              mist={full || detail < 2}
            />
            <Dimension width={5} />
          </group>
          <group position={[STATION_X.cutting, 0, 0]}>
            <CuttingHall signalsRef={signalsRef} />
            <Dimension width={4.4} />
          </group>
          <group position={[STATION_X.truck, 0, 0]}>
            <Truck />
            <Dimension width={4.4} />
          </group>
        </KitProvider>
      </StillContext>

      <Labels
        stage={stage}
        stationNames={stationNames}
        tags={tags}
        holdingTag={holdingTag}
        routeTag={routeTag}
        labelsRef={labelsRef}
        signalsRef={signalsRef}
        calm={calm}
      />
      {/* The lightest Lite has nothing left to give up, so it stops timing itself. */}
      {(full || detail < 2) && (
        <FrameBudget key={limit} limit={limit} continuous={full || active} onSlow={onSlow} />
      )}
      {/* Once Lite has stepped down, or under reduced motion, it draws only when something changes. */}
      {!full && !active && running && !calm && detail === 0 && <Ambient />}
      <Watchdog onReady={onReady} onLost={onLost} onRestored={onRestored} />
    </Canvas>
  );
}
