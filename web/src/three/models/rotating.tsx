import { useMemo } from 'react';
import { BoxGeometry, CylinderGeometry } from 'three';
import {
  C, Bolt, Box, Conduit, Coupling, Flange, HCyl, LiftingEye, Matte, Metal, MotorBody, Nameplate, Paint, Skid, SmallMotor, shade, useSpin,
  type ModelProps,
} from './common';

/** A wind-turbine blade: tapered from root to tip, thin, slightly twisted. Root at y = 0. */
function useBladeGeometry(length: number) {
  return useMemo(() => {
    const g = new BoxGeometry(1, length, 1, 1, 16, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / length + 0.5; // 0 at root, 1 at tip
      const chord = t < 0.12 ? 0.45 + t * 3.2 : 0.83 * (1 - 0.72 * (t - 0.12) / 0.88);
      const thick = 0.16 * (1 - 0.8 * t) + 0.025;
      const twist = 0.35 * (1 - t);
      const x = pos.getX(i) * chord;
      const z = pos.getZ(i) * thick + (pos.getX(i) > 0 ? -0.02 : 0.02) * (1 - t);
      pos.setXYZ(i, x * Math.cos(twist) - z * Math.sin(twist), pos.getY(i) + length / 2, x * Math.sin(twist) + z * Math.cos(twist));
    }
    g.computeVertexNormals();
    return g;
  }, [length]);
}

/** A tapered tubular steel tower made of a few cans with visible flange rings. */
function useTowerGeometry() {
  return useMemo(() => new CylinderGeometry(0.42, 0.98, 22, 40, 1), []);
}

/** Horizontal-axis wind turbine. Rotor faces +Z. */
export function WindTurbine({ speed }: ModelProps) {
  const rotor = useSpin(speed, 1.6, 'z');
  const blade = useBladeGeometry(9.8);
  const tower = useTowerGeometry();
  return (
    <group>
      {/* Foundation and tower */}
      <mesh position={[0, 0.35, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.3, 2.5, 0.7, 40]} />
        <Matte color="#6b6f73" rough={0.95} />
      </mesh>
      <mesh position={[0, 11.7, 0]} geometry={tower} castShadow receiveShadow>
        <meshPhysicalMaterial color="#e9edf0" roughness={0.42} metalness={0.15} clearcoat={0.5} clearcoatRoughness={0.3} />
      </mesh>
      {[4.5, 9.5, 15].map((y) => (
        <mesh key={y} position={[0, y + 0.7, 0]}>
          <cylinderGeometry args={[0.98 - (y / 22) * 0.56 + 0.025, 0.98 - (y / 22) * 0.56 + 0.025, 0.06, 40]} />
          <meshStandardMaterial color="#d3d8dc" roughness={0.5} metalness={0.3} />
        </mesh>
      ))}
      {/* Access door and steps */}
      <Box size={[0.75, 1.5, 0.12]} position={[0, 1.6, 0.93]} rotation={[0.04, 0, 0]}>
        <Paint color="#c9cfd4" />
      </Box>
      <Box size={[1.1, 0.12, 0.8]} position={[0, 0.76, 1.35]}>
        <Metal color="#8f969c" rough={0.6} />
      </Box>
      {/* Pad-mounted transformer */}
      <group position={[2.9, 0, 1.6]}>
        <Box size={[1.3, 1.2, 1.0]} position={[0, 0.6, 0]}>
          <Paint color="#5f7a62" />
        </Box>
        <Box size={[0.9, 0.04, 0.04]} position={[0, 0.9, 0.52]}>
          <meshStandardMaterial color="#ffc400" />
        </Box>
      </group>
      {/* Nacelle */}
      <group position={[0, 23.15, 0]}>
        <Box size={[1.7, 1.6, 4.4]} position={[0, 0.05, -0.75]}>
          <meshPhysicalMaterial color="#eef1f4" roughness={0.38} metalness={0.15} clearcoat={0.6} clearcoatRoughness={0.25} />
        </Box>
        {/* Yaw bearing */}
        <mesh position={[0, -0.82, -0.2]}>
          <cylinderGeometry args={[0.6, 0.6, 0.2, 32]} />
          <Metal color="#7d848b" />
        </mesh>
        {/* Cooler on the roof, rear */}
        {Array.from({ length: 7 }, (_, i) => (
          <Box key={i} size={[1.2, 0.4, 0.04]} position={[0, 1.05, -2.3 + i * 0.12]}>
            <Metal color="#a7aeb5" rough={0.5} />
          </Box>
        ))}
        {/* Met mast with anemometer and aviation light */}
        <mesh position={[0, 1.4, -2.7]}>
          <cylinderGeometry args={[0.03, 0.03, 1.1, 8]} />
          <Metal color="#9aa1a8" />
        </mesh>
        <mesh position={[0, 1.98, -2.7]}>
          <sphereGeometry args={[0.08, 12, 8]} />
          <meshStandardMaterial color="#ff2e2e" emissive="#ff2e2e" emissiveIntensity={1.2} />
        </mesh>
        <Box size={[1.72, 0.14, 4.42]} position={[0, -0.55, -0.75]}>
          <meshStandardMaterial color="#d7ff3a" emissive="#5a6b10" emissiveIntensity={0.5} />
        </Box>
        {/* Rotor: spinner and three blades */}
        <group ref={rotor} position={[0, 0, 1.75]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.35]} castShadow>
            <sphereGeometry args={[0.85, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshPhysicalMaterial color="#f4f6f8" roughness={0.3} clearcoat={0.7} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.05]}>
            <cylinderGeometry args={[0.85, 0.8, 0.8, 32]} />
            <meshPhysicalMaterial color="#f4f6f8" roughness={0.3} clearcoat={0.7} />
          </mesh>
          {[0, 1, 2].map((i) => (
            <group key={i} rotation={[0, 0, (i * 2 * Math.PI) / 3]}>
              <mesh geometry={blade} position={[0, 0.6, 0]} castShadow>
                <meshPhysicalMaterial color="#f4f6f8" roughness={0.35} clearcoat={0.6} clearcoatRoughness={0.2} />
              </mesh>
              <mesh position={[0, 0.75, 0]}>
                <cylinderGeometry args={[0.24, 0.26, 0.35, 20]} />
                <Metal color="#b7bec4" />
              </mesh>
              <Box size={[0.32, 0.9, 0.07]} position={[0, 9.7, 0]}>
                <meshStandardMaterial color="#e8333a" roughness={0.5} />
              </Box>
            </group>
          ))}
        </group>
      </group>
    </group>
  );
}

