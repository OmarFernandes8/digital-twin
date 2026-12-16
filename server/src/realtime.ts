import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { ServerMessage } from '@dt/shared';
import { getStates, onStateChange } from './machines/stateStore';
import type { Simulator } from './simulation/engine';
import { liveAnalysis } from './analysis/live';
import { alertEngine } from './alerts/engine';
import { onControlsChange } from './controls/service';
import { onLimitsChange } from './limits';

/**
 * Pushes readings and machine states to every connected browser over /ws.
 * The stream carries only public demonstration data; anything sensitive stays on REST routes
 * that check permissions.
 */
export function attachRealtime(server: Server, sim: Simulator): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  const alive = new WeakMap<WebSocket, boolean>();

  const send = (ws: WebSocket, msg: ServerMessage) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  };
  const broadcast = (msg: ServerMessage) => {
    const data = JSON.stringify(msg);
    for (const ws of wss.clients) if (ws.readyState === WebSocket.OPEN) ws.send(data);
  };

  wss.on('connection', (ws) => {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    ws.on('message', () => {
      // Clients do not send commands over this channel.
    });
    send(ws, { type: 'hello', tickMs: sim.tickMs, states: getStates(), latest: sim.allLatest(), health: liveAnalysis.all() });
  });

  sim.onTick((readings) => broadcast({ type: 'tick', readings, states: getStates(), health: liveAnalysis.all() }));
  onStateChange(() => broadcast({ type: 'tick', readings: [], states: getStates(), health: liveAnalysis.all() }));

  // Alert counts only; the alerts themselves are on the permission-checked REST routes.
  alertEngine.onChange((c) => broadcast({ type: 'alerts', open: c.open, critical: c.critical, changedAt: new Date().toISOString() }));

  // A change signal only; requests are fetched from the permission-checked REST routes.
  onControlsChange(() => broadcast({ type: 'controls', changedAt: new Date().toISOString() }));

  // Expert limits changed: every client refetches them.
  onLimitsChange(() => broadcast({ type: 'limits', changedAt: new Date().toISOString() }));

  // Drop connections that stop answering pings.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, 30000);
  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}
