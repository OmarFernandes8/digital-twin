import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { MachineConfig, MachineRuntimeState } from '@dt/shared';
import { MODEL_REGISTRY } from './registry';
import { speedFactor } from './MachineObject';

/** Stand-alone 3D view of a single machine for its dashboard. */
interface Props {
  machine: MachineConfig;
  state?: MachineRuntimeState;
  /** Overrides the animation speed (fraction of rated), e.g. from a replayed reading. */
  speed?: number;
  /** Colours a ring on the floor, e.g. by health score. */
  ringHex?: string;
}

export function MachineViewer({ machine, state, speed, ringHex }: Props) {
  const entry = MODEL_REGISTRY[machine.type];
  const Model = entry.Component;
  const d = entry.focusDistance * 0.9;
  return (
    <Canvas shadows dpr={[1, 1.75]} camera={{ position: [d * 0.6, entry.focusHeight + d * 0.45, d * 0.8], fov: 40 }}>
      <color attach="background" args={['#060d1c']} />
      <hemisphereLight args={['#bfe6ff', '#0b1626', 0.8]} />
      <directionalLight position={[8, 14, 6]} intensity={1.8} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-6, 4, -6]} intensity={0.5} color="#67e8f9" />
      <Model speed={speed ?? speedFactor(machine, state)} />
      {ringHex && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <ringGeometry args={[entry.ringRadius, entry.ringRadius + 0.35, 64]} />
          <meshBasicMaterial color={ringHex} transparent opacity={0.8} toneMapped={false} />
        </mesh>
      )}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[entry.ringRadius * 2.4, 64]} />
        <meshStandardMaterial color="#0a1427" />
      </mesh>
      <gridHelper args={[entry.ringRadius * 4.8, 24, '#155e75', '#0f2a40']} position={[0, 0.01, 0]} />
      <OrbitControls target={[0, entry.focusHeight, 0]} enablePan={false} minDistance={d * 0.35} maxDistance={d * 2} maxPolarAngle={Math.PI / 2.1} />
    </Canvas>
  );
}