/** TEFC induction motor with fins, terminal box and a keyed output shaft along +X. */
export function ElectricMotor({ speed }: ModelProps) {
  const shaft = useSpin(speed, 14, 'x');
  return (
    <group>
      <Skid w={2.8} d={1.4} />
      {/* Fabricated base frame */}
      {[-0.45, 0.45].map((z) => (
        <Box key={z} size={[2.3, 0.2, 0.16]} position={[0, 0.28, z]}>
          <Paint color="#3a4048" />
        </Box>
      ))}
      <group position={[0, 1.08, 0]}>
        <MotorBody r={0.6} len={1.8} color={C.motor} />
        <group ref={shaft} position={[1.2, 0, 0]}>
          <HCyl r={0.09} len={0.6}>
            <Metal color="#d4d9de" rough={0.18} metal={0.95} />
          </HCyl>
          <Box size={[0.42, 0.045, 0.045]} position={[0.05, 0.095, 0]}>
            <meshStandardMaterial color={C.safety} />
          </Box>
        </group>
      </group>
      <Conduit points={[[0.15, 1.85, -0.34], [0.15, 1.85, -0.72], [0.15, 0.4, -0.85], [0.15, 0.05, -1.25]]} r={0.04} />
    </group>
  );
}

/** Two-stage helical gearbox. Input on -X, slower output flange on +X. */
export function Gearbox({ speed }: ModelProps) {
  const input = useSpin(speed, 14, 'x');
  const output = useSpin(speed, 3.5, 'x');
  const body = '#5b6878';
  return (
    <group>
      <Skid w={2.4} d={1.7} />
      <group position={[0, 1.0, 0]}>
        {/* Lower and upper casing halves with a bolted split line */}
        <Box size={[1.5, 0.75, 1.3]} position={[0, -0.32, 0]}>
          <Paint color={body} />
        </Box>
        <Box size={[1.42, 0.62, 1.2]} position={[0, 0.36, 0]}>
          <Paint color={body} />
        </Box>
        <Box size={[1.62, 0.07, 1.42]} position={[0, 0.06, 0]}>
          <Paint color={shade(body, -0.15)} />
        </Box>
        {[-0.65, -0.32, 0, 0.32, 0.65].map((x) =>
          [-0.68, 0.68].map((z) => <Bolt key={`${x}${z}`} position={[x, 0.11, z]} r={0.03} />),
        )}
        {/* Stiffening ribs */}
        {[-0.45, 0, 0.45].map((x) =>
          [-1, 1].map((sd) => (
            <Box key={`${x}${sd}`} size={[0.06, 0.62, 0.08]} position={[x, -0.36, sd * 0.68]}>
              <Paint color={shade(body, -0.08)} />
            </Box>
          )),
        )}
        {/* Inspection cover, breather and lifting eyes */}
        <Box size={[0.6, 0.05, 0.5]} position={[-0.15, 0.69, 0]}>
          <Paint color={shade(body, -0.1)} />
        </Box>
        {[[-0.4, -0.2], [0.1, -0.2], [-0.4, 0.2], [0.1, 0.2]].map(([x, z], i) => (
          <Bolt key={i} position={[x, 0.73, z]} r={0.025} />
        ))}
        <mesh position={[0.45, 0.82, 0.3]}>
          <cylinderGeometry args={[0.05, 0.07, 0.22, 12]} />
          <meshStandardMaterial color={C.safety} roughness={0.5} />
        </mesh>
        <LiftingEye position={[-0.6, 0.75, 0]} />
        <LiftingEye position={[0.6, 0.75, 0]} />
        {/* Oil sight glass and drain plug */}
        <mesh position={[0.3, -0.3, 0.66]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.03, 20]} />
          <meshPhysicalMaterial color="#c58f22" roughness={0.1} transmission={0.4} transparent opacity={0.85} />
        </mesh>
        <mesh position={[0.3, -0.3, 0.675]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.075, 0.012, 6, 20]} />
          <Metal />
        </mesh>
        <mesh position={[0.6, -0.62, 0.66]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.035, 0.035, 0.05, 6]} />
          <Metal color="#c9a227" />
        </mesh>
        <Nameplate position={[-0.35, -0.3, 0.655]} w={0.36} h={0.2} />
        {/* Input shaft with bearing cap */}
        <HCyl r={0.17} len={0.12} position={[-0.8, 0.25, 0]}>
          <Paint color={shade(body, -0.1)} />
        </HCyl>
        <group ref={input} position={[-0.98, 0.25, 0]}>
          <HCyl r={0.075} len={0.32}>
            <Metal color="#d4d9de" rough={0.18} metal={0.95} />
          </HCyl>
          <Box size={[0.25, 0.04, 0.04]} position={[0, 0.08, 0]}>
            <meshStandardMaterial color={C.safety} />
          </Box>
        </group>
        {/* Output flange */}
        <HCyl r={0.24} len={0.12} position={[0.82, -0.2, 0]}>
          <Paint color={shade(body, -0.1)} />
        </HCyl>
        <group ref={output} position={[0.97, -0.2, 0]}>
          <Flange r={0.32} position={[0, 0, 0]} bolts={8} />
          <Box size={[0.05, 0.12, 0.05]} position={[0.04, 0.24, 0]}>
            <meshStandardMaterial color={C.safety} />
          </Box>
        </group>
      </group>
    </group>
  );
}

