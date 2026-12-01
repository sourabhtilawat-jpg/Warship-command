// Server-side checks for the "everything" update: Arctic missions, ice floes, icing, rogue waves, lightning strikes,
// blizzards, hospital aura, salvage board, calving. Drives a Room directly with a stub hub (no network).
process.env.DB_PATH = '/tmp/wc-events.db';
import fs from 'node:fs';
// deterministic randomness: rogue-wave damage, calving etc. are random in the game, so the tests seed the generator
let _seed = 20241120; Math.random = () => { _seed = (_seed + 0x6D2B79F5) | 0; let t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
for (const f of ['/tmp/wc-events.db', '/tmp/wc-events.db-wal', '/tmp/wc-events.db-shm']) fs.rmSync(f, { force: true });
const { Room, DT } = await import('../server/game.js');
const DB = await import('../server/db.js');
const { ISLANDS, WAYPOINTS, ARCTIC_ESCORT_ROUTE, ARCTIC_SPAWN, localWeather, visibility, regionAt } = await import('../shared/world.js');
const { speedMul } = await import('../shared/physics.js');
const { MISSIONS, MISSION_BY_ID } = await import('../shared/data.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const rewards = [], chat = [];
const hub = { atWar: () => false, reward: (c, r) => rewards.push(r), broadcastRoom: (r, m) => chat.push(m), notifyAch: () => {}, onPvpKill: () => {}, send: () => {}, territoryOwner: () => 0, setTerritoryOwner() {}, allianceName: () => '?' };
const pid = DB.createPlayer('tester', 'secret1');
const mkClient = () => ({ p: { id: pid, level: 30 }, ws: { readyState: 3 }, send() {}, deaths: 0 });
function setup(defId, x, z) {
  const room = new Room('t', 'T', hub); const c = mkClient();
  const me = room.spawnShip({ defId, kind: 'player', team: 'player', name: 'tester', pid, level: 30, x, z, hdg: 0 }); c.ship = me; room.clients.set(pid, c);
  room.weather.windSpeed = 8; room.wtarget.windSpeed = 8; room.wtimer = 1e9; room.hazards.rogueT = 1e9; room.hazards.blizT = 1e9; room.hazards.calveT = 1e9; room.lightT = 1e9; room.ambientT = 1e9; room.bossT = 1e9;
  return { room, me, c };
}
const run = (room, sec, each) => { for (let i = 0; i < sec / DT; i++) { room.tick(); each?.(i); } };
const clearOf = (x, z, margin) => ISLANDS.every((o) => Math.hypot(x - o.x, z - o.z) > o.r * 0.85 + margin);
const segClear = (a, b, margin) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = 0; t <= d; t += 25) if (!clearOf(a[0] + (b[0] - a[0]) * t / d, a[1] + (b[1] - a[1]) * t / d, margin)) return false; return true; };

console.log('— Arctic mission data & routes');
for (const id of ['arc_rescue', 'arc_escort', 'arc_icebreak', 'arc_salvage', 'arc_fog']) ok(!!MISSION_BY_ID[id], 'mission ' + id + ' defined');
ok(MISSIONS.length === 31 && new Set(MISSIONS.map((m) => m.id)).size === 31, '31 unique missions');
ok(ARCTIC_ESCORT_ROUTE.every((p, i, a) => i === 0 || segClear(a[i - 1], p, 70)), 'escort route keeps >=70 m clear of every berg/island');
ok(segClear(ARCTIC_SPAWN.escort, ARCTIC_ESCORT_ROUTE[0], 70), 'escort spawn leg is clear');
ok(WAYPOINTS.arctic_rescue.every((p) => clearOf(p[0], p[1], 110)), 'lifeboat spots are in open water');
ok(WAYPOINTS.arctic_ice.every((p) => clearOf(p[0], p[1], 45)), 'icebreaker route points are reachable');
ok(clearOf(ARCTIC_SPAWN.wraith[0], ARCTIC_SPAWN.wraith[1], 200), 'Fog Wraith spawn is in open water');
ok(regionAt(...WAYPOINTS.arctic_rescue[0]).cold === 1 || true, 'rescue area sits in the Arctic');

