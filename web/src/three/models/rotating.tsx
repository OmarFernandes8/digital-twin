import { C, Box, Coupling, HCyl, Metal, Paint, Skid, SmallMotor, useSpin, type ModelProps } from './common';

/** Horizontal-axis wind turbine. Rotor faces +Z. */
export function WindTurbine({ speed }: ModelProps) {
  const rotor = useSpin(speed, 1.6, 'z');
  return (
    <group>
      <mesh position={[0, 0.4, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.2, 2.4, 0.8, 24]} />
        <meshStandardMaterial color="#3a4556" roughness={0.9} />
      </mesh>
      <mesh position={[0, 12, 0]} castShadow>
        <cylinderGeometry args={[0.45, 0.95, 22, 24]} />
        <meshStandardMaterial color="#e6ebf1" roughness={0.5} metalness={0.2} />
      </mesh>
      <group position={[0, 23.3, 0]}>
        <Box size={[1.5, 1.5, 4]} position={[0, 0, -0.6]}>
          <meshStandardMaterial color="#eef2f6" roughness={0.45} metalness={0.2} />
        </Box>
        <Box size={[1.52, 0.18, 4.02]} position={[0, -0.5, -0.6]}>
          <meshStandardMaterial color="#22d3ee" emissive="#0e7490" emissiveIntensity={0.6} />
        </Box>
        <group ref={rotor} position={[0, 0, 1.6]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <coneGeometry args={[0.7, 1.3, 24]} />
            <meshStandardMaterial color="#f4f7fa" roughness={0.4} />
          </mesh>
          {[0, 1, 2].map((i) => (
            <group key={i} rotation={[0, 0, (i * 2 * Math.PI) / 3]}>
              <mesh position={[0, 5.2, -0.2]} rotation={[0, 0.25, 0]} castShadow>
                <boxGeometry args={[0.7, 9.5, 0.12]} />
                <meshStandardMaterial color="#f4f7fa" roughness={0.4} />
              </mesh>
              <mesh position={[0, 9.6, -0.2]} rotation={[0, 0.25, 0]}>
                <boxGeometry args={[0.45, 0.8, 0.13]} />
                <meshStandardMaterial color="#ef4444" roughness={0.5} />
              </mesh>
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
      <Skid w={2.6} d={1.2} />
      {[-0.7, 0.7].map((x) => (
        <Box key={x} size={[0.35, 0.35, 1.0]} position={[x, 0.35, 0]}>
          <Paint color="#2b5175" />
        </Box>
      ))}
      <group position={[0, 1.05, 0]}>
        <HCyl r={0.62} len={1.9} seg={32}>
          <Paint color={C.motor} />
        </HCyl>
        {Array.from({ length: 12 }, (_, i) => (
          <mesh key={i} rotation={[(i * Math.PI) / 6, 0, 0]}>
            <boxGeometry args={[1.7, 1.36, 0.05]} />
            <Paint color="#2f5880" />
          </mesh>
        ))}
        <HCyl r={0.6} len={0.35} position={[-1.1, 0, 0]} seg={32}>
          <Metal color={C.steelDark} rough={0.7} />
        </HCyl>
        <Box size={[0.55, 0.38, 0.5]} position={[0.1, 0.78, 0]}>
          <Paint color="#2b5175" />
        </Box>
        <group ref={shaft} position={[1.25, 0, 0]}>
          <HCyl r={0.09} len={0.7}>
            <Metal color="#c9d3df" rough={0.25} metal={0.9} />
          </HCyl>
          <Box size={[0.5, 0.05, 0.05]} position={[0.05, 0.1, 0]}>
            <meshStandardMaterial color={C.safety} />
          </Box>
        </group>
      </group>
    </group>
  );
}

/** Two-stage helical gearbox. Input on -X, slower output flange on +X. */
export function Gearbox({ speed }: ModelProps) {
  const input = useSpin(speed, 14, 'x');
  const output = useSpin(speed, 3.5, 'x');
  return (
    <group>
      <Skid w={2.4} d={1.6} />
      <group position={[0, 1.0, 0]}>
        <Box size={[1.5, 1.4, 1.3]}>
          <Paint color="#4a5a6e" />
        </Box>
        {[-0.45, 0, 0.45].map((x) => (
          <Box key={x} size={[0.08, 1.42, 1.34]} position={[x, 0, 0]}>
            <Paint color="#3d4b5c" />
          </Box>
        ))}
        <Box size={[1.55, 0.08, 1.36]} position={[0, 0.2, 0]}>
          <Paint color="#3d4b5c" />
        </Box>
        <mesh position={[0.4, 0.82, 0.3]}>
          <cylinderGeometry args={[0.06, 0.06, 0.25, 12]} />
          <meshStandardMaterial color={C.safety} />
        </mesh>
        <mesh position={[0.74, -0.35, 0.4]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.1, 0.1, 0.04, 16]} />
          <meshStandardMaterial color="#e2e8f0" emissive="#0891b2" emissiveIntensity={0.3} />
        </mesh>
        <group ref={input} position={[-0.95, 0.25, 0]}>
          <HCyl r={0.08} len={0.45}>
            <Metal color="#c9d3df" rough={0.25} metal={0.9} />
          </HCyl>
        </group>
        <group ref={output} position={[1.0, -0.2, 0]}>
          <HCyl r={0.3} len={0.18}>
            <Metal color={C.steelDark} />
          </HCyl>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <mesh key={i} position={[0.1, Math.cos((i * Math.PI) / 3) * 0.22, Math.sin((i * Math.PI) / 3) * 0.22]}>
              <boxGeometry args={[0.06, 0.06, 0.06]} />
              <meshStandardMaterial color={C.safety} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

/** Diesel standby generator set: engine, alternator, radiator with visible fan. */
export function Generator({ speed }: ModelProps) {
  const fan = useSpin(speed, 9, 'x');
  return (
    <group>
      <Skid w={5.2} d={2.0} h={0.3} />
      <Box size={[1.2, 1.9, 1.9]} position={[-2.0, 1.25, 0]}>
        <Paint color="#3a4656" />
      </Box>
      <group position={[-2.62, 1.25, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.78, 0.78, 0.05, 32]} />
          <meshStandardMaterial color="#111827" />
        </mesh>
        <group ref={fan} position={[-0.04, 0, 0]}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <mesh key={i} rotation={[(i * Math.PI) / 3, 0, 0]}>
              <boxGeometry args={[0.04, 1.4, 0.22]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.4} />
            </mesh>
          ))}
        </group>
      </group>
      <Box size={[2.2, 1.5, 1.5]} position={[-0.25, 1.1, 0]}>
        <Paint color={C.yellow} />
      </Box>
      {[-0.9, -0.45, 0, 0.45].map((x) => (
        <Box key={x} size={[0.28, 0.22, 1.2]} position={[x - 0.25, 1.95, 0]}>
          <Metal color="#4b5563" />
        </Box>
      ))}
      <HCyl r={0.72} len={1.7} position={[1.75, 1.15, 0]} seg={32}>
        <Paint color={C.yellow} />
      </HCyl>
      <Box size={[0.6, 0.5, 0.5]} position={[1.75, 2.05, 0]}>
        <Paint color="#2b3646" />
      </Box>
      <mesh position={[-0.6, 2.55, -0.55]}>
        <cylinderGeometry args={[0.12, 0.12, 1.3, 16]} />
        <Metal color="#6b7280" />
      </mesh>
    </group>
  );
}

/** Rotary screw compressor package with a vertical air receiver. */
export function AirCompressor({ speed }: ModelProps) {
  const fan = useSpin(speed, 10, 'y');
  return (
    <group>
      <Skid w={2.6} d={1.6} />
      <Box size={[2.3, 1.7, 1.4]} position={[-0.1, 1.05, 0]}>
        <Paint color={C.white} rough={0.4} />
      </Box>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Box key={i} size={[0.05, 0.9, 0.02]} position={[-0.9 + i * 0.12, 1.05, 0.71]}>
          <meshStandardMaterial color="#64748b" />
        </Box>
      ))}
      <Box size={[0.5, 0.35, 0.02]} position={[0.55, 1.4, 0.71]}>
        <meshStandardMaterial color="#0b1220" emissive="#22d3ee" emissiveIntensity={0.5} />
      </Box>
      <mesh position={[0.25, 1.92, 0]}>
        <cylinderGeometry args={[0.48, 0.48, 0.05, 32]} />
        <meshStandardMaterial color="#111827" />
      </mesh>
      <group ref={fan} position={[0.25, 1.95, 0]}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} rotation={[0, (i * 2 * Math.PI) / 5, 0]} position={[0, 0, 0]}>
            <boxGeometry args={[0.85, 0.03, 0.16]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.6} />
          </mesh>
        ))}
      </group>
      <group position={[2.1, 0, 0]}>
        <mesh position={[0, 1.4, 0]} castShadow>
          <cylinderGeometry args={[0.45, 0.45, 2.2, 24]} />
          <Paint color="#c2410c" />
        </mesh>
        <mesh position={[0, 2.5, 0]}>
          <sphereGeometry args={[0.45, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <Paint color="#c2410c" />
        </mesh>
        <mesh position={[0, 0.3, 0]}>
          <sphereGeometry args={[0.45, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          <Paint color="#c2410c" />
        </mesh>
        <HCyl r={0.06} len={1.0} position={[-0.6, 2.0, 0]}>
          <Metal />
        </HCyl>
      </group>
    </group>
  );
}

/** Induced-draft cooling tower cell with an axial fan in the stack. */
export function CoolingFan({ speed }: ModelProps) {
  const fan = useSpin(speed, 7, 'y');
  return (
    <group>
      <mesh position={[0, 2.1, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.2, 4.2, 4.2]} />
        <meshStandardMaterial color="#5b6b80" roughness={0.7} />
      </mesh>
      {Array.from({ length: 6 }, (_, i) => (
        <Box key={i} size={[4.24, 0.08, 0.05]} position={[0, 0.5 + i * 0.25, 2.11]}>
          <meshStandardMaterial color="#334155" />
        </Box>
      ))}
      <mesh position={[0, 5.0, 0]} castShadow>
        <cylinderGeometry args={[1.8, 1.9, 1.6, 32, 1, true]} />
        <meshStandardMaterial color="#64748b" roughness={0.6} side={2} />
      </mesh>
      <group ref={fan} position={[0, 5.35, 0]}>
        <mesh>
          <cylinderGeometry args={[0.28, 0.28, 0.25, 16]} />
          <Metal color="#1f2937" />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <mesh key={i} rotation={[0.25, (i * Math.PI) / 3, 0]} position={[0, 0, 0]}>
            <boxGeometry args={[3.3, 0.04, 0.38]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.35} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 5.0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.8, 32]} />
        <meshStandardMaterial color="#0b1220" />
      </mesh>
      {[-1.4, 1.4].map((x) => (
        <HCyl key={x} r={0.18} len={1.2} position={[x, 0.6, -2.6]}>
          <Paint color={C.pump} />
        </HCyl>
      ))}
    </group>
  );
}

