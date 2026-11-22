// Every ship class: spawns, accelerates, turns, and every weapon in its loadout fires (ammo is consumed server-side).
process.env.DB_PATH = '/tmp/wc-ships.db';
import fs from 'node:fs';
for (const f of ['/tmp/wc-ships.db', '/tmp/wc-ships.db-wal', '/tmp/wc-ships.db-shm']) fs.rmSync(f, { force: true });
const { Room, DT } = await import('../server/game.js'); const DB = await import('../server/db.js'); const { SHIPS, WEAPONS } = await import('../shared/data.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const hub = { atWar: () => false, reward: () => {}, broadcastRoom: () => {}, notifyAch: () => {}, onPvpKill: () => {}, send: () => {}, territoryOwner: () => 0, setTerritoryOwner() {}, allianceName: () => '?' };
const pid = DB.createPlayer('tester', 'secret1');
for (const def of SHIPS) {
  const room = new Room('t', 'T', hub); const c = { p: { id: pid, level: 30 }, ws: { readyState: 3 }, send() {}, deaths: 0 };
  const me = room.spawnShip({ defId: def.id, kind: 'player', team: 'player', name: 'tester', pid, level: 30, x: 0, z: 0, hdg: 0 }); c.ship = me; room.clients.set(pid, c);
  for (const [id, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(id); // clear ambient traffic so a ram can't kill the test ship
  me.hp = me.mhp = 1e7; // immortal: ambient traffic respawns and could ram a small hull mid-test
  me.inp = { thr: 1, rud: 0 }; for (let i = 0; i < 12 / DT; i++) room.tick();
  const spd = me.s.spd || 0, moved = Math.hypot(me.s.x, me.s.z);
  ok(me.alive && moved > 40 && (Math.abs(spd) > 6 || moved > 400), `${def.id}: alive, moves (${Math.round(moved)} m in 12 s, ${Math.abs(spd).toFixed(1)} m/s)`);
  me.inp = { thr: 0, rud: 1 }; const h0 = me.s.hdg; for (let i = 0; i < 4 / DT; i++) room.tick(); ok(Math.abs(me.s.hdg - h0) > 0.05, `${def.id}: turns`);
  me.inp = { thr: 0, rud: 0 }; const bad = []; let manual = 0;
  const t = room.spawnAI('pirate_frigate', 'pirate', me.s.x + Math.sin(me.s.hdg) * 700, me.s.z - Math.cos(me.s.hdg) * 700, { aiLevel: 0.2 }); t.ai.scan = 1e9; t.inp = { thr: 0, rud: 0 }; me.lock = t.id;
  me.weapons.forEach((w, i) => { if (WEAPONS[w.id].auto) return; manual++; const a0 = w.ammo; const r = room.fireWeapon(me, i, [t.s.x, t.s.z]); if (!r || !(w.ammo < a0)) bad.push(w.id + `[r=${r} ammo=${w.ammo} ready=${(w.ready - room.time).toFixed(1)} hp=${Math.round(me.hp)} alive=${me.alive} wc=${me.comps.weapons} depth=${me.s.depth}]`); });
  ok(bad.length === 0 && manual > 0, `${def.id}: ${manual} manual weapons fire, ammo consumed${bad.length ? ' — NOT FIRING: ' + bad.join(',') : ''}`);
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
