import { useEffect, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { Group, Material, Mesh, MeshBasicMaterial } from 'three';
import { summarizeThresholds, evaluateSensor, type MachineConfig, type MachineRuntimeState } from '@dt/shared';
import { MODEL_REGISTRY } from './registry';
import { MODE_META, STATE_META } from '../lib/format';
import { useSite } from '../store/site';
import { useLive } from '../store/live';
import { LEVEL_META, formatValue } from '../lib/sensors';
import { HEALTH_META, matchesFilters } from '../lib/health';

interface Props {
  machine: MachineConfig;
  state: MachineRuntimeState | undefined;
  interactive?: boolean;
}

/** Fraction of rated speed the model should animate at, taken from the authoritative state. */
export function speedFactor(machine: MachineConfig, state: MachineRuntimeState | undefined): number {
  if (!state || state.state !== 'running' || machine.nominalRpm <= 0) return 0;
  return state.rpm / machine.nominalRpm;
}

export function MachineObject({ machine, state, interactive = true }: Props) {
  const entry = MODEL_REGISTRY[machine.type];
  const selected = useSite((s) => s.selectedId === machine.id);
  const hovered = useSite((s) => s.hoveredId === machine.id);
  const showLabels = useSite((s) => s.showLabels);
  const select = useSite((s) => s.select);
  const hover = useSite((s) => s.hover);
  const [pointer, setPointer] = useState(false);
  const heatmap = useSite((s) => s.heatmap);
  const filters = useSite((s) => s.filters);
  const reading = useLive((s) => s.latest[machine.id]);
  const health = useLive((s) => s.health[machine.id]);
  const healthMeta = HEALTH_META[health?.status ?? 'unavailable'];
  const threshold = summarizeThresholds(machine, reading).level;
  const alarm = threshold === 'warning' || threshold === 'critical';
  const visibleMatch = matchesFilters(machine, state?.state, health?.status, filters);
  const dim = !visibleMatch && !selected;
  const dotHex = heatmap ? healthMeta.hex : alarm ? LEVEL_META[threshold].hex : STATE_META[state?.state ?? 'offline'].hex;
  const modelRef = useRef<Group>(null);

  // Machines outside the current filter fade out; the materials are per mesh, so only this machine changes.
  useEffect(() => {
    modelRef.current?.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      for (const m of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Material[]) {
        if (m.userData.base === undefined) m.userData.base = { opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite };
        const base = m.userData.base as { opacity: number; transparent: boolean; depthWrite: boolean };
        m.transparent = dim || base.transparent;
        m.opacity = dim ? base.opacity * 0.12 : base.opacity;
        m.depthWrite = dim ? false : base.depthWrite;
        m.needsUpdate = true;
      }
    });
  }, [dim]);

  const ring = useRef<Mesh>(null);
  const status = STATE_META[state?.state ?? 'offline'];

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ring.current) {
      const m = ring.current.material as MeshBasicMaterial;
      m.opacity = dim ? 0.08 : selected ? 0.65 + Math.sin(t * 4) * 0.25 : hovered ? 0.7 : heatmap ? 0.85 : 0.35;
      const s = selected ? 1 + Math.sin(t * 2) * 0.04 : 1;
      ring.current.scale.set(s, s, s);
    }
  });

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!interactive || dim || e.delta > 6) return; // ignore drags and filtered-out machines
    e.stopPropagation();
    select(machine.id);
  };

  const Model = entry.Component;
  const ringColor = heatmap ? healthMeta.hex : selected ? '#22d3ee' : alarm ? LEVEL_META[threshold].hex : status.hex;

  return (
    <group position={[machine.position[0], 0, machine.position[1]]}>
      <group
        ref={modelRef}
        rotation={[0, machine.rotationY, 0]}
        onClick={onClick}
        onPointerOver={(e) => {
          if (!interactive || dim) return;
          e.stopPropagation();
          hover(machine.id);
          setPointer(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          if (!interactive) return;
          hover(null);
          setPointer(false);
          document.body.style.cursor = '';
        }}
      >
        <Model speed={speedFactor(machine, state)} />
      </group>

      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12, 0]}>
        <ringGeometry args={[entry.ringRadius, entry.ringRadius + (selected ? 0.4 : 0.22), 64]} />
        <meshBasicMaterial color={ringColor} transparent opacity={0.35} toneMapped={false} />
      </mesh>
      {heatmap && !dim && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
          <circleGeometry args={[entry.ringRadius, 48]} />
          <meshBasicMaterial color={healthMeta.hex} transparent opacity={0.22} toneMapped={false} depthWrite={false} />
        </mesh>
      )}


      {interactive && !dim && (showLabels || selected || pointer) && (
        <Html position={[0, entry.labelHeight, 0]} center zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}>
          <div
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide backdrop-blur-sm transition ${
              selected ? 'border-accent bg-accent/20 text-white' : 'border-ink-500/80 bg-ink-900/75 text-slate-200'
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full glow-dot" style={{ color: dotHex, background: dotHex }} />
            {machine.id}
            {heatmap && <span style={{ color: healthMeta.hex }}>{health?.score ?? '—'}</span>}
          </div>
        </Html>
      )}

      {interactive && pointer && !selected && (
        <Html position={[0, entry.labelHeight, 0]} zIndexRange={[6, 0]} style={{ pointerEvents: 'none', transform: 'translate(18px, -50%)' }}>
          <div className="panel w-64 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] text-accent">{machine.id}</span>
              <span className={`chip ${MODE_META[state?.dataMode ?? 'SIMULATION'].className}`}>
                {MODE_META[state?.dataMode ?? 'SIMULATION'].short}
              </span>
            </div>
            <div className="mt-1 text-sm font-semibold text-white">{machine.name}</div>
            <div className="text-slate-400">{machine.typeLabel}</div>
            <dl className="mt-2 grid grid-cols-2 gap-y-1">
              <dt className="text-slate-500">State</dt>
              <dd className="text-right font-medium" style={{ color: status.hex }}>{status.label}</dd>
              <dt className="text-slate-500">Speed</dt>
              <dd className="text-right font-mono text-slate-200">{state ? `${Math.round(state.rpm)} rpm` : '—'}</dd>
              {machine.sensors.filter((s) => s.primary).map((s) => {
                const v = reading?.values[s.key];
                const l = evaluateSensor(s, v, reading?.state);
                return (
                  <div key={s.key} className="contents">
                    <dt className="truncate text-slate-500">{s.label}</dt>
                    <dd className="text-right font-mono" style={{ color: l === 'normal' || l === 'unknown' ? '#e2e8f0' : LEVEL_META[l].hex }}>
                      {formatValue(s, v)} {s.unit}
                    </dd>
                  </div>
                );
              })}
              <dt className="text-slate-500">Health score</dt>
              <dd className="text-right font-mono" style={{ color: healthMeta.hex }}>{health?.score ?? '—'} · {healthMeta.label}</dd>
              <dt className="text-slate-500">Thresholds</dt>
              <dd className="text-right" style={{ color: LEVEL_META[threshold].hex }}>{LEVEL_META[threshold].label}</dd>
            </dl>
            <div className="mt-2 border-t border-ink-600 pt-2 text-[11px] text-slate-500">Click to focus and open its dashboard</div>
          </div>
        </Html>
      )}
    </group>
  );
}
