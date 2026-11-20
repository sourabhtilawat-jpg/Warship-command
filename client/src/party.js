// Room-code play without any server: one device HOSTS (the whole game server runs in its browser tab), friends JOIN with a short code.
// Transport = PeerJS data channels (WebRTC). Only the free PeerJS broker is used to introduce peers; gameplay traffic is peer-to-peer.
import Peer from 'peerjs';
import { Transport, Net } from './net.js';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', PREFIX = 'wcparty-';
const newCode = () => Array.from({ length: 5 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
function peerOpts() {
  const b = new URLSearchParams(location.search).get('broker'); const o = { debug: 0, config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:global.stun.twilio.com:3478'] }] } };
  if (b) { const [host, port] = b.split(':'); Object.assign(o, { host, port: +port || 9000, path: '/', secure: false }); }
  return o;
}
export const Party = { role: null, code: '', peer: null, players: 0 };

export async function hostParty() {
  if (!__PARTY__) throw new Error('Hosting is only available in the room-code build');
  const { startHost } = await import('./party_host.js'); // only present in the party build
  for (let tries = 0; tries < 6; tries++) {
    const code = newCode();
    try {
      const peer = await new Promise((res, rej) => { const p = new Peer(PREFIX + code, peerOpts()); p.on('open', () => res(p)); p.on('error', (e) => { p.destroy(); rej(e); }); });
      Party.role = 'host'; Party.code = code; Party.peer = peer; Party.discord = (document.getElementById('pg-dc')?.value || localStorage.getItem('wc_discord') || '').trim(); if (Party.discord) localStorage.setItem('wc_discord', Party.discord); await startHost(peer, Party); try { navigator.wakeLock?.request('screen'); } catch {}
      return code;
    } catch (e) { if (e.type !== 'unavailable-id') throw new Error(e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' ? 'Could not reach the room-code service. Check your internet.' : e.message || String(e)); }
  }
  throw new Error('Could not create a room, try again');
}

export async function soloParty() {
  if (!__PARTY__) throw new Error('Single-player is only available in the room-code build');
  const { startHost } = await import('./party_host.js'); Party.role = 'solo'; Party.code = 'SOLO'; Party.discord = localStorage.getItem('wc_discord') || ''; await startHost(null, Party); return 'SOLO';
}

export function joinParty(code) {
  code = String(code || '').trim().toUpperCase();
  return new Promise((resolve, reject) => {
    const peer = new Peer(undefined, peerOpts()); let conn, opened = false, id = 0; const pend = new Map(); let ws = null;
    const fail = (m) => { if (!opened) { try { peer.destroy(); } catch {} reject(new Error(m)); } };
    const timer = setTimeout(() => fail('Room not found or host unreachable. Check the code and that the host is online.'), 20000);
    peer.on('error', (e) => fail(e.type === 'peer-unavailable' ? 'No room with that code' : 'Connection error: ' + (e.type || e.message)));
    peer.on('open', () => {
      conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      conn.on('open', () => {
        opened = true; clearTimeout(timer); Party.role = 'guest'; Party.code = code; Party.peer = peer;
        Transport.mode = 'party';
        Transport.rpc = (method, path, body, headers) => new Promise((res, rej) => { if (!conn.open) return rej(new Error('Disconnected from host')); const i = ++id; const t = setTimeout(() => { pend.delete(i); rej(new Error('Host did not respond')); }, 12000); pend.set(i, (r) => { clearTimeout(t); res(r); }); conn.send({ a: 'rpc', i, m: method, p: path, b: body, h: headers }); });
        Transport.openWs = () => {
          const w = { readyState: 0, onopen: null, onmessage: null, onclose: null, send: (s) => conn.open && conn.send({ a: 'ws', d: s }), close: (code = 1000) => { if (w.readyState > 1) return; w.readyState = 3; try { conn.send({ a: 'wsclose' }); } catch {} w.onclose?.({ code }); } };
          ws = w;
          setTimeout(() => { if (!conn.open) { w.readyState = 3; return w.onclose?.({ code: 4003 }); } conn.send({ a: 'open' }); w.readyState = 1; w.onopen?.(); }, 0);
          return w;
        };
        resolve(code);
      });
      conn.on('data', (m) => { if (m.a === 'rpc') { pend.get(m.i)?.({ status: m.s, json: m.j }); pend.delete(m.i); } else if (m.a === 'ws') ws?.onmessage?.({ data: m.d }); else if (m.a === 'wsclose' && ws) { const w = ws; w.readyState = 3; w.onclose?.({ code: m.c || 1000 }); } });
      conn.on('close', () => { for (const f of pend.values()) f({ status: 503, json: { error: 'Host left the game' } }); pend.clear(); if (ws && ws.readyState < 2) { ws.readyState = 3; ws.onclose?.({ code: 4003 }); } window.dispatchEvent(new CustomEvent('party-closed')); });
    });
  });
}

// ---- gate screen shown before login in the party build
export function partyGate(toast) {
  return new Promise((resolve) => {
    const d = document.createElement('div'); d.className = 'screen';
    d.innerHTML = `<div class="card" style="width:min(400px,92vw)"><div class="logo" style="font-size:26px;text-align:center">WARSHIP COMMAND</div><div class="tag" style="text-align:center;margin-bottom:14px">Play with friends — no server needed</div>
      <button class="pri" id="pg-solo" style="width:100%;margin-bottom:6px">SINGLE PLAYER (offline)</button><div class="hint" style="margin:0 0 14px">Play alone against AI fleets, pirates and bosses. No internet needed.</div>
      <button class="pri" id="pg-host" style="width:100%">HOST A GAME</button><div class="hint" style="margin:6px 0 14px">This device runs the match. Friends join with your 5-letter code. Keep this tab open.</div>
      <input id="pg-dc" placeholder="Discord voice invite link (optional, host)" style="margin-bottom:8px;font-size:13px">
      <input id="pg-code" placeholder="ROOM CODE" maxlength="5" style="text-transform:uppercase;text-align:center;letter-spacing:6px;font-size:20px;margin-bottom:8px"><button id="pg-join" style="width:100%">JOIN WITH CODE</button>
      <div id="pg-e" class="tr sm" style="min-height:20px;margin-top:8px"></div></div>`;
    document.getElementById('app')?.appendChild(d) || document.body.appendChild(d);
    const err = (m) => { d.querySelector('#pg-e').textContent = m; }; const busy = (b) => d.querySelectorAll('button').forEach((x) => (x.disabled = b));
    d.querySelector('#pg-solo').onclick = async () => { busy(true); err('Starting…'); try { await soloParty(); d.remove(); badge('SOLO', 'solo'); resolve(); } catch (e) { err(e.message); busy(false); } };
    d.querySelector('#pg-host').onclick = async () => { busy(true); err('Creating room…'); try { const c = await hostParty(); d.remove(); badge(c, true); resolve(); } catch (e) { err(e.message); busy(false); } };
    d.querySelector('#pg-join').onclick = async () => { busy(true); err('Connecting…'); try { const c = await joinParty(d.querySelector('#pg-code').value); d.remove(); badge(c, false); resolve(); } catch (e) { err(e.message); busy(false); } };
  });
}
function badge(code, host) {
  const b = document.createElement('div'); b.id = 'party-badge'; b.style.cssText = 'position:fixed;top:2px;left:50%;transform:translateX(-50%);z-index:60;background:#0b2233cc;border:1px solid #2a6a8a;border-radius:8px;padding:0 10px;font:700 11px Rajdhani,Arial;color:#cfe;letter-spacing:2px;cursor:pointer;pointer-events:auto';
  const solo = host === 'solo'; const upd = () => { b.textContent = solo ? 'SINGLE PLAYER' : (host ? 'HOSTING · CODE ' : 'ROOM ') + code + (host ? ` · ${Party.players} online` : ''); }; upd(); setInterval(upd, 1500);
  b.title = solo ? '' : 'Tap to copy an invite message (paste it in Discord)'; if (!solo) b.onclick = () => { navigator.clipboard?.writeText(`Join my Warship Command match! Open the game, tap JOIN WITH CODE and enter: ${code}`); b.textContent = 'INVITE COPIED'; };
  document.body.appendChild(b);
  addEventListener('party-closed', () => { b.textContent = 'HOST LEFT — reload to start again'; b.style.background = '#5a1111cc'; });
}
