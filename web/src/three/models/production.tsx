import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group, Mesh, MeshStandardMaterial } from 'three';
import { C, Box, HCyl, Metal, Paint, SmallMotor, useEased, useSpin, type ModelProps } from './common';

const BELT_LEN = 9;
const PRODUCTS = 6;

/** Belt conveyor along +X: rollers turn and products travel with the belt. */
export function Conveyor({ speed }: ModelProps) {
  const run = useEased(speed);
  const products = useRef<Group>(null);
  const offset = useRef(0);
  const rollerRefs = [useSpin(speed, 6, 'z'), useSpin(speed, 6, 'z')];

  useFrame((_, dt) => {
    offset.current = (offset.current + run.current * 1.5 * Math.min(dt, 0.1)) % BELT_LEN;
    const g = products.current;
    if (!g) return;
    g.children.forEach((child, i) => {
      const x = ((i * BELT_LEN) / PRODUCTS + offset.current) % BELT_LEN;
      child.position.x = x - BELT_LEN / 2;
    });
  });

  return (
    <group>
      {[-BELT_LEN / 2 + 0.4, 0, BELT_LEN / 2 - 0.4].map((x) =>
        [-0.45, 0.45].map((z) => (
          <Box key={`${x}${z}`} size={[0.1, 0.85, 0.1]} position={[x, 0.42, z]}>
            <Metal color={C.frame} />
          </Box>
        )),
      )}
      {[-0.5, 0.5].map((z) => (
        <Box key={z} size={[BELT_LEN + 0.4, 0.18, 0.08]} position={[0, 0.92, z]}>
          <Paint color={C.safety} />
        </Box>
      ))}
      <Box size={[BELT_LEN, 0.06, 0.9]} position={[0, 0.96, 0]}>
        <meshStandardMaterial color="#111827" roughness={0.9} />
      </Box>
      {[-BELT_LEN / 2, BELT_LEN / 2].map((x, i) => (
        <group key={x} ref={rollerRefs[i]} position={[x, 0.9, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.12, 0.92, 16]} />
            <Metal color="#94a3b8" />
          </mesh>
          <Box size={[0.26, 0.03, 0.94]}>
            <meshStandardMaterial color={C.safety} />
          </Box>
        </group>
      ))}
      <SmallMotor r={0.22} len={0.6} position={[BELT_LEN / 2 + 0.2, 0.5, 0.85]} />
      <group ref={products} position={[0, 1.2, 0]}>
        {Array.from({ length: PRODUCTS }, (_, i) => (
          <Box key={i} size={[0.55, 0.42, 0.55]}>
            <meshStandardMaterial color={i % 2 ? '#b08350' : '#c49a63'} roughness={0.85} />
          </Box>
        ))}
      </group>
    </group>
  );
}

/** Vertical machining centre with a glazed enclosure, moving spindle head and control panel. */
export function CncMachine({ speed }: ModelProps) {
  const run = useEased(speed);
  const head = useRef<Group>(null);
  const spindle = useSpin(speed, 40, 'y');
  const tip = useRef<Mesh>(null);
  const t = useRef(0);

  useFrame((_, dt) => {
    t.current += run.current * Math.min(dt, 0.1);
    if (head.current) {
      head.current.position.x = Math.sin(t.current * 0.9) * 0.55;
      head.current.position.z = Math.cos(t.current * 0.6) * 0.3;
    }
    if (tip.current) {
      const m = tip.current.material as MeshStandardMaterial;
      m.emissiveIntensity = run.current > 0.2 ? 1.5 + Math.random() * 2.5 : 0;
    }
  });

  return (
    <group>
      <Box size={[3.0, 0.5, 2.2]} position={[0, 0.25, 0]}>
        <Paint color="#cfd6de" />
      </Box>
      <Box size={[3.0, 2.0, 0.1]} position={[0, 1.5, -1.05]}>
        <Paint color="#cfd6de" />
      </Box>
      {[-1.45, 1.45].map((x) => (
        <Box key={x} size={[0.1, 2.0, 2.2]} position={[x, 1.5, 0]}>
          <Paint color="#cfd6de" />
        </Box>
      ))}
      <Box size={[3.0, 0.15, 2.2]} position={[0, 2.55, 0]}>
        <Paint color="#b8c1cc" />
      </Box>
      <mesh position={[0, 1.5, 1.08]}>
        <boxGeometry args={[2.6, 1.8, 0.04]} />
        <meshPhysicalMaterial color={C.glass} transparent opacity={0.18} roughness={0.05} />
      </mesh>
      <Box size={[1.8, 0.12, 1.2]} position={[0, 0.85, 0]}>
        <Metal color="#64748b" />
      </Box>
      <Box size={[0.8, 0.3, 0.6]} position={[0, 1.06, 0]}>
        <Metal color="#cbd5e1" rough={0.3} metal={0.8} />
      </Box>
      <group ref={head} position={[0, 0, 0]}>
        <Box size={[0.55, 0.7, 0.55]} position={[0, 2.05, -0.2]}>
          <Paint color="#334155" />
        </Box>
        <group ref={spindle} position={[0, 1.55, -0.2]}>
          <mesh>
            <cylinderGeometry args={[0.1, 0.1, 0.35, 16]} />
            <Metal color="#e2e8f0" rough={0.2} metal={0.9} />
          </mesh>
          <Box size={[0.03, 0.3, 0.22]}>
            <meshStandardMaterial color={C.safety} />
          </Box>
        </group>
        <mesh ref={tip} position={[0, 1.28, -0.2]}>
          <sphereGeometry args={[0.05, 10, 10]} />
          <meshStandardMaterial color="#fde68a" emissive="#f59e0b" emissiveIntensity={0} />
        </mesh>
      </group>
      <group position={[1.75, 0, 0.6]}>
        <Box size={[0.4, 1.6, 0.4]} position={[0, 0.8, 0]}>
          <Paint color="#334155" />
        </Box>
        <Box size={[0.6, 0.45, 0.06]} position={[0, 1.5, 0.22]} rotation={[-0.2, 0, 0]}>
          <meshStandardMaterial color="#020617" emissive="#22d3ee" emissiveIntensity={0.55} />
        </Box>
      </group>
      <Box size={[0.08, 0.6, 0.08]} position={[-1.35, 2.92, -0.9]}>
        <Metal color="#94a3b8" />
      </Box>
      {['#22c55e', '#facc15', '#ef4444'].map((c, i) => (
        <mesh key={c} position={[-1.35, 3.3 + i * 0.12, -0.9]}>
          <cylinderGeometry args={[0.07, 0.07, 0.11, 12]} />
          <meshStandardMaterial color={c} emissive={c} emissiveIntensity={i === 0 && speed > 0 ? 1.2 : 0.05} />
        </mesh>
      ))}
    </group>
  );
}

/** Thin wrapper kept so the registry can refer to every model the same way. */
export function HCylPipe({ len, position }: { len: number; position: [number, number, number] }) {
  return (
    <HCyl r={0.12} len={len} position={position}>
      <Metal />
    </HCyl>
  );
}