/** End-suction centrifugal pump with a transparent volute so the impeller is visible. */
export function CentrifugalPump({ speed }: ModelProps) {
  const impeller = useSpin(speed, 16, 'x');
  return (
    <group>
      <Skid w={2.8} d={1.1} />
      <SmallMotor position={[-0.75, 0.62, 0]} />
      <Coupling speed={speed} position={[-0.12, 0.62, 0]} />
      <Box size={[0.45, 0.35, 0.35]} position={[0.3, 0.62, 0]}>
        <Paint color={C.pumpDark} />
      </Box>
      <group position={[0.85, 0.72, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.55, 0.55, 0.42, 32]} />
          <meshPhysicalMaterial color="#7dd3fc" transparent opacity={0.28} roughness={0.1} transmission={0.3} />
        </mesh>
        <group ref={impeller}>
          <HCyl r={0.12} len={0.36}>
            <Metal color={C.steelDark} />
          </HCyl>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <mesh key={i} rotation={[(i * Math.PI) / 3, 0, 0]} position={[0, 0, 0]}>
              <boxGeometry args={[0.3, 0.88, 0.05]} />
              <meshStandardMaterial color="#e2b04a" metalness={0.7} roughness={0.3} />
            </mesh>
          ))}
        </group>
        <HCyl r={0.2} len={0.6} position={[0.5, 0, 0]}>
          <Paint color={C.pump} />
        </HCyl>
        <mesh position={[0, 0.65, 0]}>
          <cylinderGeometry args={[0.16, 0.16, 0.6, 20]} />
          <Paint color={C.pump} />
        </mesh>
      </group>
    </group>
  );
}