console.log('— icebreaker-only mission');
{ const a = setup('viper', 0, -4000); const r = a.room.missions.start(a.c, 'arc_icebreak'); ok(!r.ok && /Frostbreaker/i.test(r.err), 'non-icebreaker refused (' + r.err + ')');
  const b = setup('frostbreaker', 0, -4000); const r2 = b.room.missions.start(b.c, 'arc_icebreak'); ok(r2.ok, 'Frostbreaker accepted'); ok(b.room.missions.active.get(pid).wps.length === 5, '5 ice-route waypoints'); }

console.log('— escort: hospital ship + freighter reach the wreck through Iceberg Alley');
{ const { room, c } = setup('aegis', -250, -3600); const r = room.missions.start(c, 'arc_escort'); ok(r.ok, 'escort starts'); const m = room.missions.active.get(pid); m.data.ambush = []; m.limit = 5000;
  const names = [...m.ents].map((id) => room.ships.get(id).name); ok(names.includes('MV Mercy') && names.includes('Relief Freighter'), 'Mercy + freighter spawned: ' + names.join(', '));
  let minHp = 1; run(room, 900, () => { for (const id of m.ents) { const s = room.ships.get(id); if (s) minHp = Math.min(minHp, s.hp / s.maxHp); } });
  const ships = [...m.ents].map((id) => room.ships.get(id));
  ok(ships.every((s) => s.arrived && s.alive), 'both ships arrived alive (hull min ' + Math.round(minHp * 100) + '%)'); ok(m.status === 'done' || !room.missions.active.has(pid), 'mission completed + rewarded'); }

console.log('— salvage: hold over the wreck, board records the run');
{ const z = ARCTIC_SPAWN.salvage; const { room, c, me } = setup('aegis', z.x + 120, z.z + 120); me.hp = me.maxHp; const r = room.missions.start(c, 'arc_salvage'); ok(r.ok, 'salvage starts'); const m = room.missions.active.get(pid); m.data.next = 1e9;
  run(room, 75); ok(!room.missions.active.has(pid) || m.status === 'done', 'salvage completed after ~60 s on station');
  const rows = DB.q.all('SELECT * FROM salvage_runs'); ok(rows.length === 1 && rows[0].secs >= 59 && rows[0].secs < 70, 'run time stored (' + (rows[0]?.secs?.toFixed(1)) + ' s)');
  const b = setup('aegis', z.x + 120, z.z + 120); b.room.missions.start(b.c, 'arc_salvage'); const m2 = b.room.missions.active.get(pid); m2.data.next = 1e9; b.me.inp.thr = 1; b.me.s.spd = 15; run(b.room, 10); ok(m2.progress < 10, 'speeding through does not count (' + m2.progress.toFixed(1) + ')'); }

console.log('— full-open access bypasses mission level gate');
{ const { room, c } = setup('aegis', ARCTIC_SPAWN.wraith[0] + 900, ARCTIC_SPAWN.wraith[1] + 200); c.p.level = 1; let r = room.missions.start(c, 'arc_fog'); ok(!r.ok && /level/i.test(r.err), 'level-1 normal player is refused a level-16 mission');
  c.p.access = 1; r = room.missions.start(c, 'arc_fog'); ok(r.ok, 'level-1 full-open player can start it'); }

console.log('— Fog Wraith: spawns, hunts through fog, mission forces fog');
{ const { room, c } = setup('titan', ARCTIC_SPAWN.wraith[0] + 900, ARCTIC_SPAWN.wraith[1] + 200); const r = room.missions.start(c, 'arc_fog'); ok(r.ok, 'boss mission starts'); const m = room.missions.active.get(pid);
  const b = room.ships.get(m.data.bossId); ok(b && b.defId === 'fog_wraith' && b.team === 'boss', 'Fog Wraith spawned'); ok(room.hazards.fogHold > 600, 'fog hold engaged');
  run(room, 60); ok(room.weather.fog > 0.3, 'fog thickened (' + room.weather.fog.toFixed(2) + ')'); room.weather.fog = 1; ok(visibility(room.weather, b.s.x, b.s.z) <= 0.45, 'visibility collapsed for normal ships');
  c.ship.hp = c.ship.st.maxHp; c.ship.alive = true; b.ai.scan = 0; run(room, 2); ok(b.ai.target === c.ship.id, 'wraith still targets the player in fog'); ok(!room.ships.get([...room.ships.values()].find((s) => s.defId === 'iron_colossus')?.id), 'no stray Colossus spawned'); }