/** Grille of horizontal bars on a +Z face, centred on the origin. */
function Louvres({ w, h, n, color = '#2a2e33' }: { w: number; h: number; n: number; color?: string }) {
  return (
    <group>
      {Array.from({ length: n }, (_, i) => (
        <mesh key={i} position={[0, -h / 2 + (i + 0.5) * (h / n), 0]} rotation={[-0.6, 0, 0]}>
          <boxGeometry args={[w, h / n * 0.75, 0.015]} />
          <meshStandardMaterial color={color} roughness={0.7} metalness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

/** Round pressure gauge facing +Z. */
function Gauge({ position, r = 0.07 }: { position: [number, number, number]; r?: number }) {
  return (
    <group position={position}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[r, r, 0.04, 24]} />
        <Metal color="#c5ccd2" rough={0.25} />
      </mesh>
      <mesh position={[0, 0, 0.021]}>
        <circleGeometry args={[r * 0.85, 24]} />
        <meshStandardMaterial color="#f5f5f0" roughness={0.6} />
      </mesh>
      <mesh position={[r * 0.2, r * 0.2, 0.024]} rotation={[0, 0, -0.8]}>
        <boxGeometry args={[r * 0.08, r * 0.7, 0.004]} />
        <meshStandardMaterial color="#d22" />
      </mesh>
    </group>
  );
}

/** Diesel standby generator set: engine, alternator, radiator with visible fan. */
export function Generator({ speed }: ModelProps) {
  const fan = useSpin(speed, 9, 'x');
  const yellow = C.yellow;
  return (
    <group>
      {/* Base-frame fuel tank */}
      <Box size={[5.4, 0.42, 2.1]} position={[0, 0.21, 0]}>
        <Paint color="#2f343a" rough={0.6} />
      </Box>
      <mesh position={[1.9, 0.48, 0.8]}>
        <cylinderGeometry args={[0.09, 0.09, 0.12, 16]} />
        <Metal color="#9aa1a8" />
      </mesh>
      {/* Radiator with core, frame and guarded fan */}
      <Box size={[0.4, 2.0, 1.95]} position={[-2.25, 1.42, 0]}>
        <Paint color="#2b3036" />
      </Box>
      <mesh position={[-2.46, 1.42, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[1.6, 1.6]} />
        <meshStandardMaterial color="#1a1d20" roughness={0.9} />
      </mesh>
      <group position={[-2.5, 1.42, 0]}>
        <group ref={fan}>
          <HCyl r={0.12} len={0.1}><Metal color="#444a50" /></HCyl>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <mesh key={i} rotation={[(i * Math.PI) / 3, 0.25, 0]}>
              <boxGeometry args={[0.03, 1.36, 0.24]} />
              <Metal color="#8d949b" rough={0.45} />
            </mesh>
          ))}
        </group>
        {[0.25, 0.45, 0.65].map((f) => (
          <mesh key={f} position={[-0.06, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[f * 1.12, 0.01, 6, 40]} />
            <Metal color="#5d646b" />
          </mesh>
        ))}
      </group>
      {/* Engine block, cylinder head and rocker covers */}
      <Box size={[2.1, 1.25, 1.2]} position={[-0.95, 1.05, 0]}>
        <Paint color={yellow} />
      </Box>
      <Box size={[1.9, 0.32, 0.9]} position={[-0.95, 1.83, 0]}>
        <Paint color={shade(yellow, -0.1)} />
      </Box>
      {[-1.65, -1.2, -0.75, -0.3].map((x) => (
        <Box key={x} size={[0.36, 0.18, 0.7]} position={[x, 2.08, 0]}>
          <Metal color="#3d4349" rough={0.5} />
        </Box>
      ))}
      {/* Turbo and exhaust stack with silencer */}
      <mesh position={[-0.2, 2.15, -0.55]} castShadow>
        <sphereGeometry args={[0.22, 20, 14]} />
        <Metal color="#7a7066" rough={0.6} />
      </mesh>
      <mesh position={[-0.2, 2.9, -0.55]} castShadow>
        <cylinderGeometry args={[0.11, 0.11, 1.3, 16]} />
        <Metal color="#6d655d" rough={0.7} />
      </mesh>
      <HCyl r={0.26} len={1.0} position={[0.35, 3.45, -0.55]}>
        <Metal color="#8a8f94" rough={0.5} />
      </HCyl>
      {/* Air filter */}
      <mesh position={[-1.75, 2.45, 0.35]} castShadow>
        <cylinderGeometry args={[0.2, 0.2, 0.45, 20]} />
        <Matte color="#202326" />
      </mesh>
      {/* Alternator with ventilation louvres */}
      <group position={[1.15, 1.2, 0]}>
        <HCyl r={0.78} len={1.6} seg={40}>
          <Paint color={yellow} />
        </HCyl>
        <HCyl r={0.82} len={0.12} position={[-0.8, 0, 0]} seg={40}>
          <Paint color={shade(yellow, -0.12)} />
        </HCyl>
        <group position={[0.5, 0, 0.8]}>
          <Louvres w={0.55} h={0.5} n={6} />
        </group>
        <Box size={[0.4, 0.62, 0.62]} position={[0.82, -0.35, 0]}>
          <Paint color={shade(yellow, -0.12)} />
        </Box>
        <Nameplate position={[-0.3, 0.3, 0.79]} w={0.3} h={0.16} />
      </group>
      {/* Control panel on a stand */}
      <group position={[1.4, 0, 0.95]}>
        <Box size={[0.08, 1.5, 0.08]} position={[0, 1.15, -0.15]}>
          <Metal color="#5d646b" />
        </Box>
        <Box size={[0.7, 0.55, 0.25]} position={[0, 2.0, 0]}>
          <Paint color="#2b3036" />
        </Box>
        <mesh position={[-0.1, 2.05, 0.13]}>
          <planeGeometry args={[0.36, 0.22]} />
          <meshStandardMaterial color="#0b0d0f" emissive="#d7ff3a" emissiveIntensity={0.45} />
        </mesh>
        <mesh position={[0.22, 1.9, 0.14]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.05, 0.05, 0.04, 16]} />
          <meshStandardMaterial color="#d81e1e" roughness={0.4} />
        </mesh>
      </group>
      <Conduit points={[[1.4, 1.75, 0.85], [1.4, 0.5, 0.85], [1.2, 0.5, 0.55]]} r={0.04} />
      {/* Battery */}
      <Box size={[0.4, 0.28, 0.25]} position={[-0.9, 0.56, 0.85]}>
        <Matte color="#101214" />
      </Box>
    </group>
  );
}

/** Rotary screw compressor package with a vertical air receiver. */
export function AirCompressor({ speed }: ModelProps) {
  const fan = useSpin(speed, 10, 'y');
  const shell = '#dfe3e6';
  return (
    <group>
      <Skid w={2.6} d={1.6} />
      {/* Enclosure with removable panels */}
      <Box size={[2.3, 1.7, 1.4]} position={[-0.1, 1.05, 0]}>
        <Paint color={shell} rough={0.35} />
      </Box>
      {[-0.68, 0.0, 0.68].map((x) => (
        <Box key={x} size={[0.012, 1.55, 0.012]} position={[x - 0.1, 1.05, 0.705]}>
          <meshStandardMaterial color="#9aa0a6" />
        </Box>
      ))}
      <Box size={[2.32, 0.14, 1.42]} position={[-0.1, 1.86, 0]}>
        <Paint color="#3a4048" />
      </Box>
      <Box size={[2.32, 0.14, 1.42]} position={[-0.1, 0.26, 0]}>
        <Paint color="#3a4048" />
      </Box>
      {/* Intake louvres and door handles */}
      <group position={[-0.78, 1.05, 0.71]}>
        <Louvres w={0.5} h={0.9} n={9} color="#5f666d" />
      </group>
      {[-0.42, 0.25].map((x) => (
        <Box key={x} size={[0.04, 0.22, 0.04]} position={[x, 1.1, 0.73]}>
          <Matte color="#1c1f22" />
        </Box>
      ))}
      {/* Controller display and emergency stop */}
      <Box size={[0.48, 0.34, 0.04]} position={[0.55, 1.42, 0.71]}>
        <Matte color="#202326" />
      </Box>
      <mesh position={[0.55, 1.43, 0.735]}>
        <planeGeometry args={[0.38, 0.22]} />
        <meshStandardMaterial color="#0b0d0f" emissive="#d7ff3a" emissiveIntensity={0.5} />
      </mesh>
      <mesh position={[0.9, 1.43, 0.72]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.055, 0.055, 0.05, 16]} />
        <meshStandardMaterial color="#d81e1e" roughness={0.4} />
      </mesh>
      <Nameplate position={[0.55, 1.0, 0.715]} w={0.3} h={0.15} />
      {/* Cooling fan outlet on the roof */}
      <mesh position={[0.25, 1.94, 0]}>
        <cylinderGeometry args={[0.5, 0.5, 0.05, 40]} />
        <meshStandardMaterial color="#141618" />
      </mesh>
      <group ref={fan} position={[0.25, 1.97, 0]}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} rotation={[0.3, (i * 2 * Math.PI) / 5, 0]}>
            <boxGeometry args={[0.85, 0.02, 0.15]} />
            <Metal color="#8d949b" />
          </mesh>
        ))}
      </group>
      {[0.15, 0.3, 0.45].map((r) => (
        <mesh key={r} position={[0.25, 2.0, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[r, 0.008, 6, 36]} />
          <Metal color="#6b7178" />
        </mesh>
      ))}
      {/* Discharge pipe to the receiver */}
      <Conduit points={[[1.05, 1.6, 0], [1.4, 1.6, 0], [1.6, 1.9, 0], [1.68, 1.9, 0]]} r={0.05} color="#9aa1a8" />
      {/* Vertical air receiver on legs */}
      <group position={[2.1, 0, 0]}>
        {[0, 1, 2].map((i) => {
          const a = (i / 3) * Math.PI * 2;
          return (
            <Box key={i} size={[0.08, 0.5, 0.08]} position={[Math.cos(a) * 0.3, 0.25, Math.sin(a) * 0.3]}>
              <Metal color="#5d646b" />
            </Box>
          );
        })}
        <mesh position={[0, 1.5, 0]} castShadow>
          <cylinderGeometry args={[0.45, 0.45, 1.9, 32]} />
          <Paint color="#c2410c" />
        </mesh>
        <mesh position={[0, 2.45, 0]} castShadow>
          <sphereGeometry args={[0.45, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <Paint color="#c2410c" />
        </mesh>
        <mesh position={[0, 0.55, 0]}>
          <sphereGeometry args={[0.45, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          <Paint color="#c2410c" />
        </mesh>
        <Gauge position={[0, 1.95, 0.47]} />
        {/* Safety valve and drain */}
        <mesh position={[0.15, 2.95, 0]}>
          <cylinderGeometry args={[0.04, 0.05, 0.18, 12]} />
          <Metal color="#c9a227" rough={0.3} />
        </mesh>
        <mesh position={[0.2, 0.25, 0.25]}>
          <cylinderGeometry args={[0.025, 0.025, 0.3, 8]} />
          <Metal />
        </mesh>
        <Nameplate position={[0, 1.4, 0.455]} w={0.24} h={0.14} />
      </group>
    </group>
  );
}

/** Induced-draft cooling tower cell with an axial fan in the stack. */
export function CoolingFan({ speed }: ModelProps) {
  const fan = useSpin(speed, 7, 'y');
  const clad = '#8b97a3';
  return (
    <group>
      {/* Concrete basin */}
      <Box size={[4.6, 0.5, 4.6]} position={[0, 0.25, 0]}>
        <Matte color="#7d8186" rough={0.95} />
      </Box>
      {/* Casing with corrugated cladding */}
      <Box size={[4.2, 3.2, 4.2]} position={[0, 2.6, 0]}>
        <Paint color={clad} rough={0.6} />
      </Box>
      {Array.from({ length: 20 }, (_, i) => -2.0 + i * 0.21).map((x) =>
        [2.11, -2.11].map((z) => (
          <Box key={`${x}${z}`} size={[0.06, 3.1, 0.03]} position={[x, 2.6, z]}>
            <Paint color={shade(clad, -0.1)} rough={0.6} />
          </Box>
        )),
      )}
      {/* Air-inlet louvres on the sides */}
      {[2.11, -2.11].map((x) => (
        <group key={x} position={[x, 1.6, 0]} rotation={[0, Math.PI / 2, 0]}>
          <Louvres w={3.8} h={1.6} n={10} color="#4a525a" />
        </group>
      ))}
      {/* Fan deck and stack */}
      <Box size={[4.3, 0.12, 4.3]} position={[0, 4.26, 0]}>
        <Paint color="#5d6670" />
      </Box>
      <mesh position={[0, 5.05, 0]} castShadow>
        <cylinderGeometry args={[1.75, 1.95, 1.5, 48, 1, true]} />
        <meshPhysicalMaterial color="#6e7a86" roughness={0.5} metalness={0.4} clearcoat={0.3} side={2} />
      </mesh>
      <mesh position={[0, 5.82, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.76, 0.05, 8, 48]} />
        <Paint color="#5d6670" />
      </mesh>
      <group ref={fan} position={[0, 5.3, 0]}>
        <mesh>
          <cylinderGeometry args={[0.3, 0.3, 0.28, 20]} />
          <Metal color="#3d4349" />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <mesh key={i} rotation={[0.28, (i * Math.PI) / 3, 0]}>
            <boxGeometry args={[3.3, 0.035, 0.36]} />
            <Metal color="#b8c0c7" rough={0.32} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 4.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.8, 40]} />
        <meshStandardMaterial color="#121416" />
      </mesh>
      {/* Handrail around the deck */}
      {[-2.1, 2.1].map((v) => (
        <group key={v}>
          <Box size={[4.2, 0.05, 0.05]} position={[0, 5.3, v]}><Paint color="#e0a526" /></Box>
          <Box size={[0.05, 0.05, 4.2]} position={[v, 5.3, 0]}><Paint color="#e0a526" /></Box>
          <Box size={[4.2, 0.04, 0.04]} position={[0, 4.8, v]}><Paint color="#e0a526" /></Box>
          <Box size={[0.04, 0.04, 4.2]} position={[v, 4.8, 0]}><Paint color="#e0a526" /></Box>
          {[-2.1, 0, 2.1].map((u) => (
            <group key={u}>
              <Box size={[0.05, 1.0, 0.05]} position={[u, 4.82, v]}><Paint color="#e0a526" /></Box>
            </group>
          ))}
        </group>
      ))}
      {/* Caged access ladder on the front */}
      <group position={[1.4, 0, 2.3]}>
        {[-0.22, 0.22].map((x) => (
          <Box key={x} size={[0.04, 5.3, 0.04]} position={[x, 2.65, 0]}><Metal color="#c9a227" rough={0.5} /></Box>
        ))}
        {Array.from({ length: 16 }, (_, i) => (
          <Box key={i} size={[0.44, 0.03, 0.03]} position={[0, 0.4 + i * 0.3, 0]}><Metal color="#c9a227" rough={0.5} /></Box>
        ))}
        {[2.4, 3.2, 4.0, 4.8].map((y) => (
          <mesh key={y} position={[0, y, 0.28]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.36, 0.015, 6, 20, Math.PI]} />
            <Metal color="#c9a227" rough={0.5} />
          </mesh>
        ))}
      </group>
      {/* Hot-water supply and cold-water return with flanges */}
      {[-1.4, 1.4].map((x) => (
        <group key={x} position={[x, 0.75, -2.9]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.18, 0.18, 1.2, 20]} />
            <Paint color={C.pump} />
          </mesh>
          <group rotation={[0, Math.PI / 2, 0]} position={[0, 0, 0.55]}>
            <Flange r={0.27} position={[0, 0, 0]} />
          </group>
        </group>
      ))}
    </group>
  );
}

