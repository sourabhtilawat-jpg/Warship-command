// Monsters attack with their bodies and breath rays only: no shells, no missiles.
import fs from 'node:fs';
process.env.DB_PATH = '/tmp/wc-m2.db'; for (const f of ['/tmp/wc-m2.db', '/tmp/wc-m2.db-wal', '/tmp/wc-m2.db-shm']) fs.rmSync(f, { force: true });
const { Hub } = await import('../server/hub.js'); const DB = await import('../server/db.js'); const { DT } = await import('../server/game.js'); const { WEAPONS } = await import('../shared/data.js'); const { ISLANDS, WORLD } = await import('../shared/world.js');
// open water: a spot with no island within 3.5 km
let OX = 0, OZ = 0; for (let x = -WORLD.half + 3000; x < WORLD.half - 3000; x += 1000) for (let z = -WORLD.half + 3000; z < WORLD.half - 3000; z += 1000) { if (!ISLANDS.some((i) => Math.hypot(i.x - x, i.z - z) < i.r + 3500)) { OX = x; OZ = z; x = 1e9; break; } }
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
ok(WEAPONS.ink_bolt.kind === 'beam' && WEAPONS.tentacle.kind === 'melee', 'monster weapons are a breath ray and a body strike');
for (const id of ['sea_serpent', 'kraken', 'titan_crab']) {
  const hub = new Hub(); const room = [...hub.rooms.values()][0]; for (const [i, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(i);
  const pid = DB.createPlayer('m2' + id, 'secret1'); const c = { p: { id: pid, username: 'm2' + id, level: 30, xp: 0, gold: 0 }, ws: { readyState: 1, send() {} }, send() {}, deaths: 0, blocked: new Set(), calls: 0 };
  c.ship = room.spawnShip({ defId: 'dreadnought', kind: 'player', team: 'player', name: 'm2', pid, level: 30, x: OX, z: OZ, hdg: 0 }); c.ship.hp = c.ship.mhp = 1e6; room.clients.set(pid, c);
  const m = room.spawnAI(id, 'boss', OX, OZ - 1300, { patrolR: 100 }); const kinds = new Set(); let shells = 0, dmg0 = 0;
  for (let i = 0; i < 160 / DT; i++) { room.tick(); if (i === 1) dmg0 = c.ship.hp; for (const e of room.events) kinds.add(e.k); for (const p of room.projs.values()) if (p.owner === m.id) shells++; room.events.length = 0; }
  ok(shells === 0, `${id}: fired no projectiles`); ok(kinds.has('beam') || kinds.has('melee'), `${id}: used ${[...kinds].filter((k) => k === 'beam' || k === 'melee').join('+') || 'nothing'}`);
  ok(dmg0 - c.ship.hp > 300, `${id}: hurt the captain for ${Math.round(dmg0 - c.ship.hp)}`);
  if (id === 'sea_serpent') ok(kinds.has('melee'), 'sea serpent closes in for body strikes');
}
const IS = ISLANDS.filter((i) => !['berg', 'oil'].includes(i.kind) && Math.abs(i.x) < 4000 && Math.abs(i.z) < 4000 && i.r >= 150).sort((a, b) => b.r - a.r)[0]; console.log('  island', IS.id || IS.kind, Math.round(IS.x), Math.round(IS.z), 'r', IS.r);
// a captain hiding behind an island: the monster must go round it and still reach her
{ const hub = new Hub(); const room = [...hub.rooms.values()][0]; for (const [i, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(i);
  const pid = DB.createPlayer('m2isl', 'secret1'); const c = { p: { id: pid, username: 'm2isl', level: 30, xp: 0, gold: 0 }, ws: { readyState: 1, send() {} }, send() {}, deaths: 0, blocked: new Set(), calls: 0 };
  c.ship = room.spawnShip({ defId: 'dreadnought', kind: 'player', team: 'player', name: 'm2', pid, level: 30, x: IS.x + IS.r * 1.6, z: IS.z, hdg: 0 }); c.ship.hp = c.ship.mhp = 1e6; room.clients.set(pid, c);
  const m = room.spawnAI('sea_serpent', 'boss', IS.x - IS.r * 3, IS.z, { patrolR: 100 }); let best = 1e9, melee = false; for (let i = 0; i < 200 / DT; i++) { room.tick(); for (const [k, sh] of [...room.ships]) if (sh.kind === 'ai' && sh !== m) room.ships.delete(k); best = Math.min(best, Math.hypot(m.s.x - c.ship.s.x, m.s.z - c.ship.s.z)); for (const e of room.events) if (e.k === 'melee') melee = true; room.events.length = 0; }
  ok(best < m.def.len * 0.9 || melee, `monster gets round an island to its target (closest ${Math.round(best)} m, struck: ${melee})`); }
// a submarine at 30 m is hunted and hurt by the ray
{ const hub = new Hub(); const room = [...hub.rooms.values()][0]; for (const [i, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(i);
  const pid = DB.createPlayer('m2sub', 'secret1'); const c = { p: { id: pid, username: 'm2sub', level: 30, xp: 0, gold: 0 }, ws: { readyState: 1, send() {} }, send() {}, deaths: 0, blocked: new Set(), calls: 0 };
  c.ship = room.spawnShip({ defId: 'shadow', kind: 'player', team: 'player', name: 'sub', pid, level: 30, x: OX, z: OZ, hdg: 0 }); c.ship.hp = c.ship.mhp = 1e6; c.ship.inp.depthTarget = 30; room.clients.set(pid, c);
  const m = room.spawnAI('sea_serpent', 'boss', OX, OZ - 900, { patrolR: 100 }); let h0 = 0, dmg = false; for (let i = 0; i < 120 / DT; i++) { room.tick(); if (i === 2) h0 = c.ship.hp; }
  ok(c.ship.s.depth > 8 && h0 - c.ship.hp > 100, `submerged sub (${Math.round(c.ship.s.depth)} m) is hunted and hurt: -${Math.round(h0 - c.ship.hp)} hp`); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
