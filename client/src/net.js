// REST + WebSocket client.
export const Net = { token: localStorage.getItem('wc_token') || '', ws: null, on: {}, open: false, ping: 0, retry: 0, wantWs: false };

// Transport: 'http' = normal server; 'party' = in-browser host / WebRTC room-code guest (see party.js)
export const Transport = { mode: 'http', rpc: null, openWs: null };

export async function api(path, body) {
  if (Transport.mode !== 'http') {
    const r = await Transport.rpc(body !== undefined ? 'POST' : 'GET', path, body, Net.token ? { authorization: 'Bearer ' + Net.token } : {});
    if (r.status >= 400) { const e = new Error(r.json?.error || 'Request failed (' + r.status + ')'); e.status = r.status; throw e; }
    return r.json || {};
  }
  const res = await fetch('/api' + path, { method: body !== undefined ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(Net.token ? { authorization: 'Bearer ' + Net.token } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await res.json(); } catch {}
  if (!res.ok) { const e = new Error(j.error || 'Request failed (' + res.status + ')'); e.status = res.status; throw e; }
  return j;
}
export function setToken(t) { Net.token = t; if (t) localStorage.setItem('wc_token', t); else localStorage.removeItem('wc_token'); }

export function connect() {
  Net.wantWs = true;
  if (Net.ws && (Net.ws.readyState === 0 || Net.ws.readyState === 1)) return;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = Transport.mode !== 'http' ? Transport.openWs() : new WebSocket(`${proto}://${location.host}/ws`); Net.ws = ws;
  ws.onopen = () => { Net.open = true; Net.retry = 0; ws.send(JSON.stringify({ t: 'auth', token: Net.token })); emit({ t: '_open' }); };
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t === 'pong') { Net.ping = Math.round(performance.now() - m.ts); return; } emit(m); };
  ws.onclose = (e) => { Net.open = false; emit({ t: '_close', code: e.code }); if (Net.wantWs && ![4001, 4003, 4004, 4005].includes(e.code) && Net.token) { Net.retry++; setTimeout(connect, Math.min(3000, 600 * Net.retry)); } };
  ws.onerror = () => {};
}
export function disconnect() { Net.wantWs = false; Net.ws?.close(); }
export function send(m) { if (Net.ws?.readyState === 1) Net.ws.send(JSON.stringify(m)); }
export function onMsg(type, fn) { (Net.on[type] ||= []).push(fn); }
function emit(m) { for (const fn of Net.on[m.t] || []) fn(m); for (const fn of Net.on['*'] || []) fn(m); }
setInterval(() => { if (Net.open) send({ t: 'ping', ts: performance.now() }); }, 2000);

// Discord voice: an invite link to a voice channel (set by the host/server operator, or personally in Settings). Opens Discord; no audio is faked in-game.
export const DISCORD_RE = /^https:\/\/(discord\.gg|discord\.com\/invite|discordapp\.com\/invite)\/[A-Za-z0-9-]{2,40}$/;
export const discordUrl = () => { const u = Net.discord || localStorage.getItem('wc_discord') || ''; return DISCORD_RE.test(u) ? u : ''; };
export function openDiscord() { const u = discordUrl(); if (u) window.open(u, '_blank', 'noopener'); return !!u; }
