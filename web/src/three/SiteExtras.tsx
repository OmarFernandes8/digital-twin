import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { BoxGeometry, CanvasTexture, Color, Object3D, RepeatWrapping, type Group, type InstancedMesh, type Mesh, type MeshStandardMaterial } from 'three';

/*
 * Site surroundings that bring the plant to life: perimeter fence with an automatic sliding gate,
 * a staff car park, an office with windows and an entrance door that open by themselves, a warehouse
 * with roller shutters, and a delivery truck that drives in, unloads and leaves.
 * Purely visual: none of this is part of the monitored data.
 */

// Site boundary (x from W to E, z from N to S). The gate sits on the south side.
const FENCE = { w: -68, e: 70, n: -64, s: 48 };
const GATE_X = 0;
const GATE_W = 12;

/** Shared position of the moving truck so the gate and warehouse doors can react to it. */
const truck = { x: 0, z: 70, docked: false };

/* ---------------------------------------------------------------- fence */

function useChainLink() {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(190,198,205,0.9)';
    g.lineWidth = 3;
    for (const o of [-64, 0, 64]) {
      g.beginPath(); g.moveTo(o, 0); g.lineTo(o + 64, 64); g.stroke();
      g.beginPath(); g.moveTo(o + 64, 0); g.lineTo(o, 64); g.stroke();
    }
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    return t;
  }, []);
}

