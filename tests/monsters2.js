// Monsters attack with their bodies and breath rays only: no shells, no missiles.
import fs from 'node:fs';
process.env.DB_PATH = '/tmp/wc-m2.db'; for (const f of ['/tmp/wc-m2.db', '/tmp/wc-m2.db-wal', '/tmp/wc-m2.db-shm']) fs.rmSync(f, { force: true });
const { Hub } = await import('../server/hub.js'); const DB = await import('../server/db.js'); const { DT } = await import('../server/game.js'); const { WEAPONS } = await import('../shared/data.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
ok(WEAPONS.ink_bolt.kind === 'beam' && WEAPONS.tentacle.kind === 'melee', 'monster weapons are a breath ray and a body strike');
for (const id of ['sea_serpent', 'kraken', 'titan_crab']) {
  const hub = new Hub(); const room = [...hub.rooms.values()][0]; for (const [i, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(i);
  const pid = DB.createPlayer('m2' + id, 'secret1'); const c = { p: { id: pid, username: 'm2' + id, level: 30, xp: 0, gold: 0 }, ws: { readyState: 1, send() {} }, send() {}, deaths: 0, blocked: new Set(), calls: 0 };
  c.ship = room.spawnShip({ defId: 'dreadnought', kind: 'player', team: 'player', name: 'm2', pid, level: 30, x: 0, z: 2200, hdg: 0 }); c.ship.hp = c.ship.mhp = 1e8; room.clients.set(pid, c);
  const m = room.spawnAI(id, 'boss', 0, 2200 - 1300, { patrolR: 100 }); const kinds = new Set(); let shells = 0, dmg0 = 0;
  for (let i = 0; i < 70 / DT; i++) { room.tick(); if (i === 1) dmg0 = c.ship.hp; for (const e of room.events) kinds.add(e.k); for (const p of room.projs.values()) if (p.owner === m.id) shells++; room.events.length = 0; }
  ok(shells === 0, `${id}: fired no projectiles`); ok(kinds.has('beam') || kinds.has('melee'), `${id}: used ${[...kinds].filter((k) => k === 'beam' || k === 'melee').join('+') || 'nothing'}`);
  ok(dmg0 - c.ship.hp > 300, `${id}: hurt the captain for ${Math.round(dmg0 - c.ship.hp)}`);
  if (id === 'sea_serpent') ok(kinds.has('melee'), 'sea serpent closes in for body strikes');
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
