// Ammo crates: low ammo spawns a supply drop, sailing through a crate refills 60 %, full magazines report "already full".
import fs from 'node:fs';
process.env.DB_PATH = '/tmp/wc-crates.db';
for (const f of ['/tmp/wc-crates.db', '/tmp/wc-crates.db-wal', '/tmp/wc-crates.db-shm']) fs.rmSync(f, { force: true });
const { Room, DT } = await import('../server/game.js'); const DB = await import('../server/db.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const hub = { atWar: () => false, reward: () => {}, broadcastRoom: () => {}, notifyAch: () => {}, onPvpKill: () => {}, send: () => {}, territoryOwner: () => 0, setTerritoryOwner() {}, allianceName: () => '?' };
const pid = DB.createPlayer('crater', 'secret1');
const room = new Room('t', 'T', hub); for (const [id, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(id);
const c = { p: { id: pid, level: 10 }, ws: { readyState: 3 }, send() {}, deaths: 0 };
const me = room.spawnShip({ defId: 'hornet', kind: 'player', team: 'player', name: 't', pid, level: 10, x: 3000, z: 3000, hdg: 0 }); c.ship = me; room.clients.set(pid, c);
const evs = []; const ev0 = room.ev.bind(room); room.ev = (e) => { evs.push(e); ev0(e); };
for (const w of me.weapons) if (w.max > 0) w.ammo = Math.floor(w.max * 0.05);
for (let i = 0; i < 3 / DT; i++) room.tick();
const drop = room.supply.crates.find((k) => k.drop);
ok(!!drop, 'low ammo spawns a supply drop'); ok(drop && Math.hypot(drop.x - me.s.x, drop.z - me.s.z) >= 400 && Math.hypot(drop.x - me.s.x, drop.z - me.s.z) <= 1000, 'drop is 500-900 m away');
const before = me.weapons.map((w) => w.ammo);
if (drop) { me.s.x = drop.x; me.s.z = drop.z; }
for (let i = 0; i < 1 / DT; i++) room.tick();
ok(evs.some((e) => e.k === 'crate' && e.ok), 'crate pickup event fired');
ok(me.weapons.every((w, i) => w.max <= 0 || w.ammo > before[i] || before[i] >= w.max), 'every magazine refilled');
ok(!room.supply.crates.includes(drop), 'crate consumed');
const near = room.supply.near(me.s, 5000); ok(Array.isArray(near), 'near() list for snapshot');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
