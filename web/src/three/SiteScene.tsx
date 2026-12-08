import { Suspense, useEffect, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { CameraControls } from '@react-three/drei';
import { useSite } from '../store/site';
import { MODEL_REGISTRY } from './registry';
import { MachineObject } from './MachineObject';
import { SiteEnvironment } from './SiteEnvironment';
import { StudioLight } from './StudioLight';

const OVERVIEW = { pos: [62, 58, 78] as const, target: [-6, 0, -8] as const };

function CameraRig() {
  const controls = useRef<CameraControls>(null);
  const selectedId = useSite((s) => s.selectedId);
  const overviewRequest = useSite((s) => s.overviewRequest);
  const areaRequest = useSite((s) => s.areaRequest);
  const machines = useSite((s) => s.machines);
  const areas = useSite((s) => s.areas);

  // Fly to the selected machine.
  useEffect(() => {
    const c = controls.current;
    const m = machines.find((x) => x.id === selectedId);
    if (!c || !m) return;
    const { focusHeight, focusDistance } = MODEL_REGISTRY[m.type];
    const [x, z] = m.position;
    const dir = [0.55, 0.5, 1];
    const len = Math.hypot(dir[0], dir[1], dir[2]);
    void c.setLookAt(
      x + (dir[0] / len) * focusDistance,
      focusHeight + (dir[1] / len) * focusDistance,
      z + (dir[2] / len) * focusDistance,
      x,
      focusHeight,
      z,
      true,
    );
  }, [selectedId, machines]);

  // Return to the full site view.
  useEffect(() => {
    if (overviewRequest === 0) return;
    void controls.current?.setLookAt(...OVERVIEW.pos, ...OVERVIEW.target, true);
  }, [overviewRequest]);

  // Fly to a site area, or to the entrance (gate, car park, office, warehouse).
  useEffect(() => {
    if (areaRequest?.id === 'entrance') {
      void controls.current?.setLookAt(-6, 30, 78, -14, 0, 34, true);
      return;
    }
    const a = areas.find((x) => x.id === areaRequest?.id);
    if (!a || !controls.current) return;
    const [cx, cz] = a.center;
    const d = Math.max(...a.size) * 1.1;
    void controls.current.setLookAt(cx + d * 0.5, d * 0.65, cz + d * 0.85, cx, 0, cz, true);
  }, [areaRequest, areas]);

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minDistance={4}
      maxDistance={190}
      maxPolarAngle={Math.PI / 2.12}
      smoothTime={0.6}
      dollySpeed={0.6}
    />
  );
}

export function SiteScene() {
  const machines = useSite((s) => s.machines);
  const states = useSite((s) => s.states);
  const areas = useSite((s) => s.areas);

  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [...OVERVIEW.pos], fov: 42, near: 0.5, far: 800 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ camera }) => camera.lookAt(...OVERVIEW.target)}
    >
      <color attach="background" args={['#0e1012']} />
      <fog attach="fog" args={['#0e1012', 140, 340]} />
      <hemisphereLight args={['#eef0f2', '#16191c', 0.45]} />
      <StudioLight intensity={0.75} />
      <directionalLight
        position={[60, 90, 40]}
        intensity={1.9}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-90}
        shadow-camera-right={90}
        shadow-camera-top={90}
        shadow-camera-bottom={-90}
        shadow-camera-far={260}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-50, 30, -40]} intensity={0.4} color="#e9ffb0" />

      <Suspense fallback={null}>
        <SiteEnvironment areas={areas} />
        {machines.map((m) => (
          <MachineObject key={m.id} machine={m} state={states[m.id]} />
        ))}
      </Suspense>
      <CameraRig />
    </Canvas>
  );
}
