// Monster visibility on the radar feed + monster-hunt missions + guidance waypoints for every mission kind.
import fs from 'node:fs';
process.env.DB_PATH = '/tmp/wc-m2.db';
for (const f of ['/tmp/wc-m2.db', '/tmp/wc-m2.db-wal', '/tmp/wc-m2.db-shm']) fs.rmSync(f, { force: true });
const { Hub } = await import('../server/hub.js'); const DB = await import('../server/db.js'); const { DT: TICK } = await import('../server/game.js'); const { MISSIONS } = await import('../shared/data.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const mk = (name) => { const hub = new Hub(); const room = [...hub.rooms.values()][0]; for (const [id, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(id);
  const pid = DB.createPlayer(name, 'secret1'); const sent = []; const c = { p: { id: pid, username: name, level: 30, xp: 0, gold: 0 }, ws: { readyState: 1, send: (d) => sent.push(d) }, send() {}, deaths: 0, blocked: new Set(), calls: new Set(), room };
  c.ship = room.spawnShip({ defId: 'dreadnought', kind: 'player', team: 'player', name, pid, level: 30, x: 0, z: 2200, hdg: 0 }); c.ship.hp = c.ship.mhp = 1e8; room.clients.set(pid, c); return { hub, room, c }; };
{ // monster 9 km away (beyond any radar) is still in the visibility map
  const { room, c } = mk('vis'); const m = room.spawnAI('kraken', 'boss', 0, 2200 - 9000, { patrolR: 200 });
  const vis = room.computeVisibility().get(c); ok(vis.get(m.id) === 2, 'kraken 9 km away is on the contact list (level 2)');
}
for (const mid of ['mon1', 'mon2', 'mon3', 'mon4']) {
  const { room, c } = mk('h' + mid); const r = room.missions.start(c, mid); ok(r.ok, `${mid} starts (${r.err || ''})`);
  const mm = room.missions.active.get(c.p.id); const b = room.ships.get(mm?.data.bossId);
  ok(b && b.def.monster && b.alive, `${mid}: monster spawned (${b?.defId})`);
  const d = b ? Math.hypot(b.s.x - c.ship.s.x, b.s.z - c.ship.s.z) : 0; ok(d > 2000 && d < 3600, `${mid}: monster ${Math.round(d)} m away`);
  const h = room.missions.hud(c); ok(h && h.wps.length === 1 && !h.wps[0][2], `${mid}: HUD has a live waypoint`);
  for (let i = 0; i < 4 / TICK; i++) room.tick(); const h2 = room.missions.hud(c); ok(Math.abs(h2.wps[0][0] - Math.round(b.s.x)) < 5, `${mid}: waypoint tracks the monster`);
  room.applyDamage(b, c.ship, 1e9, 'kinetic', 9999, { x: b.s.x, y: 3, z: b.s.z }); room.tick(); room.tick(); ok(!room.missions.active.has(c.p.id) || room.missions.active.get(c.p.id).status !== 'active', `${mid}: sinking the monster completes it`);
}
{ // every mission kind gives the player something to follow on the HUD (survival is "stay alive" by design)
  let missing = [];
  for (const def of MISSIONS) { if (def.kind === 'survival') continue; if (def.needsShip || def.needsSub || def.needsAlliance) continue; const { room, c } = mk('g' + def.id); room.missions.start(c, def.id); const h = room.missions.hud(c); if (!h || !h.wps.some((w) => !w[2])) missing.push(def.id); }
  ok(!missing.length, 'every startable mission has a waypoint' + (missing.length ? ' missing: ' + missing.join(',') : ''));
}
{ const { room, c } = mk('bonus'); room.missions.start(c, 'pirates1'); const mm = room.missions.active.get(c.p.id); mm.progress = mm.total; room.tick(); ok(!room.missions.active.has(c.p.id), 'pirates1 finishes when kills reached (speed bonus path runs without error)'); }
{ const { room, c } = mk('streak'); const g0 = []; c.p.gold = 0; for (let i = 0; i < 3; i++) { const e = room.spawnAI('pirate_skiff', 'pirate', 300 + i * 40, 2200 - 400, { patrolR: 100 }); room.applyDamage(e, c.ship, 1e9, 'kinetic', 9999, { x: e.s.x, y: 3, z: e.s.z }); room.tick(); } ok(c.streak === 3, 'kill streak counts 3 chained kills (streak=' + c.streak + ')'); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