/** Coupling guard: a half-shell over the coupling, safety orange. */
function CouplingGuard({ position, r = 0.26, len = 0.45 }: { position: [number, number, number]; r?: number; len?: number }) {
  return (
    <mesh position={position} rotation={[0, 0, Math.PI / 2]} castShadow>
      <cylinderGeometry args={[r, r, len, 24, 1, true, -Math.PI / 2 - 0.2, Math.PI + 0.4]} />
      <meshStandardMaterial color="#f08a00" roughness={0.5} metalness={0.2} side={2} transparent opacity={0.92} />
    </mesh>
  );
}

/** End-suction centrifugal pump with a transparent volute so the impeller is visible. */
export function CentrifugalPump({ speed }: ModelProps) {
  const impeller = useSpin(speed, 16, 'x');
  return (
    <group>
      <Skid w={2.9} d={1.2} />
      <SmallMotor position={[-0.8, 0.6, 0]} r={0.3} len={0.85} />
      <Coupling speed={speed} position={[-0.12, 0.6, 0]} />
      <CouplingGuard position={[-0.12, 0.6, 0]} />
      {/* Bearing frame on a foot */}
      <HCyl r={0.17} len={0.5} position={[0.28, 0.6, 0]}>
        <Paint color={C.pumpDark} />
      </HCyl>
      <Box size={[0.3, 0.42, 0.45]} position={[0.3, 0.36, 0]}>
        <Paint color={C.pumpDark} />
      </Box>
      <group position={[0.85, 0.7, 0]}>
        {/* Transparent volute (cut-away for the demonstration) */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.55, 0.55, 0.42, 40]} />
          <meshPhysicalMaterial color="#a8d8ea" transparent opacity={0.22} roughness={0.05} transmission={0.5} thickness={0.2} />
        </mesh>
        {[-0.21, 0.21].map((x) => (
          <mesh key={x} position={[x, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.55, 0.03, 8, 40]} />
            <Paint color={C.pump} />
          </mesh>
        ))}
        <group ref={impeller}>
          <HCyl r={0.12} len={0.36}>
            <Metal color={C.steelDark} />
          </HCyl>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <mesh key={i} rotation={[(i * Math.PI) / 3, 0, 0]}>
              <boxGeometry args={[0.3, 0.88, 0.05]} />
              <Metal color="#c8963a" rough={0.3} />
            </mesh>
          ))}
        </group>
        {/* Volute foot */}
        <Box size={[0.3, 0.3, 0.5]} position={[0, -0.5, 0]}>
          <Paint color={C.pump} />
        </Box>
        {/* Axial suction with flange */}
        <HCyl r={0.2} len={0.5} position={[0.45, 0, 0]}>
          <Paint color={C.pump} />
        </HCyl>
        <Flange r={0.3} position={[0.72, 0, 0]} />
        {/* Top discharge with flange and gauge */}
        <mesh position={[0, 0.65, 0]}>
          <cylinderGeometry args={[0.16, 0.18, 0.5, 24]} />
          <Paint color={C.pump} />
        </mesh>
        <mesh position={[0, 0.92, 0]}>
          <cylinderGeometry args={[0.26, 0.26, 0.06, 24]} />
          <Metal color={C.steelDark} />
        </mesh>
        <Gauge position={[0.0, 0.62, 0.2]} r={0.06} />
      </group>
    </group>
  );
}

