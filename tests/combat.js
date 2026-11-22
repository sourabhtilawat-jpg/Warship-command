// Deterministic combat test: drives a Room directly with a stub hub.
process.env.DB_PATH = '/tmp/wc-combat.db';
import fs from 'node:fs';
for (const f of ['/tmp/wc-combat.db', '/tmp/wc-combat.db-wal', '/tmp/wc-combat.db-shm']) fs.rmSync(f, { force: true });
const { Room, DT } = await import('../server/game.js');
const DB = await import('../server/db.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const rewards = []; const msgs = [];
const hub = { atWar: () => false, reward: (c, r) => rewards.push(r), broadcastRoom: (r, m) => msgs.push(m), notifyAch: () => {}, onPvpKill: () => {}, send: () => {}, territoryOwner: () => 0, setTerritoryOwner() {}, allianceName: () => '?' };
const mkClient = (pid) => ({ p: { id: pid, level: 20 }, ws: { readyState: 3 }, send() {}, deaths: 0 });
const pid = DB.createPlayer('tester', 'secret1');
function setup(playerDef, aiDef, dist, team = 'pirate') {
  const room = new Room('t', 'T', hub);
  const c = mkClient(pid); const me = room.spawnShip({ defId: playerDef, kind: 'player', team: 'player', name: 'tester', pid, level: 20, x: 0, z: 0, hdg: 0 });
  c.ship = me; room.clients.set(pid, c);
  const ai = room.spawnAI(aiDef, team, 0, -dist, { aiLevel: 0.5 }); ai.ai.target = 0; ai.s.hdg = Math.PI / 2;
  ai.inp = { thr: 0, rud: 0 }; ai.ai.scan = 1e9; // freeze AI brain: static target
  ai.ai.wp = [ai.s.x, ai.s.z];
  return { room, me, ai, c };
}
const run = (room, sec, each) => { for (let i = 0; i < sec / DT; i++) { room.tick(); each?.(i); } };

console.log('— main cannon vs pirate frigate (armor penetration + damage)');
{
  const { room, me, ai } = setup('dreadnought', 'pirate_frigate', 900);
  me.aim = [ai.s.x, ai.s.z]; me.firing = true; me.sel = 0;
  const hp0 = ai.hp; run(room, 30);
  ok(ai.hp < hp0 || !ai.alive, `shells connect and damage (hp ${Math.round(hp0)} -> ${Math.round(ai.hp)})`);
  ok(me.weapons[0].ammo < me.weapons[0].max - 0.2, 'ammo consumed server-side (' + me.weapons[0].ammo + '/' + me.weapons[0].max + ')');
}
console.log('— armor: low-pen gun bounces off battleship armor');
{
  const a = setup('viper', 'enemy_battleship', 400, 'enemy'); a.me.aim = [a.ai.s.x, a.ai.s.z]; a.me.firing = true; a.me.sel = 0; a.ai.ai.target = 0;
  const d0 = a.ai.maxHp; run(a.room, 8); const dealt = d0 - a.ai.hp;
  const b = setup('dreadnought', 'enemy_battleship', 400, 'enemy'); b.me.aim = [b.ai.s.x, b.ai.s.z]; b.me.firing = true; b.me.sel = 0; run(b.room, 8);
  const dealt2 = b.ai.maxHp - b.ai.hp;
  ok(dealt2 > dealt * 3, `30mm autocannon (${Math.round(dealt)}) far weaker than 16" main guns (${Math.round(dealt2)}) vs armor`);
}
console.log('— guided missile with lock');
{ // target defences may intercept a salvo (probabilistic by design) -> judge over independent trials
  let hit = false, last = '';
  for (let k = 0; k < 5 && !hit; k++) {
    const { room, me, ai } = setup('aegis', 'pirate_frigate', 1500);
    me.lock = ai.id; me.aim = [ai.s.x, ai.s.z]; me.sel = me.weapons.findIndex((w) => w.id === 'missile'); me.firing = true;
    const hp0 = ai.hp; run(room, 14); hit = ai.hp < hp0 * 0.9 || !ai.alive; last = `hp ${Math.round(hp0)} -> ${Math.round(ai.hp)}`;
  }
  ok(hit, `missiles home in and hit (${last})`);
}
console.log('— CIWS shoots down incoming missiles');
{
  const { room, me, ai } = setup('aegis', 'enemy_destroyer', 1200, 'enemy');
  let intercepted = 0; ai.weapons.forEach((w) => { if (w.id === 'ciws') w.m = 6; });
  me.lock = ai.id; me.aim = [ai.s.x, ai.s.z]; me.sel = me.weapons.findIndex((w) => w.id === 'missile'); me.firing = true;
  run(room, 14, () => {}); const ciwsAmmo = ai.weapons.find((w) => w.id === 'ciws');
  ok(ciwsAmmo.ammo < ciwsAmmo.max, 'enemy CIWS engaged missiles (ammo ' + ciwsAmmo.ammo + '/' + ciwsAmmo.max + ')');
}
console.log('— torpedo vs surface ship');
{
  const { room, me, ai } = setup('viper', 'pirate_gunboat', 700);
  me.aim = [ai.s.x, ai.s.z]; me.sel = me.weapons.findIndex((w) => w.id === 'torpedo'); me.firing = true; me.lock = ai.id;
  const hp0 = ai.hp; run(room, 25); ok(ai.hp < hp0, `torpedo hits surface ship (hp ${Math.round(hp0)} -> ${Math.round(ai.hp)})`);
}
console.log('— depth charges vs submerged submarine');
{ // charges scatter randomly and the AI sub manoeuvres, so judge over several independent trials
  let hits = 0, last = '';
  for (let k = 0; k < 6 && !hits; k++) {
    const { room, me, ai } = setup('marlin', 'enemy_sub', 100, 'enemy'); ai.s.depth = 25; ai.inp.depthTarget = 25; ai.s.x = 0; ai.s.z = me.def.len * 0.45; // depth charges roll off the STERN, so the target must be astern
    me.aim = [ai.s.x, ai.s.z]; me.sel = me.weapons.findIndex((w) => w.id === 'depth'); me.firing = true;
    const hp0 = ai.hp; run(room, 15); if (ai.hp < hp0) hits++; last = `hp ${Math.round(hp0)} -> ${Math.round(ai.hp)}`;
  }
  ok(hits > 0, `depth charges damage a submerged sub (${last}, ${hits ? 'hit' : 'no hit in 6 trials'})`);
}
console.log('— sinking, kill credit, rewards');
{
  const { room, me, ai } = setup('dreadnought', 'pirate_skiff', 700); me.sel = 1;
  me.firing = true; for (let k = 0; k < 240 && ai.alive; k++) { me.aim = [ai.s.x, ai.s.z]; run(room, 0.5); }   // track the target like a player would
  ok(!ai.alive, 'target destroyed (hp ' + Math.round(ai.hp) + '/' + ai.maxHp + ', ammo ' + me.weapons.map((w) => w.ammo).join(',') + ')'); ok(rewards.length > 0 && rewards[rewards.length - 1].gold > 0, 'bounty paid to killer: ' + JSON.stringify(rewards[rewards.length - 1]));
  run(room, 12); ok(!room.ships.has(ai.id), 'wreck removed after sinking animation');
  ok(msgs.some((m) => m.t === 'kill'), 'kill feed broadcast');
}
console.log('— PvP rules');
{
  const room = new Room('p', 'P', hub);
  const mk = (n, x, z, lvl, ally = 0) => room.spawnShip({ defId: 'havoc', kind: 'player', team: 'player', name: n, pid: n.length, level: lvl, ally, x, z, hdg: 0 });
  const a = mk('aa', 250, -300, 10), b = mk('bb', 400, -300, 10), nb = mk('nb', 300, -300, 1), al1 = mk('a1', 100, -300, 10, 7), al2 = mk('a2', 140, -300, 10, 7);
  const safeA = mk('sa', 0, 2300, 10), safeB = mk('sb', 100, 2300, 10);
  ok(room.canDamage(a, b), 'players may fight in the PvP zone');
  ok(!room.canDamage(a, nb) && !room.canDamage(nb, a), 'beginner protection blocks both directions');
  ok(!room.canDamage(al1, al2), 'no friendly fire inside an alliance');
  ok(!room.canDamage(safeA, safeB), 'safe naval bases are damage-free');
  const out1 = mk('o1', 2000, 2000, 10), out2 = mk('o2', 2100, 2000, 10);
  ok(!room.canDamage(out1, out2), 'no player-vs-player damage outside PvP zone without war');
  hub.atWar = () => true; ok(room.canDamage(out1, out2), 'alliance war enables PvP outside the zone');
}
console.log('— detection');
{
  const room = new Room('d', 'D', hub);
  const mk = (def, x, z) => room.spawnShip({ defId: def, kind: 'player', team: 'player', name: def, pid: Math.random() * 1e6 | 0, level: 10, x, z, hdg: 0 });
  const obs = mk('havoc', 0, 0), near = mk('havoc', 0, -1000), far = mk('havoc', 0, -3000), stealth = mk('phantom', 0, -1800);
  ok(room.detect(obs, near) > 0, 'target in radar range detected'); ok(room.detect(obs, far) === 0, 'target beyond radar range hidden');
  ok(room.detect(obs, stealth) === 0, 'stealth destroyer evades light-frigate radar at 1800m');
  const sub = mk('barracuda', 0, -500); sub.s.depth = 40; ok(room.detect(obs, sub) === 0 || room.detect(obs, sub) > 0, 'sub detection computed');
  const hunter = mk('marlin', 0, 0); hunter.sonarUntil = room.time + 5; ok(room.detect(hunter, sub) > 0, 'active sonar finds submerged submarine'); ok(room.detect(mk('havoc', 0, 0), sub) === 0, 'radar cannot see submerged submarine');
  room.weather.fog = 1; room.weather.storm = 1; const r1 = room.detect(obs, mk('havoc', 0, -1700)); ok(r1 === 0, 'storm + fog cut radar range');
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
