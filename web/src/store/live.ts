import { create } from 'zustand';
import type { LiveHealth, MachineReading, ServerMessage } from '@dt/shared';
import { api } from '../lib/api';
import { useLimits } from './limits';
import { useSite } from './site';

export type StreamStatus = 'connecting' | 'open' | 'reconnecting';
const HISTORY_CAP = 450;

interface LiveState {
  latest: Record<string, MachineReading>;
  history: Record<string, MachineReading[]>;
  /** Health score and findings of the latest simulated reading, computed on the server. */
  health: Record<string, LiveHealth>;
  tickMs: number;
  status: StreamStatus;
  lastMessageAt: number | null;
  /** Unresolved alert counts; the bell refetches details when changedAt moves. */
  alerts: { open: number; critical: number; changedAt: string | null };
  /** Moves whenever a control request changes; staff views refetch from the API. */
  controlsChangedAt: string | null;
}

export const useLive = create<LiveState>(() => ({
  latest: {},
  history: {},
  health: {},
  tickMs: 2000,
  status: 'connecting',
  lastMessageAt: null,
  alerts: { open: 0, critical: 0, changedAt: null },
  controlsChangedAt: null,
}));

/** Loads the alert counts once (the stream only sends them when they change). */
export async function loadAlertSummary() {
  const c = await api<{ open: number; critical: number }>('/alerts/summary');
  useLive.setState((s) => ({ alerts: { ...c, changedAt: s.alerts.changedAt ?? new Date().toISOString() } }));
}

function wsUrl(): string {
  const base = import.meta.env.VITE_API_URL as string | undefined;
  if (base) return base.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

function append(history: Record<string, MachineReading[]>, readings: MachineReading[]) {
  const next = { ...history };
  for (const r of readings) {
    const arr = next[r.machineId] ?? [];
    if (arr.length && arr[arr.length - 1].seq >= r.seq) continue;
    const grown = [...arr, r];
    next[r.machineId] = grown.length > HISTORY_CAP ? grown.slice(-HISTORY_CAP) : grown;
  }
  return next;
}

async function loadHistory() {
  const res = await api<{ tickMs: number; readings: Record<string, MachineReading[]> }>('/readings/recent?limit=300');
  useLive.setState((s) => {
    // Merge: server history first, then anything already received over the socket.
    const merged: Record<string, MachineReading[]> = {};
    for (const [id, list] of Object.entries(res.readings)) {
      const lastSeq = list.length ? list[list.length - 1].seq : 0;
      merged[id] = [...list, ...(s.history[id] ?? []).filter((r) => r.seq > lastSeq)].slice(-HISTORY_CAP);
    }
    return { history: merged, tickMs: res.tickMs };
  });
}

/**
 * Opens the realtime stream. Readings and machine states arrive every tick; the
 * site store's states are replaced from the same message so the 3D view and
 * dashboards always show the same authoritative state.
 */
export function connectLive(): () => void {
  let ws: WebSocket | null = null;
  let retry = 0;
  let closed = false;
  let timer: number | undefined;

  const open = () => {
    ws = new WebSocket(wsUrl());
    ws.onopen = () => {
      retry = 0;
      useLive.setState({ status: 'open' });
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data as string) as ServerMessage;
      if (msg.type === 'alerts') {
        useLive.setState({ alerts: { open: msg.open, critical: msg.critical, changedAt: msg.changedAt } });
        return;
      }
      if (msg.type === 'controls') {
        useLive.setState({ controlsChangedAt: msg.changedAt });
        return;
      }
      if (msg.type === 'limits') {
        void useLimits.getState().load();
        return;
      }
      const states = Object.fromEntries(msg.states.map((s) => [s.id, s]));
      useSite.setState({ states, connection: 'online', lastSync: new Date().toISOString() });
      const health = Object.fromEntries((msg.health ?? []).map((h) => [h.machineId, h]));
      if (msg.type === 'hello') {
        useLive.setState({
          tickMs: msg.tickMs,
          latest: Object.fromEntries(msg.latest.map((r) => [r.machineId, r])),
          health,
          lastMessageAt: Date.now(),
        });
        void loadHistory().catch(() => undefined);
        void loadAlertSummary().catch(() => undefined);
      } else if (msg.readings.length) {
        useLive.setState((s) => ({
          health,
          latest: { ...s.latest, ...Object.fromEntries(msg.readings.map((r) => [r.machineId, r])) },
          history: append(s.history, msg.readings),
          lastMessageAt: Date.now(),
        }));
      }
    };
    ws.onclose = () => {
      if (closed) return;
      useLive.setState({ status: 'reconnecting' });
      useSite.setState({ connection: 'offline' });
      const delay = Math.min(10000, 1000 * 2 ** retry++);
      timer = window.setTimeout(open, delay);
    };
  };
  open();
  return () => {
    closed = true;
    window.clearTimeout(timer);
    ws?.close();
  };
}
