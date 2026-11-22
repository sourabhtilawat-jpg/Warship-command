// Balance + behaviour: faster ships, monsters killable, missiles hurt, instant refill, more weapons, no ambient pirates in missions.
import fs from 'node:fs';
process.env.DB_PATH = '/tmp/wc-c2.db';
for (const f of ['/tmp/wc-c2.db', '/tmp/wc-c2.db-wal', '/tmp/wc-c2.db-shm']) fs.rmSync(f, { force: true });
const { Hub } = await import('../server/hub.js'); const DB = await import('../server/db.js'); const { DT: TICK } = await import('../server/game.js');
const { SHIPS, WEAPONS } = await import('../shared/data.js'); const { speedMul } = await import('../shared/physics.js'); const { AI_DEFS } = await import('../shared/ai_defs.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const mk = (name, ship = 'dreadnought') => { const hub = new Hub(); const room = [...hub.rooms.values()][0]; for (const [id, sh] of [...room.ships]) if (sh.kind === 'ai') room.ships.delete(id);
  const pid = DB.createPlayer(name, 'secret1'); const c = { p: { id: pid, username: name, level: 30, xp: 0, gold: 0 }, ws: { readyState: 1, send() {} }, send() {}, deaths: 0, blocked: new Set(), calls: new Set(), room };
  c.ship = room.spawnShip({ defId: ship, kind: 'player', team: 'player', name, pid, level: 30, x: 0, z: 2200, hdg: 0 }); c.ship.hp = c.ship.mhp = 1e8; room.clients.set(pid, c); return { hub, room, c }; };
// speed
for (const s of SHIPS) { const kn = s.speed * speedMul(s) * 1.944; if (s.len > 250 && kn < 130) ok(false, `${s.id} top speed ${Math.round(kn)} kn too slow`); }
ok(true, 'all big ships have >= 130 kn top speed');
{ const { room, c } = mk('acc', 'poseidon'); c.ship.inp.thr = 1; for (let i = 0; i < 8 / TICK; i++) room.tick(); ok(c.ship.s.spd > 25, `poseidon reaches ${Math.round(c.ship.s.spd * 1.944)} kn within 8 s`); }
// weapons
for (const s of SHIPS) { const surf = !(s.cat === 'F' || s.design?.sub); if (surf && s.id !== 'mercy') { const L = s.loadout.map((x) => x[0]); if (!L.some((w) => ['cannon_main', 'cannon_sec', 'railgun', 'gun_small'].includes(w)) || !L.some((w) => ['missile', 'cruise', 'harpoon'].includes(w))) ok(false, s.id + ' lacks gun or missile'); } }
ok(true, 'every surface warship has a gun and a missile'); { const p = SHIPS.find((s) => s.id === 'poseidon'); ok(p.loadout.length >= 9, 'poseidon has ' + p.loadout.length + ' weapon groups'); }
ok(WEAPONS.missile.dmg >= 600 && WEAPONS.torpedo.dmg >= 1500, `missile ${WEAPONS.missile.dmg} / torpedo ${WEAPONS.torpedo.dmg} damage`);
// monsters killable by a carrier-class missile salvo
{ const { room, c } = mk('mon'); const m = room.spawnAI('kraken', 'boss', 0, 2200 - 600, { patrolR: 100 }); let hits = 0; while (m.alive && hits < 200) { room.applyDamage(m, c.ship, WEAPONS.missile.dmg, 'explosive', WEAPONS.missile.pen, { x: m.s.x, y: 5, z: m.s.z }); hits++; } ok(!m.alive && hits <= 60, `kraken dies to ${hits} missile hits (hp ${AI_DEFS.kraken.hp})`); }
// instant refill: empty a weapon, 1.2 s later it is full
{ const { room, c } = mk('refill'); const w = c.ship.weapons.find((x) => x.id === 'missile'); w.ammo = 1; c.ship.sel = c.ship.weapons.indexOf(w); c.ship.aim = [0, 2200 - 800]; room.tryFire?.(c.ship, w); w.ammo = 0; w.refillAt = room.time + 1; for (let i = 0; i < 1.6 / TICK; i++) room.tick(); ok(w.ammo === w.max, `empty missile rack refills (${w.ammo}/${w.max})`); }
// missions: no ambient pirates / enemies
{ const { room, c } = mk('free'); for (let i = 0; i < 40 / TICK; i++) room.tick(); const free = [...room.ships.values()].filter((s) => s.kind === 'ai' && (s.team === 'pirate' || s.team === 'enemy')).length; ok(free > 0, `free roam spawns pirates/enemies (${free})`);
  room.missions.start(c, 'mon2'); const left = [...room.ships.values()].filter((s) => s.kind === 'ai' && (s.team === 'pirate' || s.team === 'enemy') && !s.missionId).length; ok(left === 0, 'mission start clears ambient hostiles (' + left + ' left)');
  for (let i = 0; i < 60 / TICK; i++) room.tick(); const after = [...room.ships.values()].filter((s) => s.kind === 'ai' && (s.team === 'pirate' || s.team === 'enemy') && !s.missionId).length; ok(after === 0, 'no new ambient hostiles appear during the mission (' + after + ')'); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
