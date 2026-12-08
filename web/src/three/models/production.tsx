import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group, Mesh, MeshStandardMaterial } from 'three';
import { C, Bolt, Box, Conduit, HCyl, Metal, Nameplate, Paint, SmallMotor, useEased, useSpin, type ModelProps } from './common';

const BELT_LEN = 9;
const PRODUCTS = 6;

/** Belt conveyor along +X: rollers turn and products travel with the belt. */
export function Conveyor({ speed }: ModelProps) {
  const run = useEased(speed);
  const products = useRef<Group>(null);
  const offset = useRef(0);
  const rollerRefs = [useSpin(speed, 6, 'z'), useSpin(speed, 6, 'z')];
  const idlers = Array.from({ length: 9 }, (_, i) => -BELT_LEN / 2 + 0.9 + i * ((BELT_LEN - 1.8) / 8));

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
      {/* Legs with feet and cross-bracing */}
      {[-BELT_LEN / 2 + 0.4, -1.5, 1.5, BELT_LEN / 2 - 0.4].map((x) => (
        <group key={x}>
          {[-0.45, 0.45].map((z) => (
            <group key={z}>
              <Box size={[0.09, 0.82, 0.09]} position={[x, 0.44, z]}>
                <Metal color="#6b737b" rough={0.45} />
              </Box>
              <Box size={[0.2, 0.03, 0.2]} position={[x, 0.015, z]}>
                <Metal color="#4a5056" />
              </Box>
            </group>
          ))}
          <Box size={[0.05, 0.05, 0.9]} position={[x, 0.3, 0]}>
            <Metal color="#6b737b" />
          </Box>
        </group>
      ))}
      {/* Side frames (safety yellow) and belt */}
      {[-0.5, 0.5].map((z) => (
        <Box key={z} size={[BELT_LEN + 0.4, 0.2, 0.07]} position={[0, 0.9, z]}>
          <Paint color={C.yellow} />
        </Box>
      ))}
      <Box size={[BELT_LEN, 0.05, 0.88]} position={[0, 0.975, 0]}>
        <meshStandardMaterial color="#17191b" roughness={0.95} />
      </Box>
      {/* Return idlers under the belt */}
      {idlers.map((x) => (
        <mesh key={x} position={[x, 0.82, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 0.9, 14]} />
          <Metal color="#8d949b" />
        </mesh>
      ))}
      {/* Head and tail pulleys */}
      {[-BELT_LEN / 2, BELT_LEN / 2].map((x, i) => (
        <group key={x} ref={rollerRefs[i]} position={[x, 0.9, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.12, 0.92, 20]} />
            <Metal color="#9aa0a6" />
          </mesh>
          <Box size={[0.26, 0.03, 0.94]}>
            <meshStandardMaterial color={C.safety} />
          </Box>
        </group>
      ))}
      {/* Emergency pull-cord along the side */}
      <mesh position={[0, 1.2, 0.62]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.012, 0.012, BELT_LEN, 6]} />
        <meshStandardMaterial color="#e01e1e" />
      </mesh>
      {[-BELT_LEN / 2 + 0.4, 0, BELT_LEN / 2 - 0.4].map((x) => (
        <Box key={x} size={[0.04, 0.3, 0.04]} position={[x, 1.05, 0.56]}>
          <Metal color="#5d646b" />
        </Box>
      ))}
      {/* Drive: motor on a bracket with a gear reducer */}
      <Box size={[0.9, 0.06, 0.5]} position={[BELT_LEN / 2 + 0.1, 0.24, 0.85]}>
        <Metal color="#5d646b" />
      </Box>
      <Box size={[0.08, 0.5, 0.08]} position={[BELT_LEN / 2 + 0.1, 0.0 + 0.25, 1.05]}>
        <Metal color="#5d646b" />
      </Box>
      <SmallMotor r={0.2} len={0.55} position={[BELT_LEN / 2 - 0.05, 0.5, 0.85]} />
      <Box size={[0.3, 0.42, 0.34]} position={[BELT_LEN / 2 + 0.36, 0.65, 0.85]}>
        <Paint color="#3f6b8c" />
      </Box>
      <group ref={products} position={[0, 1.22, 0]}>
        {Array.from({ length: PRODUCTS }, (_, i) => (
          <group key={i}>
            <Box size={[0.55, 0.42, 0.55]}>
              <meshStandardMaterial color={i % 2 ? '#a8794a' : '#bf9160'} roughness={0.9} />
            </Box>
            <mesh position={[0, 0.212, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.1, 0.56]} />
              <meshStandardMaterial color="#d9c9a8" roughness={0.6} />
            </mesh>
          </group>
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
        <Paint color="#3a4048" />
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
      {/* Sliding door: frame, window and handle */}
      <Box size={[2.7, 0.14, 0.08]} position={[0, 2.38, 1.1]}>
        <Paint color="#3a4048" />
      </Box>
      <Box size={[2.7, 0.3, 0.08]} position={[0, 0.66, 1.1]}>
        <Paint color="#3a4048" />
      </Box>
      {[-1.33, 0, 1.33].map((x) => (
        <Box key={x} size={[0.08, 1.8, 0.08]} position={[x, 1.5, 1.1]}>
          <Paint color="#3a4048" />
        </Box>
      ))}
      <mesh position={[0, 1.52, 1.1]}>
        <boxGeometry args={[2.6, 1.6, 0.02]} />
        <meshPhysicalMaterial color="#b9d7e6" transparent opacity={0.2} roughness={0.05} metalness={0.1} />
      </mesh>
      <Box size={[0.05, 0.5, 0.06]} position={[0.12, 1.5, 1.18]}>
        <Metal color="#c5ccd2" rough={0.25} />
      </Box>
      {/* Chip conveyor and coolant tank at the side */}
      <Box size={[0.5, 0.35, 2.0]} position={[-1.8, 0.35, 0]} rotation={[0.18, 0, 0]}>
        <Paint color="#5d6670" />
      </Box>
      <Box size={[0.6, 0.6, 0.6]} position={[-1.85, 0.3, -1.3]}>
        <Paint color="#5d6670" />
      </Box>
      <Box size={[0.7, 0.45, 0.5]} position={[-1.85, 0.3, 1.45]}>
        <Paint color="#3a4048" />
      </Box>
      <Nameplate position={[1.0, 0.3, 1.105]} w={0.36} h={0.16} />
      <Box size={[1.8, 0.12, 1.2]} position={[0, 0.85, 0]}>
        <Metal color="#8a9097" rough={0.3} />
      </Box>
      <Box size={[0.8, 0.3, 0.6]} position={[0, 1.06, 0]}>
        <Metal color="#b7bdc3" rough={0.45} metal={0.9} />
      </Box>
      <group ref={head} position={[0, 0, 0]}>
        <Box size={[0.55, 0.7, 0.55]} position={[0, 2.05, -0.2]}>
          <Paint color="#e9eaeb" />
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
          <meshStandardMaterial color="#020617" emissive="#d7ff3a" emissiveIntensity={0.55} />
        </Box>
      </group>
      <Box size={[0.08, 0.6, 0.08]} position={[-1.35, 2.92, -0.9]}>
        <Metal color="#9aa0a6" />
      </Box>
      {['#22c55e', '#ff6b1a', '#ff2e63'].map((c, i) => (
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

/**
 * Bearing test rig modelled on the PRONOSTIA platform: drive motor, shaft on two
 * support bearings, the test bearing in its housing, a pneumatic jack applying the
 * radial load, and horizontal / vertical accelerometers on the housing.
 */
export function BearingRig({ speed }: ModelProps) {
  const shaft = useSpin(speed, 16, 'x');
  return (
    <group>
      <Box size={[3.6, 0.5, 1.3]} position={[0, 0.25, 0]}>
        <Paint color="#2f353c" rough={0.6} />
      </Box>
      <Box size={[3.4, 0.08, 1.1]} position={[0, 0.54, 0]}>
        <Metal color="#64748b" />
      </Box>
      <SmallMotor r={0.3} len={0.8} position={[-1.25, 0.95, 0]} />
      <group ref={shaft} position={[0.35, 0.95, 0]}>
        <HCyl r={0.06} len={2.2}>
          <Metal color="#e2e8f0" rough={0.2} metal={0.9} />
        </HCyl>
        <Box size={[0.9, 0.03, 0.03]} position={[-0.3, 0.07, 0]}>
          <meshStandardMaterial color={C.safety} />
        </Box>
      </group>
      {[-0.45, 0.45].map((x) => (
        <group key={x} position={[x, 0.75, 0]}>
          <Box size={[0.28, 0.42, 0.5]}>
            <Paint color="#1e3a5f" />
          </Box>
        </group>
      ))}
      {/* Test bearing housing with a highlighted bearing ring */}
      <group position={[1.15, 0.95, 0]}>
        <Box size={[0.42, 0.62, 0.62]}>
          <Metal color="#9aa0a6" />
        </Box>
        <mesh rotation={[0, 0, Math.PI / 2]} position={[0.22, 0, 0]}>
          <torusGeometry args={[0.16, 0.045, 12, 32]} />
          <meshStandardMaterial color="#d7ff3a" emissive="#8fae16" emissiveIntensity={0.8} />
        </mesh>
        {/* Accelerometers: horizontal (side) and vertical (top) */}
        <Box size={[0.1, 0.1, 0.12]} position={[0, 0, 0.37]}>
          <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.3} />
        </Box>
        <Box size={[0.1, 0.12, 0.1]} position={[0, 0.37, 0.12]}>
          <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.3} />
        </Box>
      </group>
      {/* Pneumatic jack applying radial load from above */}
      <group position={[1.15, 0, -0.05]}>
        <mesh position={[0, 1.75, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.16, 0.8, 20]} />
          <Paint color="#b91c1c" />
        </mesh>
        <mesh position={[0, 1.3, 0]}>
          <cylinderGeometry args={[0.05, 0.05, 0.3, 12]} />
          <Metal color="#e2e8f0" />
        </mesh>
        {[-0.35, 0.35].map((x) => (
          <Box key={x} size={[0.08, 1.7, 0.08]} position={[x, 1.4, 0]}>
            <Metal color={C.frame} />
          </Box>
        ))}
        <Box size={[0.8, 0.1, 0.2]} position={[0, 2.2, 0]}>
          <Metal color={C.frame} />
        </Box>
      </group>
      {[-1.6, -0.8, 0, 0.8, 1.6].map((x) =>
        [-0.5, 0.5].map((z) => <Bolt key={`${x}${z}`} position={[x, 0.6, z]} r={0.03} />),
      )}
      <Conduit points={[[1.15, 0.95, 0.43], [1.15, 0.62, 0.6], [-0.2, 0.62, 0.72], [-1.25, 0.85, 0.75]]} r={0.018} color="#2b6fd6" />
      <Conduit points={[[1.15, 1.32, 0.2], [1.3, 1.25, 0.5], [1.2, 0.62, 0.66]]} r={0.018} color="#2b6fd6" />
      <Nameplate position={[0.2, 0.3, 0.655]} w={0.4} h={0.15} />
      {/* Data acquisition box */}
      <Box size={[0.5, 0.6, 0.3]} position={[-1.4, 0.85, 0.75]}>
        <meshStandardMaterial color="#0f172a" />
      </Box>
      <Box size={[0.36, 0.2, 0.02]} position={[-1.4, 0.95, 0.91]}>
        <meshStandardMaterial color="#020617" emissive="#d7ff3a" emissiveIntensity={0.6} />
      </Box>
    </group>
  );
}