/** Hydraulic power unit: reservoir, motor, piston pump, accumulators and manifold. */
export function HydraulicPump({ speed }: ModelProps) {
  return (
    <group>
      {/* Reservoir with sight gauge, filler cap and drain */}
      <Box size={[2.6, 1.0, 1.4]} position={[0, 0.55, 0]}>
        <Paint color="#3b5875" />
      </Box>
      <Box size={[2.66, 0.08, 1.46]} position={[0, 1.08, 0]}>
        <Paint color="#2a3038" />
      </Box>
      {[-1.15, 1.15].map((x) =>
        [-0.6, 0.6].map((z) => (
          <Box key={`${x}${z}`} size={[0.12, 0.1, 0.12]} position={[x, 0.05, z]}>
            <Matte color="#1c1f22" />
          </Box>
        )),
      )}
      <group position={[-0.7, 0.6, 0.71]}>
        <Box size={[0.09, 0.5, 0.03]}><Metal /></Box>
        <mesh position={[0, -0.03, 0.02]}>
          <boxGeometry args={[0.04, 0.36, 0.01]} />
          <meshPhysicalMaterial color="#d6a21a" transmission={0.3} roughness={0.1} />
        </mesh>
      </group>
      <mesh position={[0.95, 1.18, 0.45]}>
        <cylinderGeometry args={[0.09, 0.09, 0.12, 16]} />
        <Matte color="#111" />
      </mesh>
      <Nameplate position={[0.4, 0.7, 0.705]} w={0.36} h={0.18} />
      {/* Motor, coupling and piston pump */}
      <SmallMotor r={0.28} len={0.8} position={[-0.62, 1.44, 0]} />
      <Coupling r={0.15} speed={speed} position={[-0.08, 1.44, 0]} />
      <CouplingGuard position={[-0.08, 1.44, 0]} r={0.2} len={0.3} />
      <Box size={[0.4, 0.34, 0.34]} position={[0.3, 1.44, 0]}>
        <Metal color="#9aa6b6" rough={0.35} />
      </Box>
      <HCyl r={0.13} len={0.2} position={[0.58, 1.44, 0]}>
        <Metal color="#7f8a96" />
      </HCyl>
      {/* Manifold block with solenoid valves */}
      <Box size={[0.55, 0.3, 0.5]} position={[0.95, 1.27, 0]}>
        <Metal color="#8a9097" rough={0.35} />
      </Box>
      {[-0.12, 0.12].map((z) => (
        <group key={z} position={[0.95, 1.5, z]}>
          <Box size={[0.14, 0.18, 0.14]}><Paint color="#1d2a38" /></Box>
          <Box size={[0.16, 0.06, 0.08]} position={[0, 0.12, 0]}><Matte color="#111" /></Box>
        </group>
      ))}
      <Gauge position={[0.95, 1.33, 0.27]} r={0.06} />
      {/* Hoses from pump to manifold and back to the tank */}
      <Conduit points={[[0.58, 1.55, 0.1], [0.7, 1.75, 0.2], [0.85, 1.6, 0.22]]} r={0.035} />
      <Conduit points={[[1.15, 1.2, -0.22], [1.25, 0.95, -0.55], [1.2, 1.1, -0.65]]} r={0.035} />
      {/* Bladder accumulators */}
      {[0.95, 1.22].map((x) => (
        <group key={x} position={[x, 1.12, -0.45]}>
          <mesh position={[0, 0.5, 0]} castShadow>
            <capsuleGeometry args={[0.12, 0.75, 8, 20]} />
            <Paint color="#b91c1c" />
          </mesh>
          <mesh position={[0, 1.0, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 0.1, 10]} />
            <Metal />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Horizontal split-case water pump with large suction and discharge flanges. */
export function WaterPump({ speed }: ModelProps) {
  const body = '#2a73ad';
  return (
    <group>
      <Skid w={3.5} d={1.7} />
      <SmallMotor r={0.42} len={1.2} position={[-1.0, 0.75, 0]} />
      <Coupling r={0.24} speed={speed} position={[-0.22, 0.75, 0]} />
      <CouplingGuard position={[-0.22, 0.75, 0]} r={0.32} len={0.42} />
      <group position={[0.78, 0.8, 0]}>
        {/* Lower and upper casing halves, bolted along the split */}
        <HCyl r={0.55} len={1.0} seg={40}>
          <Paint color={body} />
        </HCyl>
        <Box size={[1.12, 0.07, 1.24]} position={[0, 0.0, 0]}>
          <Paint color={shade(body, -0.15)} />
        </Box>
        {[-0.45, -0.15, 0.15, 0.45].map((x) =>
          [-0.58, 0.58].map((z) => <Bolt key={`${x}${z}`} position={[x, 0.05, z]} r={0.03} />),
        )}
        {/* Bearing housings at both shaft ends */}
        {[-0.62, 0.62].map((x) => (
          <HCyl key={x} r={0.17} len={0.22} position={[x, 0, 0]}>
            <Paint color={shade(body, -0.1)} />
          </HCyl>
        ))}
        <LiftingEye position={[0, 0.6, 0]} />
        {/* Side suction and discharge nozzles with flanges and pipe stubs */}
        {[-1, 1].map((sd) => (
          <group key={sd} position={[0, -0.12, sd * 0.72]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.28, 0.32, 0.45, 32]} />
              <Paint color={body} />
            </mesh>
            <group position={[0, 0, sd * 0.25]} rotation={[0, (-sd * Math.PI) / 2, 0]}>
              <Flange r={0.4} position={[0, 0, 0]} bolts={10} />
            </group>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, sd * 0.42]}>
              <cylinderGeometry args={[0.3, 0.3, 0.25, 32]} />
              <Paint color={shade(body, -0.2)} />
            </mesh>
          </group>
        ))}
        <Gauge position={[0.3, 0.45, 0.45]} r={0.06} />
        <Nameplate position={[-0.25, -0.28, 0.5]} w={0.26} h={0.14} />
      </group>
    </group>
  );
}