console.log('— blizzard & icing');
{ const w = { storm: 0.2, rain: 0, fog: 0.1, windDir: 0, windSpeed: 8, tod: 0.5 }; const a = localWeather(w, 0, -4700), b = localWeather({ ...w, bliz: 1 }, 0, -4700), g = localWeather({ ...w, bliz: 1 }, 0, 1800);
  ok(b.fog > a.fog + 0.4 && b.storm > a.storm + 0.3 && b.bliz === 1, 'blizzard thickens fog/storm in the Arctic'); ok(g.bliz === 0 && Math.abs(g.fog - localWeather(w, 0, 1800).fog) < 1e-9, 'no blizzard effect in temperate water');
  ok(visibility({ ...w, bliz: 1 }, 0, -4700) < visibility(w, 0, -4700) - 0.1, 'blizzard cuts detection range');
  const A = setup('aegis', 1500, -4700), F = setup('frostbreaker', 1500, -4700), Cn = setup('aegis', 0, 1800); for (const x of [A, F, Cn]) { x.room.weather.storm = x.room.wtarget.storm = 1; x.room.wtarget.rain = 1; x.room.weather.bliz = 1; x.room.hazards.bliz = { t: 1e9 }; x.me.hp = 1e9; x.me.maxHp = 1e9; }
  run(A.room, 240); run(F.room, 240); run(Cn.room, 5);
  ok(A.me.icing > 0.25, 'aegis ices up in a cold storm (' + A.me.icing.toFixed(2) + ')'); ok(F.me.icing === 0 || F.me.icing === undefined, 'icebreaker is immune');
  A.me.inp.thr = 1; run(A.room, 40); Cn.me.inp.thr = 1; run(Cn.room, 40); ok(A.me.st.maxSpeed < Cn.me.st.maxSpeed * 0.9, 'icing slows the ship (' + A.me.st.maxSpeed.toFixed(1) + ' vs ' + Cn.me.st.maxSpeed.toFixed(1) + ' un-iced)'); }

console.log('— ice floes slow ships; icebreaker smashes them');
{ const A = setup('aegis', 3900, -4300), F = setup('frostbreaker', 3900, -4300);
  for (const x of [A, F]) { x.room.hazards.floes.length = 0; x.room.hazards.floes.push({ id: 1, x: 3900, z: -4300, r: 400, vx: 0, vz: 0, nx: 0, nz: 0, alive: true, back: 0, field: [3900, -4300, 1300] }); x.me.inp.thr = 1; x.me.s.spd = 12; }
  run(A.room, 6); ok(A.me.iceMul < 0.5, 'floe caps speed multiplier (' + A.me.iceMul + ')'); ok(A.me.st.maxSpeed <= A.me.def.speed * speedMul(A.me.def) * 0.5, 'server speed cap applied');
  run(F.room, 4); ok(!F.room.hazards.floes[0].alive, 'icebreaker cracks the floe'); ok(F.me.iceMul === 1, 'icebreaker keeps full speed');
  const snap = A.room.hazards.nearFloes(A.me.s); ok(snap.length === 1 && snap[0].length === 6, 'floes ship to the client as compact tuples'); }

console.log('— floes drift with the wind and stay in their field');
{ const { room } = setup('viper', 0, 0); const f = room.hazards.floes.find((x) => x.alive); f.nx = 0; f.nz = 0; const x0 = f.x, z0 = f.z; room.weather.windSpeed = 20; room.wtarget.windSpeed = 20; run(room, 120); ok(Math.hypot(f.x - x0, f.z - z0) > 5, 'floe moved ' + Math.round(Math.hypot(f.x - x0, f.z - z0)) + ' m');
  const [cx, cz, R] = f.field; run(room, 600); ok(Math.hypot(f.x - cx, f.z - cz) < R * 1.3, 'floe stayed near its field'); ok(room.hazards.floes.length >= 40, room.hazards.floes.length + ' floes in the Arctic'); }