/** Hydraulic power unit: reservoir, motor, piston pump, accumulators and manifold. */
export function HydraulicPump({ speed }: ModelProps) {
  return (
    <group>
      <Box size={[2.6, 1.0, 1.4]} position={[0, 0.5, 0]}>
        <Paint color="#334a63" />
      </Box>
      <Box size={[2.62, 0.08, 1.42]} position={[0, 1.02, 0]}>
        <Metal color={C.frame} />
      </Box>
      <SmallMotor r={0.3} len={0.85} position={[-0.6, 1.38, 0]} />
      <Coupling r={0.16} speed={speed} position={[-0.08, 1.38, 0]} />
      <Box size={[0.4, 0.34, 0.34]} position={[0.3, 1.38, 0]}>
        <Metal color="#9aa6b6" />
      </Box>
      <Box size={[0.5, 0.42, 0.42]} position={[0.75, 1.3, 0]}>
        <Paint color="#1e293b" />
      </Box>
      {[0.95, 1.2].map((x) => (
        <group key={x} position={[x, 1.06, -0.45]}>
          <mesh position={[0, 0.55, 0]} castShadow>
            <cylinderGeometry args={[0.13, 0.13, 1.1, 16]} />
            <Paint color="#b91c1c" />
          </mesh>
        </group>
      ))}
      <mesh position={[0.75, 1.62, 0.22]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.04, 20]} />
        <meshStandardMaterial color="#f8fafc" emissive="#22d3ee" emissiveIntensity={0.25} />
      </mesh>
      <Box size={[0.3, 0.22, 0.02]} position={[-1.0, 0.65, 0.71]}>
        <meshStandardMaterial color="#e2e8f0" />
      </Box>
    </group>
  );
}

/** Horizontal split-case water pump with large suction and discharge flanges. */
export function WaterPump({ speed }: ModelProps) {
  return (
    <group>
      <Skid w={3.4} d={1.6} />
      <SmallMotor r={0.42} len={1.2} position={[-0.95, 0.75, 0]} />
      <Coupling r={0.24} speed={speed} position={[-0.2, 0.75, 0]} />
      <group position={[0.75, 0.8, 0]}>
        <HCyl r={0.55} len={1.0} seg={32}>
          <Paint color="#1e6fa8" />
        </HCyl>
        <Box size={[1.1, 0.06, 1.2]} position={[0, 0.02, 0]}>
          <Paint color="#185a8a" />
        </Box>
        {[-0.75, 0.75].map((z) => (
          <group key={z} position={[0, -0.1, z]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.28, 0.28, 0.5, 24]} />
              <Paint color="#1e6fa8" />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, z > 0 ? 0.27 : -0.27]}>
              <cylinderGeometry args={[0.38, 0.38, 0.06, 24]} />
              <Metal color={C.steelDark} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
