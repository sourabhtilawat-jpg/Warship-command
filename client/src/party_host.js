// Runs the real game server (hub, rooms, AI, missions, economy, SQL) inside this browser tab and serves guests over WebRTC.
import '../../party/shims/node-env.js';
import { Hub } from '../../server/hub.js';
import { makeApi } from '../../server/api.js';
import * as DB from '../../server/db.js';
import { Transport } from './net.js';

export async function startHost(peer, Party) {
  if (Party.discord) globalThis.__penv.DISCORD_INVITE = Party.discord;
  const hub = new Hub(); hub.party = true; DB.setPartyOpen(true); const router = makeApi(hub); globalThis.__wcHub = hub;
  const mkSrv = (send, onClose) => { // server-side WebSocket-like object handed to Hub.onConnect
    const h = {}; let closed = false;
    const s = { readyState: 1, on(ev, fn) { h[ev] = fn; }, send(d) { if (!closed) send({ a: 'ws', d }); }, close(code = 1000) { if (closed) return; closed = true; s.readyState = 3; onClose(code); h.close?.(); }, _msg(d) { if (!closed) h.message?.(d); }, _gone() { if (!closed) { closed = true; s.readyState = 3; h.close?.(); } } };
    return s;
  };
  // ----- the host's own client talks to the hub locally
  Transport.mode = 'party';
  Transport.rpc = async (method, path, body, headers) => router.handle({ method, path, body, headers, ip: 'host' });
  Transport.openWs = () => {
    const c = { readyState: 0, onopen: null, onmessage: null, onclose: null, send: (d) => srv._msg(d), close: (code = 1000) => { if (c.readyState > 1) return; c.readyState = 3; c.onclose?.({ code }); srv._gone(); } };
    const srv = mkSrv((m) => queueMicrotask(() => c.onmessage?.({ data: m.d })), (code) => { c.readyState = 3; queueMicrotask(() => c.onclose?.({ code })); });
    hub.onConnect(srv, 'host'); setTimeout(() => { c.readyState = 1; c.onopen?.(); }, 0); return c;
  };
  if (!peer) { Party.players = 1; return; } // single-player: no peer connections at all
  // ----- guests
  const conns = new Set(); const upd = () => { Party.players = conns.size + 1; };
  peer.on('connection', (conn) => {
    let srv = null; const id = conn.peer; conns.add(conn); upd();
    conn.on('data', async (m) => {
      if (!m || typeof m !== 'object') return;
      if (m.a === 'rpc') { let r; try { r = await router.handle({ method: m.m === 'POST' ? 'POST' : 'GET', path: String(m.p || ''), body: m.b, headers: m.h || {}, ip: id }); } catch (e) { r = { status: 500, json: { error: e.message } }; } conn.send({ a: 'rpc', i: m.i, s: r.status, j: r.json }); }
      else if (m.a === 'open') { srv?._gone(); srv = mkSrv((x) => conn.open && conn.send(x), (code) => conn.open && conn.send({ a: 'wsclose', c: code })); hub.onConnect(srv, id); }
      else if (m.a === 'ws') srv?._msg(String(m.d));
      else if (m.a === 'wsclose') { srv?._gone(); srv = null; }
    });
    const gone = () => { conns.delete(conn); upd(); srv?._gone(); srv = null; };
    conn.on('close', gone); conn.on('error', gone);
  });
  peer.on('disconnected', () => { try { peer.reconnect(); } catch {} });
  upd();
}
