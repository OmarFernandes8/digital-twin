import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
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

/** Standard metal material shorthand. */
export function Metal({ color = C.steel, rough = 0.45, metal = 0.6 }: { color?: string; rough?: number; metal?: number }) {
  return <meshStandardMaterial color={color} roughness={rough} metalness={metal} />;
}

export function Paint({ color, rough = 0.55 }: { color: string; rough?: number }) {
  return <meshStandardMaterial color={color} roughness={rough} metalness={0.25} />;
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
  return (
    <mesh position={position} rotation={rotation} castShadow receiveShadow>
      <boxGeometry args={size} />
      {children}
    </mesh>
  );
}

/** Skid / base plate under a machine. */
export function Skid({ w, d, h = 0.18 }: { w: number; d: number; h?: number }) {
  return (
    <Box size={[w, h, d]} position={[0, h / 2, 0]}>
      <Metal color={C.base} rough={0.8} metal={0.3} />
    </Box>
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

/** Small finned motor along +X, used on pumps and drives. */
export function SmallMotor({ r = 0.32, len = 0.9, position }: { r?: number; len?: number; position: [number, number, number] }) {
  return (
    <group position={position}>
      <HCyl r={r} len={len}>
        <Paint color={C.motor} />
      </HCyl>
      {Array.from({ length: 5 }, (_, i) => (
        <HCyl key={i} r={r + 0.03} len={0.04} position={[-len / 2 + 0.15 + i * ((len - 0.3) / 4), 0, 0]}>
          <Paint color="#2b5175" />
        </HCyl>
      ))}
      <HCyl r={r * 0.92} len={0.18} position={[-len / 2 - 0.08, 0, 0]}>
        <Metal color={C.steelDark} />
      </HCyl>
      <Box size={[0.28, 0.18, 0.28]} position={[0, r + 0.08, 0]}>
        <Paint color="#2b5175" />
      </Box>
    </group>
  );
}

export type AnyObject = Object3D;
