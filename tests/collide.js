// Ship-to-ship collisions on the real server simulation.
process.env.DB_PATH = '/tmp/wc-collide.db'; import fs from 'node:fs';
for (const f of ['/tmp/wc-collide.db', '/tmp/wc-collide.db-wal', '/tmp/wc-collide.db-shm']) fs.rmSync(f, { force: true });
const { Room, DT } = await import('../server/game.js'); const DB = await import('../server/db.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const hub = { atWar: () => false, reward: () => {}, broadcastRoom: () => {}, notifyAch: () => {}, onPvpKill: () => {}, send: () => {}, territoryOwner: () => 0, setTerritoryOwner() {}, allianceName: () => '?' };
const pid = DB.createPlayer('tester', 'secret1');
function mk(defId, ai, dist, closeSpeed = true) {
  const room = new Room('t', 'T', hub); for (const [id, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(id);
  const c = { p: { id: pid, level: 30 }, ws: { readyState: 3 }, send() {}, deaths: 0 };
  const me = room.spawnShip({ defId, kind: 'player', team: 'player', name: 't', pid, level: 30, x: 5000, z: 5000, hdg: 0 }); c.ship = me; room.clients.set(pid, c);
  const t = room.spawnAI(ai, 'pirate', 5000, 5000 - dist, { aiLevel: 0.1 }); t.ai.scan = 1e9; t.ai.wp = [t.s.x, t.s.z]; t.inp = { thr: 0, rud: 0 }; t.s.hdg = Math.PI;
  return { room, me, t };
}
{ const { room, me, t } = mk('hornet', 'pirate_frigate', 160); me.inp = { thr: 1, rud: 0 }; const hp0 = me.hp, hp1 = t.hp; let rams = 0, minGap = 1e9; const ev0 = room.ev.bind(room); room.ev = (e) => { if (e.k === 'ram') rams++; ev0(e); };
  for (let i = 0; i < 12 / DT; i++) { room.tick(); minGap = Math.min(minGap, Math.hypot(me.s.x - t.s.x, me.s.z - t.s.z)); }
  ok(rams >= 1, `ramming a frigate produces a collision event (${rams}, minGap ${Math.round(minGap)})`); ok(me.hp < hp0, `small boat takes impact damage (${Math.round(hp0)} -> ${Math.round(me.hp)})`);
  ok(hp1 - t.hp < (hp0 - me.hp) * 0.5 + 1, 'the heavy frigate takes far less than the small boat');
  ok(minGap > 12, `hulls do not pass through each other (closest centres ${minGap.toFixed(0)} m)`); }
{ const { room, me, t } = mk('hornet', 'pirate_gunboat', 120); me.inp = { thr: 0, rud: 0 }; t.ai.scan = 1e9; t.inp = { thr: 0, rud: 0 }; me.s.spd = 5; const hp0 = me.hp; for (let i = 0; i < 12 / DT; i++) { room.tick(); room.events.length = 0; } ok(me.hp >= hp0 - 12, 'a gentle bump does almost no damage'); }
{ const { room, me, t } = mk('shadow', 'pirate_gunboat', 140); me.s.depth = 30; me.inp = { thr: 1, rud: 0, depthTarget: 30 }; me.s.hdg = 0; const hp0 = me.hp, hp1 = t.hp; let rams = 0; for (let i = 0; i < 10 / DT; i++) { room.tick(); rams += room.events.filter((e) => e.k === 'ram').length; room.events.length = 0; } ok(rams === 0 && me.hp === hp0 && t.hp === hp1, 'a submerged submarine passes under a surface ship'); }
{ const { pushOut } = await import('../shared/collide.js'); const def = { len: 100, beam: 16 }, S = { x: 0, z: 0, hdg: 0, spd: 12, depth: 0 }, o = { x: 6, z: -20, h: Math.PI / 2, d: 0, def: { len: 100, beam: 16 } };
  const n = pushOut(S, def, [o]); ok(n === 1 && Math.hypot(S.x - o.x, S.z - o.z) > 8, `client prediction pushes an overlapping hull out (${n} contact, centres ${Math.hypot(S.x - o.x, S.z - o.z).toFixed(1)} m)`);
  const sub = { x: 0, z: 0, hdg: 0, spd: 5, depth: 30 }; ok(pushOut(sub, def, [o]) === 0, 'prediction lets a submerged sub pass under'); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