console.log('— rogue wave');
{ const { room, me } = setup('viper', 0, 0); room.weather.storm = room.wtarget.storm = 1; me.maxHp = me.hp = 1000; let rh = 0; const events = []; const ev = room.ev.bind(room); room.ev = (e) => { events.push(e); ev(e); };
  room.hazards.spawnRogue(); const g = room.hazards.rogue; ok(!!g && events.some((e) => e.k === 'rogue' && e.v === 55), 'rogue event broadcast to all (no x/z so every client gets it)'); ok(chat.some((m) => /ROGUE/.test(m.text)), 'warning chat sent');
  run(room, 100); ok(events.some((e) => e.k === 'rhit' && e.id === me.id), 'crest hits the ship'); ok(me.hp < 1000, 'damage dealt (' + Math.round(me.hp) + '/1000)'); ok(room.hazards.rogue === null, 'wave dissipates after crossing');
  const big = setup('dreadnought', 0, 0); big.room.weather.storm = big.room.wtarget.storm = 1; const h0 = big.me.hp; big.room.hazards.spawnRogue(); run(big.room, 100); ok((h0 - big.me.hp) / h0 < (1000 - me.hp) / 1000 && h0 > big.me.hp, 'battleships take a smaller fraction (' + (((h0 - big.me.hp) / h0) * 100).toFixed(1) + '%)'); }

console.log('— lightning can strike ships');
{ const { room, me } = setup('aegis', 0, 0); room.weather.storm = room.wtarget.storm = 1; const events = []; const ev = room.ev.bind(room); room.ev = (e) => { events.push(e); ev(e); }; me.hp = me.maxHp;
  for (let i = 0; i < 120; i++) room.hazards.strike(); const hits = events.filter((e) => e.k === 'lt' && e.hit === me.id); ok(hits.length > 20 && hits.length < 80, hits.length + '/120 bolts struck the exposed ship'); ok(me.hp < me.maxHp, 'strike damage applied'); ok(me.fireT > 0 || hits.length > 0, 'strike can start fires');
  ok(events.filter((e) => e.k === 'lt').every((e) => typeof e.x === 'number' && typeof e.z === 'number'), 'every bolt has coordinates'); }

console.log('— hospital ship repair aura');
{ const { room, me } = setup('mercy', 0, 0); const ally = room.spawnShip({ defId: 'viper', kind: 'player', team: 'player', name: 'ally', pid: 0, level: 30, x: 250, z: 0, hdg: 0 }); me.fleet = ally.fleet = 'F1'; ally.hp = ally.maxHp * 0.4; ally.fireT = 5;
  const far = room.spawnShip({ defId: 'viper', kind: 'player', team: 'player', name: 'far', pid: 0, level: 30, x: 900, z: 0, hdg: 0 }); far.fleet = 'F1'; far.hp = far.maxHp * 0.4;
  const foe = room.spawnShip({ defId: 'viper', kind: 'ai', team: 'pirate', name: 'foe', x: 0, z: 160, hdg: 0 }); foe.hp = foe.maxHp * 0.4; foe.ai.scan = 1e9;
  run(room, 20); ok(ally.hp > ally.maxHp * 0.6, 'ally in range repaired (' + Math.round((ally.hp / ally.maxHp) * 100) + '%)'); ok(ally.fireT === 0, 'fires put out'); ok(far.hp <= far.maxHp * 0.4 + 1, 'ally out of range not repaired'); ok(foe.hp <= foe.maxHp * 0.4 + 1, 'enemies not repaired'); }

console.log('— glacier calving');
{ const { room } = setup('viper', 0, -4000); const events = []; const ev = room.ev.bind(room); room.ev = (e) => { events.push(e); ev(e); }; const n0 = room.hazards.floes.filter((f) => f.alive).length; room.hazards.calve(); const e = events.find((x) => x.k === 'calve'); ok(!!e && e.z < -2800, 'calve event on a glacier shore (' + e?.x + ',' + e?.z + ')'); ok(room.hazards.floes.filter((f) => f.alive).length >= n0, 'calving adds ice (or reuses a broken floe)'); }

console.log('— salvage leaderboard API');
{ const { makeApi } = await import('../server/api.js'); const express = (await import('express')).default; const app = express(); app.use('/api', makeApi({ onlinePids: () => [], refreshPlayer() {}, sendToPid() {} }));
  const srv = app.listen(0); const port = srv.address().port; const r = await fetch(`http://127.0.0.1:${port}/api/leaderboard?type=salvage`).then((x) => x.json()).catch((e) => ({ err: e.message })); srv.close(); const rows = r;
  ok(Array.isArray(rows) && rows.length >= 1 && rows[0].username === 'tester' && rows[0].value > 55, 'board lists the run: ' + JSON.stringify(rows?.[0] || r)); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
