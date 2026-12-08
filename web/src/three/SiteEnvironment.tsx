import { Html } from '@react-three/drei';
import { PlaneGeometry } from 'three';
import type { SiteArea } from '@dt/shared';
import { SiteExtras } from './SiteExtras';

/**
 * Static site infrastructure: ground, area pads, production hall, roads,
 * pipe racks, tank and support buildings. Purely visual.
 */

function Pad({ area }: { area: SiteArea }) {
  const [cx, cz] = area.center;
  const [w, d] = area.size;
  return (
    <group position={[cx, 0, cz]}>
      <mesh position={[0, 0.04, 0]} receiveShadow>
        <boxGeometry args={[w, 0.08, d]} />
        <meshStandardMaterial color={area.id === 'wind-farm' ? '#1b231c' : '#1d2125'} roughness={0.95} />
      </mesh>
      <lineSegments position={[0, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <edgesGeometry args={[undefinedPlane(w, d)]} />
        <lineBasicMaterial color="#d7ff3a" transparent opacity={0.35} />
      </lineSegments>
      <Html position={[-w / 2 + 0.5, 0.1, d / 2 - 0.5]} transform rotation={[-Math.PI / 2, 0, 0]} scale={2.2} pointerEvents="none" zIndexRange={[0, 0]}>
        <div className="select-none whitespace-nowrap font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-300/60">
          Area {area.code} · {area.name}
        </div>
      </Html>
    </group>
  );
}

const planeCache = new Map<string, PlaneGeometry>();
function undefinedPlane(w: number, d: number): PlaneGeometry {
  const k = `${w}x${d}`;
  if (!planeCache.has(k)) planeCache.set(k, new PlaneGeometry(w, d));
  return planeCache.get(k)!;
}

function Road({ from, to, width = 5 }: { from: [number, number]; to: [number, number]; width?: number }) {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);
  const dashes = Math.floor(len / 4);
  return (
    <group position={[(from[0] + to[0]) / 2, 0.02, (from[1] + to[1]) / 2]} rotation={[0, angle, 0]}>
      <mesh receiveShadow>
        <boxGeometry args={[width, 0.04, len]} />
        <meshStandardMaterial color="#1e2124" roughness={1} />
      </mesh>
      {Array.from({ length: dashes }, (_, i) => (
        <mesh key={i} position={[0, 0.03, -len / 2 + 2 + i * 4]}>
          <boxGeometry args={[0.15, 0.01, 1.6]} />
          <meshStandardMaterial color="#f2f2ee" roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

/** Open-frame production hall: columns, trusses and a translucent roof so the machines stay visible. */
function ProductionHall() {
  const W = 34;
  const D = 24;
  const H = 8;
  const cols: [number, number][] = [];
  for (let x = -W / 2; x <= W / 2; x += W / 4) for (const z of [-D / 2, D / 2]) cols.push([x, z]);
  return (
    <group position={[6, 0, 6]}>
      {cols.map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, H / 2, z]} castShadow>
          <boxGeometry args={[0.4, H, 0.4]} />
          <meshStandardMaterial color="#5d646b" metalness={0.6} roughness={0.45} />
        </mesh>
      ))}
      {[-W / 2, -W / 4, 0, W / 4, W / 2].map((x) => (
        <mesh key={x} position={[x, H, 0]}>
          <boxGeometry args={[0.3, 0.5, D]} />
          <meshStandardMaterial color="#5d646b" metalness={0.6} roughness={0.45} />
        </mesh>
      ))}
      {[-D / 2, D / 2].map((z) => (
        <mesh key={z} position={[0, H, z]}>
          <boxGeometry args={[W, 0.5, 0.3]} />
          <meshStandardMaterial color="#5d646b" metalness={0.6} roughness={0.45} />
        </mesh>
      ))}
      <mesh position={[0, H + 0.4, -D / 4]} rotation={[0.08, 0, 0]}>
        <boxGeometry args={[W + 1, 0.08, D / 2 + 0.5]} />
        <meshStandardMaterial color="#8fa3b0" transparent opacity={0.18} depthWrite={false} />
      </mesh>
      <mesh position={[0, H / 2, -D / 2 - 0.05]} receiveShadow>
        <boxGeometry args={[W, H, 0.15]} />
        <meshStandardMaterial color="#8d949b" roughness={0.8} />
      </mesh>
      {/* Floor safety walkway markings */}
      {[-3.2, 3.2].map((z) => (
        <mesh key={z} position={[0, 0.1, z + 1]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[W - 2, 0.15]} />
          <meshStandardMaterial color="#ff6b1a" emissive="#ff6b1a" emissiveIntensity={0.1} />
        </mesh>
      ))}
    </group>
  );
}

function Building({ position, size, color = '#1b2738', windows = true }: { position: [number, number, number]; size: [number, number, number]; color?: string; windows?: boolean }) {
  const [w, h, d] = size;
  return (
    <group position={position}>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={size} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      {windows &&
        Array.from({ length: Math.floor(w / 2.2) }, (_, i) => (
          <mesh key={i} position={[-w / 2 + 1.4 + i * 2.2, h * 0.6, d / 2 + 0.01]}>
            <planeGeometry args={[1.2, 0.8]} />
            <meshStandardMaterial color="#2a3036" emissive="#ffe7b0" emissiveIntensity={0.25} />
          </mesh>
        ))}
      <mesh position={[0, h + 0.15, 0]}>
        <boxGeometry args={[w + 0.3, 0.3, d + 0.3]} />
        <meshStandardMaterial color="#2a2e33" />
      </mesh>
    </group>
  );
}

/** Pipe running between two ground points at a given height, on simple supports. */
function PipeRun({ from, to, y = 3, r = 0.22, color = '#2b8aa0' }: { from: [number, number]; to: [number, number]; y?: number; r?: number; color?: string }) {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dz, dx);
  const supports = Math.max(1, Math.floor(len / 6));
  return (
    <group position={[from[0], 0, from[1]]} rotation={[0, -angle, 0]}>
      <mesh position={[len / 2, y, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[r, r, len, 14]} />
        <meshStandardMaterial color={color} metalness={0.55} roughness={0.4} />
      </mesh>
      {Array.from({ length: supports + 1 }, (_, i) => (
        <mesh key={i} position={[(i * len) / supports, y / 2, 0]}>
          <boxGeometry args={[0.18, y, 0.18]} />
          <meshStandardMaterial color="#5d646b" />
        </mesh>
      ))}
    </group>
  );
}

function Tank({ position, r = 3, h = 6 }: { position: [number, number, number]; r?: number; h?: number }) {
  return (
    <group position={position}>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, h, 40]} />
        <meshStandardMaterial color="#c3c8cd" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[0, h + 0.3, 0]}>
        <coneGeometry args={[r, 0.6, 40]} />
        <meshStandardMaterial color="#a9b0b7" metalness={0.6} roughness={0.4} />
      </mesh>
      {[0.25, 0.5, 0.75].map((f) => (
        <mesh key={f} position={[0, h * f, 0]}>
          <torusGeometry args={[r + 0.02, 0.04, 6, 48]} />
          <meshStandardMaterial color="#7a8087" />
        </mesh>
      ))}
    </group>
  );
}

