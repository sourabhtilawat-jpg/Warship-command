// Sea monsters: every monster spawns from its def, hunts a nearby captain and damages it; the natural spawner keeps one afloat.
import fs from 'node:fs';
process.env.DB_PATH = '/tmp/wc-mon.db';
for (const f of ['/tmp/wc-mon.db', '/tmp/wc-mon.db-wal', '/tmp/wc-mon.db-shm']) fs.rmSync(f, { force: true });
const { Hub } = await import('../server/hub.js'); const DB = await import('../server/db.js'); const { AI_DEFS } = await import('../shared/ai_defs.js'); const { DT: TICK } = await import('../server/game.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const monsters = Object.values(AI_DEFS).filter((d) => d.monster); ok(monsters.length === 5, '5 monsters defined');
for (const d of monsters) {
  const hub = new Hub(); const room = [...hub.rooms.values()][0]; for (const [id, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(id);
  const pid = DB.createPlayer('cap_' + d.id, 'secret1'); const c = { p: { id: pid, username: 'cap', level: 10 }, ws: { readyState: 3 }, send() {}, deaths: 0, blocked: new Set(), calls: new Set(), room };
  const me = room.spawnShip({ defId: 'dreadnought', kind: 'player', team: 'player', name: 'cap', pid, level: 10, x: -6000, z: 6000, hdg: 0 }); c.ship = me; room.clients.set(pid, c); me.hp = me.mhp = 1e6;
  const m = room.spawnAI(d.id, 'boss', -6000, 5000, { patrolR: 600, aiLevel: 0.9 });
  ok(m.alive && m.def.monster, `${d.name} spawns`); ok(m.weapons.length >= 2 && m.weapons.every((w) => w.ammo > 0), `${d.name} has weapons`);
  const hp0 = me.hp; for (let i = 0; i < 60 / TICK; i++) room.tick();
  ok(me.hp < hp0, `${d.name} damaged a captain within 60 s (${Math.round(hp0 - me.hp)} dmg)`);
}
const hub = new Hub(); hub.party = true; const room = [...hub.rooms.values()][0]; for (const [id, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(id);
const pid = DB.createPlayer('spawner', 'secret1'); const c = { p: { id: pid, username: 's', level: 5 }, ws: { readyState: 3 }, send() {}, deaths: 0, blocked: new Set(), calls: new Set(), room };
c.ship = room.spawnShip({ defId: 'hornet', kind: 'player', team: 'player', name: 's', pid, level: 5, x: 0, z: 2200, hdg: 0 }); c.ship.hp = c.ship.mhp = 1e7; room.clients.set(pid, c); room.monsterT = 0.5;
for (let i = 0; i < 12 / TICK; i++) room.tick(); ok([...room.ships.values()].some((s) => s.def.monster), 'natural spawner raises a monster');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
