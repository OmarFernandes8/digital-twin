import { Environment, Lightformer } from '@react-three/drei';

/**
 * Image-based lighting built from a few soft light panels (no download): gives metal
 * and painted parts realistic reflections, like a factory hall with roof lights.
 * Rendered once into an environment map, so it costs nothing per frame.
 */
export function StudioLight({ intensity = 1 }: { intensity?: number }) {
  return (
    <Environment resolution={256} frames={1} environmentIntensity={intensity}>
      <color attach="background" args={['#202428']} />
      {/* Long roof light strips */}
      {[-6, -2, 2, 6].map((z) => (
        <Lightformer key={z} form="rect" intensity={2.2} color="#f4f6f8" position={[0, 9, z]} rotation-x={Math.PI / 2} scale={[18, 1.2, 1]} />
      ))}
      {/* Warm and cool side windows */}
      <Lightformer form="rect" intensity={1.4} color="#ffe9cc" position={[-10, 3, 0]} rotation-y={Math.PI / 2} scale={[14, 4, 1]} />
      <Lightformer form="rect" intensity={0.9} color="#d6e6ff" position={[10, 3, 0]} rotation-y={-Math.PI / 2} scale={[14, 4, 1]} />
      {/* Floor bounce */}
      <Lightformer form="rect" intensity={0.35} color="#8a8f94" position={[0, -4, 0]} rotation-x={-Math.PI / 2} scale={[30, 30, 1]} />
    </Environment>
  );
}