export function SiteEnvironment({ areas }: { areas: SiteArea[] }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color="#121517" roughness={1} />
      </mesh>
      <gridHelper args={[200, 100, '#262a2e', '#1a1d20']} position={[0, 0.005, 0]} />
      {areas.map((a) => (
        <Pad key={a.id} area={a} />
      ))}

      {/* Main roads */}
      <Road from={[-62, 24]} to={[64, 24]} width={6} />
      <Road from={[-14, 24]} to={[-14, -58]} />
      <Road from={[27, 24]} to={[27, -10]} width={4} />

      <ProductionHall />

      {/* Control building, warehouse, substation */}
      <Building position={[20, 0, 34]} size={[18, 7, 9]} color="#b9bec3" />
      <Building position={[56, 0, 30]} size={[8, 4, 6]} color="#6b7178" windows={false} />
      <SiteExtras />
      <mesh position={[-14, 3.2, 30]}>
        <boxGeometry args={[0.2, 6.4, 0.2]} />
        <meshStandardMaterial color="#5f666d" />
      </mesh>

      <Tank position={[50, 0, 14]} r={3.2} h={7} />

      {/* Pipe racks: pumping station to production hall and cooling tower */}
      <PipeRun from={[36, -4.5]} to={[24, -4.5]} y={3.2} />
      <PipeRun from={[41, 16]} to={[24, 16]} y={3.6} color="#1e6fa8" />
      <PipeRun from={[-12, 16]} to={[-29, 16]} y={3.6} color="#1e6fa8" />
      <PipeRun from={[-12, -4.5]} to={[-24, -4.5]} y={3.2} color="#8a9bb0" r={0.15} />
      <PipeRun from={[46.5, 14]} to={[44, 14]} y={1.2} color="#2b8aa0" />

      {/* Electrical connection from wind farm */}
      <PipeRun from={[-34, -42]} to={[-34, -8]} y={5} r={0.05} color="#9aa0a6" />
      <PipeRun from={[-8, -44]} to={[-8, -8]} y={5} r={0.05} color="#9aa0a6" />
    </group>
  );
}
