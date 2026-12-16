import { useLayoutEffect, useMemo, useRef } from 'react';
import { CanvasTexture, Object3D, RepeatWrapping, type InstancedMesh } from 'three';

/*
 * Perimeter fence around the plant. Purely visual: not part of the monitored data.
 */

// Site boundary (x from W to E, z from N to S).
const FENCE = { w: -68, e: 70, n: -64, s: 32 };

/* ---------------------------------------------------------------- fence */

function useChainLink() {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(190,198,205,0.9)';
    g.lineWidth = 3;
    for (const o of [-64, 0, 64]) {
      g.beginPath(); g.moveTo(o, 0); g.lineTo(o + 64, 64); g.stroke();
      g.beginPath(); g.moveTo(o + 64, 0); g.lineTo(o, 64); g.stroke();
    }
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    return t;
  }, []);
}

/** One straight run of chain-link fence between two points, 2.4 m high, with barbed wire on top. */
function FenceRun({ a, b }: { a: [number, number]; b: [number, number] }) {
  const tex = useChainLink();
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const map = useMemo(() => {
    const t = tex.clone();
    t.repeat.set(len / 0.6, 2.2 / 0.6);
    t.needsUpdate = true;
    return t;
  }, [tex, len]);
  const posts = Math.max(1, Math.round(len / 3));
  const postsRef = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = postsRef.current;
    if (!m) return;
    const o = new Object3D();
    for (let i = 0; i <= posts; i++) {
      o.position.set((i / posts) * len, 1.3, 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [posts, len]);
  return (
    <group position={[a[0], 0, a[1]]} rotation={[0, -angle, 0]}>
      <mesh position={[len / 2, 1.2, 0]}>
        <planeGeometry args={[len, 2.2]} />
        <meshStandardMaterial map={map} transparent alphaTest={0.3} side={2} metalness={0.6} roughness={0.5} />
      </mesh>
      <instancedMesh ref={postsRef} args={[undefined, undefined, posts + 1]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 2.6, 8]} />
        <meshStandardMaterial color="#9aa1a8" metalness={0.7} roughness={0.4} />
      </instancedMesh>
      {[2.35, 2.5, 2.62].map((y) => (
        <mesh key={y} position={[len / 2, y, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.012, 0.012, len, 4]} />
          <meshStandardMaterial color="#8a9097" metalness={0.7} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function Fence() {
  const { w, e, n, s } = FENCE;
  return (
    <group>
      <FenceRun a={[w, n]} b={[e, n]} />
      <FenceRun a={[e, n]} b={[e, s]} />
      <FenceRun a={[w, s]} b={[w, n]} />
      <FenceRun a={[w, s]} b={[e, s]} />
    </group>
  );
}

export function SiteExtras() {
  return <Fence />;
}