/** One straight run of chain-link fence between two points, 2.4 m high, with barbed wire on top. */
function FenceRun({ a, b }: { a: [number, number]; b: [number, number] }) {
  const tex = useChainLink();
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const map = useMemo(() => {
    const t = tex.clone();
    t.repeat.set(len / 0.6, 2.2 / 0.6);
    t.needsUpdate = true;
    return t;
  }, [tex, len]);
  const posts = Math.max(1, Math.round(len / 3));
  const postsRef = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = postsRef.current;
    if (!m) return;
    const o = new Object3D();
    for (let i = 0; i <= posts; i++) {
      o.position.set((i / posts) * len, 1.3, 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [posts, len]);
  return (
    <group position={[a[0], 0, a[1]]} rotation={[0, -angle, 0]}>
      <mesh position={[len / 2, 1.2, 0]}>
        <planeGeometry args={[len, 2.2]} />
        <meshStandardMaterial map={map} transparent alphaTest={0.3} side={2} metalness={0.6} roughness={0.5} />
      </mesh>
      <instancedMesh ref={postsRef} args={[undefined, undefined, posts + 1]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 2.6, 8]} />
        <meshStandardMaterial color="#9aa1a8" metalness={0.7} roughness={0.4} />
      </instancedMesh>
      {[2.35, 2.5, 2.62].map((y) => (
        <mesh key={y} position={[len / 2, y, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.012, 0.012, len, 4]} />
          <meshStandardMaterial color="#8a9097" metalness={0.7} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function Fence() {
  const { w, e, n, s } = FENCE;
  const gl = GATE_X - GATE_W / 2;
  const gr = GATE_X + GATE_W / 2;
  return (
    <group>
      <FenceRun a={[w, n]} b={[e, n]} />
      <FenceRun a={[e, n]} b={[e, s]} />
      <FenceRun a={[w, s]} b={[w, n]} />
      <FenceRun a={[gr + 1.2, s]} b={[e, s]} />
      <FenceRun a={[w, s]} b={[gl - 1.2, s]} />
    </group>
  );
}

/* ----------------------------------------------------------------- gate */

/** Motorised sliding gate: opens while the truck is near, then closes again. Yellow/black posts and a warning beacon. */
function Gate() {
  const leaf = useRef<Group>(null);
  const beacon = useRef<Mesh>(null);
  const open = useRef(0);
  useFrame((state, dt) => {
    const near = Math.abs(truck.x - GATE_X) < 8 && Math.abs(truck.z - FENCE.s) < 16;
    open.current += ((near ? 1 : 0) - open.current) * Math.min(1, dt * 1.6);
    if (leaf.current) leaf.current.position.x = -open.current * (GATE_W + 0.6);
    if (beacon.current) {
      const moving = near ? open.current < 0.98 : open.current > 0.02;
      (beacon.current.material as MeshStandardMaterial).emissiveIntensity = moving ? (Math.sin(state.clock.elapsedTime * 12) > 0 ? 3 : 0.2) : 0.15;
    }
  });
  const bars = Array.from({ length: 25 }, (_, i) => -GATE_W / 2 + 0.25 + i * ((GATE_W - 0.5) / 24));
  return (
    <group position={[GATE_X, 0, FENCE.s]}>
      {/* Gate posts with hazard stripes */}
      {[-GATE_W / 2 - 0.6, GATE_W / 2 + 0.6].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 1.4, 0]} castShadow>
            <boxGeometry args={[0.35, 2.8, 0.35]} />
            <meshStandardMaterial color="#f2b705" roughness={0.5} />
          </mesh>
          {[0.5, 1.2, 1.9].map((y) => (
            <mesh key={y} position={[0, y, 0]} rotation={[0, 0, 0.6]}>
              <boxGeometry args={[0.37, 0.18, 0.37]} />
              <meshStandardMaterial color="#141414" roughness={0.6} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Rail and the sliding leaf */}
      <mesh position={[-GATE_W / 2, 0.03, 0.25]}>
        <boxGeometry args={[GATE_W * 2 + 2, 0.06, 0.12]} />
        <meshStandardMaterial color="#5d646b" metalness={0.7} roughness={0.4} />
      </mesh>
      <group ref={leaf}>
        {[0.25, 2.25].map((y) => (
          <mesh key={y} position={[0, y, 0.25]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.06, 0.06, GATE_W, 10]} />
            <meshStandardMaterial color="#c9ced3" metalness={0.8} roughness={0.3} />
          </mesh>
        ))}
        {bars.map((x) => (
          <mesh key={x} position={[x, 1.25, 0.25]}>
            <cylinderGeometry args={[0.025, 0.025, 2.0, 6]} />
            <meshStandardMaterial color="#c9ced3" metalness={0.8} roughness={0.3} />
          </mesh>
        ))}
        {[-GATE_W / 2 + 0.6, GATE_W / 2 - 0.6].map((x) => (
          <mesh key={x} position={[x, 0.12, 0.25]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.12, 0.12, 0.06, 14]} />
            <meshStandardMaterial color="#222" />
          </mesh>
        ))}
      </group>
      {/* Motor housing and warning beacon */}
      <mesh position={[GATE_W / 2 + 1.3, 0.45, 0.6]} castShadow>
        <boxGeometry args={[0.6, 0.9, 0.45]} />
        <meshStandardMaterial color="#3a4048" roughness={0.6} />
      </mesh>
      <mesh ref={beacon} position={[GATE_W / 2 + 0.6, 2.95, 0]}>
        <sphereGeometry args={[0.13, 14, 10]} />
        <meshStandardMaterial color="#ff8c00" emissive="#ff8c00" emissiveIntensity={0.15} />
      </mesh>
      <GuardHouse />
    </group>
  );
}

function GuardHouse() {
  return (
    <group position={[GATE_W / 2 + 4.5, 0, -2.5]}>
      <RoundedBox args={[3.2, 2.8, 2.6]} radius={0.08} position={[0, 1.4, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#d9dde0" roughness={0.6} />
      </RoundedBox>
      <mesh position={[0, 2.92, 0]} castShadow>
        <boxGeometry args={[3.6, 0.18, 3.0]} />
        <meshStandardMaterial color="#2a2e33" roughness={0.7} />
      </mesh>
      {/* Wrap-around windows */}
      <mesh position={[0, 1.85, 1.31]}>
        <planeGeometry args={[2.6, 1.0]} />
        <meshPhysicalMaterial color="#9fc3d4" roughness={0.05} metalness={0.3} emissive="#fff3c4" emissiveIntensity={0.25} />
      </mesh>
      <mesh position={[-1.61, 1.85, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[2.0, 1.0]} />
        <meshPhysicalMaterial color="#9fc3d4" roughness={0.05} metalness={0.3} emissive="#fff3c4" emissiveIntensity={0.25} />
      </mesh>
      <mesh position={[1.61, 1.1, 0.3]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[0.9, 2.0]} />
        <meshStandardMaterial color="#3a4048" roughness={0.6} />
      </mesh>
      {/* Barrier arm across the exit lane */}
      <mesh position={[-1.6, 0.5, 2.0]}>
        <boxGeometry args={[0.3, 1.0, 0.3]} />
        <meshStandardMaterial color="#f2b705" roughness={0.5} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------- vehicles */

export type VehicleKind = 'sedan' | 'hatchback' | 'coupe' | 'suv' | 'pickup' | 'van' | 'microbus' | 'boxtruck';

const GLASS = <meshPhysicalMaterial color="#1d2a33" roughness={0.05} metalness={0.6} clearcoat={1} />;
const TYRE = <meshStandardMaterial color="#121314" roughness={0.9} />;
const RIM = <meshStandardMaterial color="#b9bfc5" metalness={0.9} roughness={0.25} />;

interface Spec { len: number; w: number; bodyH: number; cabin?: { len: number; h: number; x: number; taper: number }; wheel: number; ride: number; bed?: boolean; box?: boolean }

const SPECS: Record<VehicleKind, Spec> = {
  sedan: { len: 4.8, w: 1.85, bodyH: 0.62, cabin: { len: 2.6, h: 0.5, x: -0.1, taper: 0.55 }, wheel: 0.34, ride: 0.18 },
  hatchback: { len: 4.25, w: 1.8, bodyH: 0.62, cabin: { len: 2.35, h: 0.55, x: -0.35, taper: 0.4 }, wheel: 0.32, ride: 0.17 },
  coupe: { len: 5.0, w: 1.92, bodyH: 0.6, cabin: { len: 2.1, h: 0.44, x: -0.35, taper: 0.7 }, wheel: 0.36, ride: 0.15 },
  suv: { len: 4.9, w: 1.95, bodyH: 0.85, cabin: { len: 3.0, h: 0.62, x: -0.3, taper: 0.25 }, wheel: 0.4, ride: 0.28 },
  pickup: { len: 5.8, w: 2.05, bodyH: 0.9, cabin: { len: 1.9, h: 0.68, x: 0.55, taper: 0.25 }, wheel: 0.42, ride: 0.32, bed: true },
  van: { len: 5.6, w: 2.0, bodyH: 1.0, cabin: { len: 4.3, h: 1.05, x: -0.45, taper: 0.35 }, wheel: 0.36, ride: 0.22 },
  microbus: { len: 4.9, w: 1.95, bodyH: 0.95, cabin: { len: 4.4, h: 0.85, x: -0.15, taper: 0.15 }, wheel: 0.36, ride: 0.2 },
  boxtruck: { len: 7.4, w: 2.4, bodyH: 1.15, cabin: { len: 1.9, h: 1.0, x: 2.5, taper: 0.2 }, wheel: 0.5, ride: 0.45, box: true },
};

/**
 * Cabin shape: a box whose roof is shorter than its base, so the windscreen and rear window slope.
 * `front` / `back` are how far (m) the roof edge sits inside the base at each end.
 */
function useCabinGeometry(len: number, h: number, w: number, front: number, back: number) {
  return useMemo(() => {
    const g = new BoxGeometry(len, h, w, 1, 1, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0) {
        const x = pos.getX(i);
        pos.setX(i, x > 0 ? x - front : x + back);
        pos.setZ(i, pos.getZ(i) * 0.9);
      }
    }
    g.computeVertexNormals();
    return g;
  }, [len, h, w, front, back]);
}

/** Generic, unbranded vehicle along +X (front at +X). */
export function Vehicle({ kind, color, two = false }: { kind: VehicleKind; color: string; two?: boolean }) {
  const s = SPECS[kind];
  const paint = useMemo(() => new Color(color), [color]);
  const body = <meshPhysicalMaterial color={paint} metalness={0.55} roughness={0.32} clearcoat={1} clearcoatRoughness={0.12} />;
  const yBody = s.ride + s.wheel * 0.55 + s.bodyH / 2;
  const cab = s.cabin ?? { len: 1, h: 0.5, x: 0, taper: 0.3 };
  const glassGeo = useCabinGeometry(cab.len, cab.h, s.w * 0.9, cab.len * cab.taper * 0.45, cab.len * cab.taper * 0.3);
  const roofLen = cab.len * (1 - cab.taper * 0.75);
  const axles = [s.len / 2 - s.wheel * 1.9, -s.len / 2 + s.wheel * 2.0];
  if (s.box) axles[1] = -s.len / 2 + 1.3;
  return (
    <group>
      {/* Lower body */}
      <RoundedBox args={[s.len, s.bodyH, s.w]} radius={Math.min(0.18, s.bodyH * 0.3)} smoothness={3} position={[0, yBody, 0]} castShadow>
        {body}
      </RoundedBox>
      {/* Cabin / greenhouse */}
      {s.cabin && !s.box && (
        <group position={[s.cabin.x, yBody + s.bodyH / 2 + s.cabin.h / 2 - 0.02, 0]}>
          <mesh geometry={glassGeo} castShadow>
            {GLASS}
          </mesh>
          {/* Roof panel in body colour */}
          <RoundedBox args={[roofLen, 0.07, s.w * 0.82]} radius={0.03} position={[-cab.len * cab.taper * 0.075, s.cabin.h / 2 + 0.02, 0]}>
            {body}
          </RoundedBox>
          {two && (
            <mesh position={[-s.cabin.len * 0.1, 0, 0]}>
              <boxGeometry args={[s.cabin.len * 0.98, s.cabin.h * 0.02, s.w * 0.92]} />
              <meshStandardMaterial color="#f4f4f2" />
            </mesh>
          )}
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.12, s.cabin.h * 0.96, s.w * 0.84]} />
            {body}
          </mesh>
        </group>
      )}
      {/* Box truck: cab and cargo box */}
      {s.box && (
        <group>
          <RoundedBox args={[1.9, 1.3, s.w * 0.96]} radius={0.15} smoothness={3} position={[s.len / 2 - 0.95, yBody + s.bodyH / 2 + 0.55, 0]} castShadow>
            {body}
          </RoundedBox>
          <mesh position={[s.len / 2 - 0.02, yBody + s.bodyH / 2 + 0.75, 0]}>
            <boxGeometry args={[0.06, 0.7, s.w * 0.82]} />
            {GLASS}
          </mesh>
          <RoundedBox args={[s.len - 2.1, 2.5, s.w]} radius={0.06} smoothness={2} position={[-1.05, yBody + 1.0, 0]} castShadow>
            <meshStandardMaterial color="#eef0f2" roughness={0.45} />
          </RoundedBox>
          <mesh position={[-1.05, yBody + 0.2, s.w / 2 + 0.01]}>
            <planeGeometry args={[s.len - 2.3, 0.25]} />
            <meshStandardMaterial color={color} />
          </mesh>
        </group>
      )}
      {/* Pickup bed */}
      {s.bed && (
        <group position={[-s.len / 2 + 1.0, yBody + s.bodyH / 2 + 0.2, 0]}>
          {[-1, 1].map((sd) => (
            <mesh key={sd} position={[0, 0, sd * (s.w / 2 - 0.05)]}>
              <boxGeometry args={[1.9, 0.4, 0.08]} />
              {body}
            </mesh>
          ))}
          <mesh position={[-0.95, 0, 0]}>
            <boxGeometry args={[0.08, 0.4, s.w - 0.1]} />
            {body}
          </mesh>
          <mesh position={[0, -0.18, 0]}>
            <boxGeometry args={[1.9, 0.04, s.w - 0.1]} />
            <meshStandardMaterial color="#1a1b1c" roughness={0.9} />
          </mesh>
        </group>
      )}
      {/* Grille, lights and bumpers */}
      <mesh position={[s.len / 2 + 0.005, yBody - 0.02, 0]}>
        <boxGeometry args={[0.02, s.bodyH * 0.38, s.w * (kind === 'coupe' || kind === 'pickup' ? 0.72 : 0.5)]} />
        <meshStandardMaterial color="#0d0e0f" metalness={0.5} roughness={0.4} />
      </mesh>
      {[-1, 1].map((sd) => (
        <group key={sd}>
          <mesh position={[s.len / 2 + 0.01, yBody + s.bodyH * 0.18, sd * s.w * 0.36]}>
            <boxGeometry args={[0.02, 0.12, 0.32]} />
            <meshStandardMaterial color="#f8fbff" emissive="#eef6ff" emissiveIntensity={0.6} />
          </mesh>
          <mesh position={[-s.len / 2 - 0.01, yBody + s.bodyH * 0.2, sd * s.w * 0.38]}>
            <boxGeometry args={[0.02, 0.12, 0.3]} />
            <meshStandardMaterial color="#c0101a" emissive="#ff1a2a" emissiveIntensity={0.45} />
          </mesh>
          {/* Mirrors */}
          {s.cabin && (
            <mesh position={[s.box ? s.len / 2 - 0.4 : s.cabin.x + s.cabin.len * 0.32, yBody + s.bodyH / 2 + 0.12, sd * (s.w / 2 + 0.08)]}>
              <boxGeometry args={[0.12, 0.12, 0.16]} />
              {body}
            </mesh>
          )}
        </group>
      ))}
      <mesh position={[s.len / 2 + 0.06, s.ride + s.wheel * 0.5, 0]}>
        <boxGeometry args={[0.12, 0.2, s.w * 0.98]} />
        <meshStandardMaterial color={kind === 'pickup' || kind === 'boxtruck' ? '#b8bec4' : '#1b1c1e'} metalness={kind === 'pickup' ? 0.9 : 0.2} roughness={0.35} />
      </mesh>
      {/* Wheels */}
      {axles.map((x) =>
        [-1, 1].map((sd) => (
          <group key={`${x}${sd}`} position={[x, s.wheel, sd * (s.w / 2 - 0.12)]} rotation={[Math.PI / 2, 0, 0]}>
            <mesh castShadow>
              <cylinderGeometry args={[s.wheel, s.wheel, 0.26, 24]} />
              {TYRE}
            </mesh>
            <mesh position={[0, sd * 0.135, 0]}>
              <cylinderGeometry args={[s.wheel * 0.6, s.wheel * 0.6, 0.02, 18]} />
              {RIM}
            </mesh>
          </group>
        )),
      )}
    </group>
  );
}

/* --------------------------------------------------------------- parking */

const PARKED: Array<{ kind: VehicleKind; color: string; two?: boolean }> = [
  { kind: 'coupe', color: '#b3121b' },
  { kind: 'pickup', color: '#1f2a36' },
  { kind: 'hatchback', color: '#2d5d9f' },
  { kind: 'suv', color: '#e8e9ea' },
  { kind: 'sedan', color: '#4a4f55' },
  { kind: 'microbus', color: '#e07b1a', two: true },
  { kind: 'coupe', color: '#f2c200' },
  { kind: 'hatchback', color: '#d9dcdf' },
  { kind: 'van', color: '#f4f5f6' },
  { kind: 'sedan', color: '#0f3d2e' },
  { kind: 'suv', color: '#2b2d30' },
  { kind: 'microbus', color: '#2f80c3', two: true },
  { kind: 'pickup', color: '#8a1c1c' },
  { kind: 'hatchback', color: '#7a8b2a' },
  { kind: 'van', color: '#1d4e89' },
];

/** Staff car park between the office and the gate road: two rows of bays and an aisle. */
function CarPark() {
  const origin: [number, number] = [-41, 31];
  const bay = 2.9;
  const cols = 9;
  return (
    <group position={[origin[0], 0, origin[1]]}>
      <mesh position={[cols * bay / 2 - bay / 2, 0.025, 6]} receiveShadow>
        <boxGeometry args={[cols * bay + 2, 0.05, 15]} />
        <meshStandardMaterial color="#26292d" roughness={0.95} />
      </mesh>
      {/* Bay lines */}
      {[0, 1].map((row) =>
        Array.from({ length: cols + 1 }, (_, i) => (
          <mesh key={`${row}${i}`} position={[i * bay - bay / 2, 0.055, row ? 10.5 : 1.5]}>
            <boxGeometry args={[0.1, 0.01, 5]} />
            <meshStandardMaterial color="#e6e6e0" roughness={0.6} />
          </mesh>
        )),
      )}
      {/* Wheel stops and a lamp post */}
      {[0, 1].map((row) =>
        Array.from({ length: cols }, (_, i) => (
          <mesh key={`s${row}${i}`} position={[i * bay, 0.08, row ? 12.6 : -0.6]}>
            <boxGeometry args={[1.4, 0.12, 0.2]} />
            <meshStandardMaterial color="#9aa0a6" roughness={0.9} />
          </mesh>
        )),
      )}
      {[-1.8, cols * bay - 1].map((x) => (
        <group key={x} position={[x, 0, 6]}>
          <mesh position={[0, 3, 0]}>
            <cylinderGeometry args={[0.07, 0.09, 6, 10]} />
            <meshStandardMaterial color="#5d646b" metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh position={[0.4, 6, 0]}>
            <boxGeometry args={[0.9, 0.12, 0.3]} />
            <meshStandardMaterial color="#2a2e33" emissive="#fff4d6" emissiveIntensity={0.25} />
          </mesh>
        </group>
      ))}
      {/* Cars: front row nose-in to the north, back row nose-in to the south, some bays free */}
      {PARKED.map((v, i) => {
        const row = i < 8 ? 0 : 1;
        const col = row ? i - 8 : i;
        const slot = row ? [0, 1, 2, 4, 5, 7, 8][col] : [0, 1, 2, 3, 5, 6, 7, 8][col];
        if (slot === undefined) return null;
        return (
          <group key={i} position={[slot * bay, 0, row ? 10.3 : 1.7]} rotation={[0, row ? -Math.PI / 2 : Math.PI / 2, 0]}>
            <Vehicle kind={v.kind} color={v.color} two={v.two} />
          </group>
        );
      })}
    </group>
  );
}

/* --------------------------------------------------- office with automation */

/** A top-hung window that tilts open and closed on its own schedule. */
function TiltWindow({ position, phase }: { position: [number, number, number]; phase: number }) {
  const sash = useRef<Group>(null);
  useFrame(({ clock }) => {
    // Opens for a while, then closes: a smooth cycle per window, offset by its phase.
    const t = (clock.elapsedTime * 0.12 + phase) % 1;
    const open = t < 0.45 ? Math.min(1, t / 0.08) : Math.max(0, 1 - (t - 0.45) / 0.08);
    if (sash.current) sash.current.rotation.x = -open * 0.45;
  });
  return (
    <group position={position}>
      <mesh position={[0, 0, -0.04]}>
        <boxGeometry args={[1.5, 1.2, 0.06]} />
        <meshStandardMaterial color="#121416" emissive="#ffe7b0" emissiveIntensity={0.22} />
      </mesh>
      <group ref={sash} position={[0, 0.58, 0]}>
        <mesh position={[0, -0.58, 0.02]}>
          <boxGeometry args={[1.42, 1.14, 0.05]} />
          <meshPhysicalMaterial color="#a9c6d4" roughness={0.05} metalness={0.4} transparent opacity={0.55} />
        </mesh>
        {[[0, 0, 1.46, 0.06], [0, -1.16, 1.46, 0.06], [-0.71, -0.58, 0.06, 1.2], [0.71, -0.58, 0.06, 1.2]].map(([x, y, w, h], i) => (
          <mesh key={i} position={[x, y, 0.03]}>
            <boxGeometry args={[w, h, 0.07]} />
            <meshStandardMaterial color="#3a3f45" metalness={0.5} roughness={0.4} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Glass sliding entrance door: opens on a timer as if someone walked up to it. */
function SlidingDoor({ position }: { position: [number, number, number] }) {
  const left = useRef<Group>(null);
  const right = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime % 14;
    const target = t > 3 && t < 7 ? 1 : 0;
    for (const [ref, sd] of [[left, -1], [right, 1]] as const) {
      if (!ref.current) continue;
      const x = sd * (0.55 + target * 0.95);
      ref.current.position.x += (x - ref.current.position.x) * 0.08;
    }
  });
  return (
    <group position={position}>
      <mesh position={[0, 1.2, -0.06]}>
        <boxGeometry args={[2.4, 2.4, 0.05]} />
        <meshStandardMaterial color="#141618" emissive="#ffe7b0" emissiveIntensity={0.3} />
      </mesh>
      {[left, right].map((ref, i) => (
        <group key={i} ref={ref} position={[i ? 0.55 : -0.55, 0, 0.02]}>
          <mesh position={[0, 1.15, 0]}>
            <boxGeometry args={[1.1, 2.3, 0.04]} />
            <meshPhysicalMaterial color="#b8d2de" roughness={0.04} metalness={0.3} transparent opacity={0.45} />
          </mesh>
          <mesh position={[0, 1.15, 0.03]}>
            <boxGeometry args={[1.12, 2.32, 0.02]} />
            <meshStandardMaterial color="#5d646b" wireframe />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 2.55, 0.1]}>
        <boxGeometry args={[3.0, 0.3, 0.3]} />
        <meshStandardMaterial color="#2a2e33" />
      </mesh>
    </group>
  );
}

/** Two-storey office / control building replacing the plain block: automatic door and windows. */
function Office() {
  const W = 14;
  const H = 7;
  const D = 8;
  return (
    <group position={[-54, 0, 30]}>
      <RoundedBox args={[W, H, D]} radius={0.1} position={[0, H / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#c9cdd1" roughness={0.7} />
      </RoundedBox>
      <mesh position={[0, H + 0.2, 0]}>
        <boxGeometry args={[W + 0.4, 0.4, D + 0.4]} />
        <meshStandardMaterial color="#2a2e33" roughness={0.7} />
      </mesh>
      {/* Rooftop units */}
      {[-4, -1].map((x) => (
        <mesh key={x} position={[x, H + 0.9, -1]} castShadow>
          <boxGeometry args={[2, 1.0, 1.6]} />
          <meshStandardMaterial color="#8d949b" metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
      {/* Windows on the front (+Z), two floors */}
      {[1.9, 5.0].map((y, row) =>
        [-5.2, -3.2, 3.2, 5.2].map((x, i) => (
          <TiltWindow key={`${row}${i}`} position={[x, y, D / 2 + 0.03]} phase={(row * 4 + i) * 0.137} />
        )),
      )}
      {[-1.2, 1.2].map((x) => <TiltWindow key={x} position={[x, 5.0, D / 2 + 0.03]} phase={0.6 + x * 0.1} />)}
      <SlidingDoor position={[0, 0, D / 2 + 0.03]} />
      {/* Canopy and sign band */}
      <mesh position={[0, 2.85, D / 2 + 0.9]} castShadow>
        <boxGeometry args={[4, 0.12, 1.8]} />
        <meshStandardMaterial color="#2a2e33" />
      </mesh>
      <mesh position={[0, 6.55, D / 2 + 0.03]}>
        <planeGeometry args={[6, 0.5]} />
        <meshStandardMaterial color="#d7ff3a" emissive="#d7ff3a" emissiveIntensity={0.35} />
      </mesh>
    </group>
  );
}

/* ---------------------------------------------- warehouse doors and delivery */

const DOCK_X = [14, 20, 26];
const WAREHOUSE_FRONT_Z = 29.5;

/** Roller shutter that rolls up (shrinks into its drum) when open. */
function RollerShutter({ x, docked }: { x: number; docked: boolean }) {
  const curtain = useRef<Mesh>(null);
  const open = useRef(0);
  useFrame(({ clock }, dt) => {
    // The dock door follows the truck; the others open now and then as if forklifts pass.
    const want = docked ? (truck.docked ? 1 : 0) : (clock.elapsedTime + x) % 30 < 8 ? 1 : 0;
    open.current += (want - open.current) * Math.min(1, dt * 0.9);
    const m = curtain.current;
    if (m) {
      const h = 4.2 * (1 - open.current * 0.92);
      m.scale.y = h / 4.2;
      m.position.y = 4.4 - h / 2;
    }
  });
  return (
    <group position={[x, 0, WAREHOUSE_FRONT_Z - 0.05]}>
      <mesh position={[0, 2.2, -0.02]}>
        <boxGeometry args={[4.0, 4.4, 0.04]} />
        <meshStandardMaterial color="#0e0f10" emissive="#ffe2a0" emissiveIntensity={0.15} />
      </mesh>
      <mesh ref={curtain} position={[0, 2.2, 0]} castShadow>
        <boxGeometry args={[3.9, 4.2, 0.06]} />
        <meshStandardMaterial color="#a9b0b7" metalness={0.6} roughness={0.45} />
      </mesh>
      <mesh position={[0, 4.6, 0.12]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.25, 0.25, 4.2, 16]} />
        <meshStandardMaterial color="#5d646b" metalness={0.6} roughness={0.4} />
      </mesh>
      {[-2.1, 2.1].map((sx) => (
        <mesh key={sx} position={[sx, 2.2, 0.1]}>
          <boxGeometry args={[0.18, 4.6, 0.2]} />
          <meshStandardMaterial color="#f2b705" />
        </mesh>
      ))}
      {/* Dock leveller */}
      <mesh position={[0, 0.6, -0.6]}>
        <boxGeometry args={[3.6, 1.2, 1.2]} />
        <meshStandardMaterial color="#3a3f45" />
      </mesh>
    </group>
  );
}

/** Route of the delivery truck: in through the gate, along the road to the dock, round and out again. */
const ROUTE: Array<[number, number, number?]> = [
  [2, 78], [2, 28], [6, 26], [20, 26, 9], [33, 26], [35, 24], [33, 22.4], [2, 22.4], [-2, 24.5], [-2, 78],
];

function DeliveryTruck() {
  const ref = useRef<Group>(null);
  const seg = useRef(0);
  const along = useRef(0);
  const wait = useRef(0);
  const heading = useRef(-Math.PI / 2);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const g = ref.current;
    if (!g) return;
    const a = ROUTE[seg.current];
    const b = ROUTE[(seg.current + 1) % ROUTE.length];
    if (wait.current > 0) {
      wait.current -= dt;
      truck.docked = wait.current > 1.5;
    } else {
      truck.docked = false;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      along.current += (7 * dt) / Math.max(len, 0.001);
      if (along.current >= 1) {
        along.current = 0;
        seg.current = (seg.current + 1) % ROUTE.length;
        if (b[2]) wait.current = b[2];
        // Loop: jump back to the start once outside the gate.
        if (seg.current === ROUTE.length - 1) seg.current = 0;
      }
    }
    const p = ROUTE[seg.current];
    const q = ROUTE[(seg.current + 1) % ROUTE.length];
    const x = p[0] + (q[0] - p[0]) * along.current;
    const z = p[1] + (q[1] - p[1]) * along.current;
    const target = Math.atan2(-(q[1] - p[1]), q[0] - p[0]);
    let d = target - heading.current;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    heading.current += d * Math.min(1, dt * 4);
    g.position.set(x, 0, z);
    g.rotation.y = heading.current;
    truck.x = x;
    truck.z = z;
  });
  return (
    <group ref={ref}>
      <Vehicle kind="boxtruck" color="#c2410c" />
    </group>
  );
}

/** Parked semi-trailer at the far dock to fill the yard. */
function ParkedTrailer() {
  return (
    <group position={[37, 0, 35]} rotation={[0, Math.PI / 2, 0]}>
      <group position={[0, 0, 0]}>
        <mesh position={[0, 2.05, 0]} castShadow>
          <boxGeometry args={[9, 2.7, 2.5]} />
          <meshStandardMaterial color="#e9ebed" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.65, 0]}>
          <boxGeometry args={[8.6, 0.25, 1.2]} />
          <meshStandardMaterial color="#2a2e33" />
        </mesh>
        {[-3.2, -2.1].map((x) =>
          [-1, 1].map((sd) => (
            <mesh key={`${x}${sd}`} position={[x, 0.5, sd * 1.05]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.5, 0.5, 0.3, 20]} />
              <meshStandardMaterial color="#121314" roughness={0.9} />
            </mesh>
          )),
        )}
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[3.2, 0.5, sd * 0.9]}>
            <boxGeometry args={[0.1, 0.9, 0.1]} />
            <meshStandardMaterial color="#5d646b" />
          </mesh>
        ))}
        <mesh position={[0, 2.5, 1.26]}>
          <planeGeometry args={[8.6, 0.35]} />
          <meshStandardMaterial color="#1d4e89" />
        </mesh>
      </group>
    </group>
  );
}

/** Road from the main east-west road down to the gate and out of the site. */
function GateRoad() {
  return (
    <group>
      <mesh position={[0, 0.02, (24 + 82) / 2]} receiveShadow>
        <boxGeometry args={[8, 0.04, 82 - 24]} />
        <meshStandardMaterial color="#1e2124" roughness={1} />
      </mesh>
      {Array.from({ length: 13 }, (_, i) => (
        <mesh key={i} position={[0, 0.05, 30 + i * 4]}>
          <boxGeometry args={[0.15, 0.01, 1.6]} />
          <meshStandardMaterial color="#f2f2ee" />
        </mesh>
      ))}
      {/* Stop line inside the gate */}
      <mesh position={[0, 0.05, FENCE.s - 3]}>
        <boxGeometry args={[8, 0.01, 0.3]} />
        <meshStandardMaterial color="#f2f2ee" />
      </mesh>
    </group>
  );
}

export function SiteExtras() {
  return (
    <group>
      <Fence />
      <GateRoad />
      <Gate />
      <CarPark />
      <Office />
      {DOCK_X.map((x) => <RollerShutter key={x} x={x} docked={x === 20} />)}
      <DeliveryTruck />
      <ParkedTrailer />
    </group>
  );
}
