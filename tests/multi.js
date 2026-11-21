// Room-code multiplayer: captains see each other across the map, can fight (party PvP), voice proximity covers the party radius.
import fs from 'node:fs';
process.env.DB_PATH = '/tmp/wc-multi.db';
for (const f of ['/tmp/wc-multi.db', '/tmp/wc-multi.db-wal', '/tmp/wc-multi.db-shm']) fs.rmSync(f, { force: true });
const { Hub } = await import('../server/hub.js'); const DB = await import('../server/db.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const hub = new Hub(); hub.party = true;
const room = [...hub.rooms.values()][0]; for (const [id, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(id);
const mk = (name, x, z) => { const pid = DB.createPlayer(name, 'secret1'); const c = { p: { id: pid, username: name, level: 1 }, ws: { readyState: 3 }, send() {}, deaths: 0, blocked: new Set(), calls: new Set(), room }; hub.byPid.set(pid, c);
  const sh = room.spawnShip({ defId: 'hornet', kind: 'player', team: 'player', name, pid, level: 1, x, z, hdg: 0 }); c.ship = sh; room.clients.set(pid, c); return c; };
const a = mk('host', 3000, 3000), b = mk('friend', 3000, -5000);   // 8 km apart: far beyond radar
room.tick();
const vis = room.computeVisibility(); ok(vis.get(a).has(b.ship.id), 'host sees friend 8 km away'); ok(vis.get(b).has(a.ship.id), 'friend sees host 8 km away');
ok(room.canDamage(a.ship, b.ship), 'party PvP: level-1 friends can damage each other');
hub.noPvp = true; ok(!room.canDamage(a.ship, b.ship), '/pvp off disables player damage'); hub.noPvp = false;
ok(hub.linked(a, b) === false, 'voice not linked at 8 km'); b.ship.s.z = -1500; ok(hub.linked(a, b), 'voice linked at 4.5 km in party mode (was 900 m)');
hub.party = false; ok(!room.canDamage(a.ship, b.ship), 'normal servers keep beginner protection'); 
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
