import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import type { Group, Object3D } from 'three';

/** Props every machine model receives. */
export interface ModelProps {
  /** Rotating-part speed as a fraction of rated speed (1 = nominal, 0 = stopped). */
  speed: number;
}

/**
 * Smoothly eases a part's angular velocity toward the target so machines spin
 * up and coast down instead of jumping, then advances the rotation.
 * `rate` is the on-screen angular velocity in rad/s at rated speed.
 */
export function useSpin(
  target: number,
  rate: number,
  axis: 'x' | 'y' | 'z' = 'z',
): React.RefObject<Group | null> {
  const ref = useRef<Group>(null);
  const v = useRef(target);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.1);
    v.current += (target - v.current) * Math.min(1, d * 1.2);
    if (Math.abs(v.current) < 0.001) v.current = 0;
    if (ref.current) ref.current.rotation[axis] += v.current * rate * d;
  });
  return ref;
}

/** Eased running factor for non-rotational animations (e.g. conveyor products). */
export function useEased(target: number): React.RefObject<number> {
  const v = useRef(target);
  useFrame((_, dt) => {
    v.current += (target - v.current) * Math.min(1, Math.min(dt, 0.1) * 1.2);
  });
  return v;
}

export const C = {
  steel: '#8b9bb0',
  steelDark: '#4b5869',
  frame: '#2b3646',
  base: '#1f2937',
  motor: '#35618a',
  pump: '#1d7a8c',
  pumpDark: '#155e6b',
  white: '#d7dee7',
  yellow: '#e0a526',
  safety: '#f59e0b',
  copper: '#b87333',
  glass: '#7dd3fc',
};

/** Bare or machined metal: reflective, picks up the scene's environment light. */
export function Metal({ color = C.steel, rough = 0.38, metal = 0.85 }: { color?: string; rough?: number; metal?: number }) {
  return <meshStandardMaterial color={color} roughness={rough} metalness={metal} envMapIntensity={1.1} />;
}

/** Industrial enamel: a coloured base with a thin glossy clear coat, like painted steel. */
export function Paint({ color, rough = 0.5 }: { color: string; rough?: number }) {
  return <meshPhysicalMaterial color={color} roughness={rough} metalness={0.35} clearcoat={0.45} clearcoatRoughness={0.35} envMapIntensity={0.9} />;
}

/** Rubber, plastic, cast iron: dull and dark. */
export function Matte({ color = '#1c1f22', rough = 0.85 }: { color?: string; rough?: number }) {
  return <meshStandardMaterial color={color} roughness={rough} metalness={0.1} />;
}

/** Horizontal cylinder lying along the X axis. */
export function HCyl({
  r,
  len,
  children,
  position,
  seg = 24,
}: {
  r: number;
  len: number;
  children: ReactNode;
  position?: [number, number, number];
  seg?: number;
}) {
  return (
    <mesh position={position} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, len, seg]} />
      {children}
    </mesh>
  );
}

/** A box with shadows on. */
export function Box({
  size,
  position,
  rotation,
  children,
}: {
  size: [number, number, number];
  position?: [number, number, number];
  rotation?: [number, number, number];
  children: ReactNode;
}) {
  // Real parts have softened edges; very thin plates stay sharp.
  const r = Math.min(0.05, Math.min(...size) * 0.22);
  if (r < 0.012) {
    return (
      <mesh position={position} rotation={rotation} castShadow receiveShadow>
        <boxGeometry args={size} />
        {children}
      </mesh>
    );
  }
  return (
    <RoundedBox args={size} radius={r} smoothness={2} position={position} rotation={rotation} castShadow receiveShadow>
      {children}
    </RoundedBox>
  );
}

/** Skid / base plate under a machine. */
export function Skid({ w, d, h = 0.18 }: { w: number; d: number; h?: number }) {
  const bx = w / 2 - 0.12;
  const bz = d / 2 - 0.1;
  return (
    <group>
      <Box size={[w, h, d]} position={[0, h / 2, 0]}>
        <Paint color="#2a3038" rough={0.7} />
      </Box>
      {/* Grout pad under the skid */}
      <Box size={[w + 0.16, 0.04, d + 0.16]} position={[0, 0.02, 0]}>
        <Matte color="#4a4f55" rough={0.95} />
      </Box>
      {[[-bx, -bz], [bx, -bz], [-bx, bz], [bx, bz], [0, -bz], [0, bz]].map(([x, z], i) => (
        <Bolt key={i} position={[x, h + 0.02, z]} />
      ))}
    </group>
  );
}

/** Hex bolt head, upright. */
export function Bolt({ position, r = 0.035 }: { position: [number, number, number]; r?: number }) {
  return (
    <mesh position={position} castShadow>
      <cylinderGeometry args={[r, r, r * 0.9, 6]} />
      <Metal color="#b9c0c7" rough={0.3} />
    </mesh>
  );
}

/** Pipe flange facing along X, with a bolt circle. */
export function Flange({ r, position, color = C.steelDark, bolts = 8 }: { r: number; position: [number, number, number]; color?: string; bolts?: number }) {
  return (
    <group position={position}>
      <HCyl r={r} len={0.06}>
        <Metal color={color} rough={0.45} />
      </HCyl>
      {Array.from({ length: bolts }, (_, i) => {
        const a = (i / bolts) * Math.PI * 2;
        return (
          <mesh key={i} position={[0.04, Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[r * 0.08, r * 0.08, 0.05, 6]} />
            <Metal color="#c8ced4" rough={0.3} />
          </mesh>
        );
      })}
    </group>
  );
}

/** Brushed nameplate on a +Z face. */
export function Nameplate({ position, w = 0.3, h = 0.16 }: { position: [number, number, number]; w?: number; h?: number }) {
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={[w, h, 0.012]} />
        <Metal color="#cfd5db" rough={0.25} metal={0.95} />
      </mesh>
      {[0.3, 0, -0.3].map((f) => (
        <mesh key={f} position={[-w * 0.05, h * f, 0.007]}>
          <boxGeometry args={[w * 0.7, h * 0.08, 0.002]} />
          <meshStandardMaterial color="#3a3f45" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

/** Lifting eye on top of a casing. */
export function LiftingEye({ position, r = 0.07 }: { position: [number, number, number]; r?: number }) {
  return (
    <mesh position={position} castShadow>
      <torusGeometry args={[r, r * 0.28, 8, 20]} />
      <Metal color="#9aa1a8" rough={0.4} />
    </mesh>
  );
}

/** Flexible cable conduit drawn along a list of points. */
export function Conduit({ points, r = 0.035, color = '#1c1f22' }: { points: Array<[number, number, number]>; r?: number; color?: string }) {
  return (
    <group>
      {points.slice(1).map((b, i) => {
        const a = points[i];
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        const len = Math.hypot(dx, dy, dz);
        const mid: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        // Orient a Y-axis cylinder from a to b.
        const yaw = Math.atan2(dx, dz);
        const pitch = Math.acos(dy / len);
        return (
          <group key={i} position={mid} rotation={[0, yaw, 0]}>
            <mesh rotation={[pitch, 0, 0]} castShadow>
              <cylinderGeometry args={[r, r, len, 10]} />
              <Matte color={color} rough={0.7} />
            </mesh>
          </group>
        );
      })}
      {points.slice(1, -1).map((p, i) => (
        <mesh key={`j${i}`} position={p}>
          <sphereGeometry args={[r, 10, 8]} />
          <Matte color={color} rough={0.7} />
        </mesh>
      ))}
    </group>
  );
}

/** Rotating coupling with visible bolts so its motion reads clearly. */
export function Coupling({ r = 0.2, speed, rate = 14, position }: { r?: number; speed: number; rate?: number; position: [number, number, number] }) {
  const spin = useSpin(speed, rate, 'x');
  return (
    <group position={position}>
      <group ref={spin}>
        <HCyl r={r} len={0.16}>
          <Metal color={C.steelDark} />
        </HCyl>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} position={[0, Math.cos((i * Math.PI) / 2) * r * 0.7, Math.sin((i * Math.PI) / 2) * r * 0.7]}>
            <boxGeometry args={[0.2, 0.05, 0.05]} />
            <meshStandardMaterial color={C.safety} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Small TEFC motor along +X (shaft end at +X), used on pumps and drives. */
export function SmallMotor({ r = 0.32, len = 0.9, position, color = C.motor }: { r?: number; len?: number; position: [number, number, number]; color?: string }) {
  return (
    <group position={position}>
      <MotorBody r={r} len={len} color={color} />
    </group>
  );
}

/**
 * Totally-enclosed fan-cooled motor body centred on the origin, shaft towards +X:
 * finned frame, end shields, perforated fan cowl at -X, feet, terminal box, nameplate and conduit.
 */
export function MotorBody({ r, len, color = C.motor }: { r: number; len: number; color?: string }) {
  const fins = Math.max(8, Math.round(len * 14));
  const finColor = shade(color, -0.12);
  return (
    <group>
      <HCyl r={r} len={len} seg={40}>
        <Paint color={color} />
      </HCyl>
      {/* Axial cooling fins around the frame */}
      {Array.from({ length: fins }, (_, i) => {
        const a = (i / fins) * Math.PI * 2;
        if (Math.sin(a) < -0.55) return null; // none under the feet
        return (
          <mesh key={i} position={[0, Math.sin(a) * (r + 0.035), Math.cos(a) * (r + 0.035)]} rotation={[a, 0, 0]} castShadow>
            <boxGeometry args={[len * 0.92, 0.07, 0.022]} />
            <Paint color={finColor} />
          </mesh>
        );
      })}
      {/* End shields */}
      {[-1, 1].map((s) => (
        <HCyl key={s} r={r * 1.02} len={0.07} position={[(s * len) / 2, 0, 0]} seg={40}>
          <Paint color={shade(color, -0.06)} />
        </HCyl>
      ))}
      {/* Fan cowl with perforated end */}
      <HCyl r={r * 1.05} len={r * 0.6} position={[-len / 2 - r * 0.33, 0, 0]} seg={40}>
        <Paint color={shade(color, -0.04)} />
      </HCyl>
      <mesh position={[-len / 2 - r * 0.64, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[r * 0.9, r * 0.9, 0.01, 40]} />
        <meshStandardMaterial color="#14171a" roughness={0.9} />
      </mesh>
      {[0.25, 0.5, 0.75].map((f) => (
        <mesh key={f} position={[-len / 2 - r * 0.645, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[r * 0.9 * f, 0.008, 6, 32]} />
          <Metal color="#6b7178" />
        </mesh>
      ))}
      {/* Bearing cap and shaft stub */}
      <HCyl r={r * 0.32} len={0.06} position={[len / 2 + 0.06, 0, 0]}>
        <Metal color="#5d646b" rough={0.5} />
      </HCyl>
      {/* Feet */}
      {[-len * 0.3, len * 0.3].map((x) =>
        [-1, 1].map((s) => (
          <group key={`${x}${s}`}>
            <Box size={[r * 0.55, r * 0.9, r * 0.25]} position={[x, -r * 0.65, s * r * 0.72]}>
              <Paint color={color} />
            </Box>
            <Box size={[r * 0.7, r * 0.12, r * 0.45]} position={[x, -r * 1.05, s * r * 0.8]}>
              <Paint color={shade(color, -0.1)} />
            </Box>
            <Bolt position={[x, -r * 0.98, s * r * 0.9]} r={r * 0.06} />
          </group>
        )),
      )}
      {/* Terminal box with cable gland */}
      <Box size={[r * 0.95, r * 0.55, r * 0.95]} position={[len * 0.08, r + r * 0.28, 0]}>
        <Paint color={color} />
      </Box>
      <Box size={[r * 1.0, r * 0.08, r * 1.0]} position={[len * 0.08, r + r * 0.58, 0]}>
        <Paint color={shade(color, -0.08)} />
      </Box>
      <mesh position={[len * 0.08, r + r * 0.25, r * 0.56]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[r * 0.1, r * 0.12, r * 0.18, 12]} />
        <Metal color="#8a9097" rough={0.4} />
      </mesh>
      <Nameplate position={[-len * 0.12, r * 0.15, r + 0.075]} w={r * 0.7} h={r * 0.36} />
      <LiftingEye position={[-len * 0.25, r + r * 0.12, 0]} r={r * 0.14} />
    </group>
  );
}

/** Lighten (amount > 0) or darken (< 0) a hex colour. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

export type AnyObject = Object3D;
