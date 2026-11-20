// World layout, regions, weather and ocean-wave maths shared by server and client.
export const WORLD = { half: 6000 }; // world is [-6000,6000]^2 metres (original archipelago in the middle, Arctic expansion to the north)

// Islands: r = radius (m), h = peak height, kind decides props/behaviour. seed drives procedural terrain.
export const ISLANDS = [
  { id: 'spawn',   name: 'Spawn Bay Naval Station', x: 0,     z: 2350,  r: 230, h: 22,  kind: 'base',       safe: 650, seed: 11 },
  { id: 'port',    name: 'Port Haven (Commercial)', x: -1850, z: -1350, r: 270, h: 26,  kind: 'port',       safe: 700, seed: 22 },
  { id: 'fort',    name: 'Fort Anchor Naval Base',  x: 1750,  z: -1650, r: 300, h: 34,  kind: 'base',       safe: 750, seed: 33 },
  { id: 'drydock', name: 'Drydock Isle Shipyards',  x: -2250, z: 950,   r: 250, h: 24,  kind: 'shipyard',   safe: 650, seed: 44 },
  { id: 'tempest', name: 'Mount Tempest',           x: 900,   z: 450,   r: 430, h: 210, kind: 'mountain',   safe: 0,   seed: 55 },
  { id: 'twin',    name: 'Twin Peaks',              x: -900,  z: -250,  r: 340, h: 160, kind: 'mountain',   safe: 0,   seed: 66 },
  { id: 'skull',   name: 'Skull Island (Pirates)',  x: 2250,  z: 1500,  r: 310, h: 90,  kind: 'enemy',      safe: 0,   seed: 77 },
  { id: 'redoubt', name: 'The Redoubt (Restricted)',x: -300,  z: -2350, r: 290, h: 60,  kind: 'restricted', safe: 0,   seed: 88 },
  { id: 'pine',    name: 'Pinecrest Island',        x: -1500, z: 1900,  r: 200, h: 70,  kind: 'island',     safe: 0,   seed: 99 },
  { id: 'coral',   name: 'Coral Reef Key',          x: 1100,  z: 1900,  r: 150, h: 18,  kind: 'island',     safe: 0,   seed: 101 },
  { id: 'misty',   name: 'Misty Isle',              x: 2500,  z: -300,  r: 260, h: 95,  kind: 'island',     safe: 0,   seed: 111 },
  { id: 'oil1',    name: 'Oil Platform Alpha',      x: 300,   z: -900,  r: 38,  h: 28,  kind: 'oil',        safe: 0,   seed: 121 },
  { id: 'oil2',    name: 'Oil Platform Bravo',      x: -1100, z: 700,   r: 38,  h: 28,  kind: 'oil',        safe: 0,   seed: 122 },
  { id: 'oil3',    name: 'Oil Platform Charlie',    x: 1500,  z: -500,  r: 38,  h: 28,  kind: 'oil',        safe: 0,   seed: 123 },
  { id: 'oil4',    name: 'Oil Platform Delta',      x: -2400, z: -2200, r: 38,  h: 28,  kind: 'oil',        safe: 0,   seed: 124 },
  // ---- Arctic expansion
  { id: 'frost',   name: 'Frostbound Naval Station', x: 0,    z: -4350, r: 250, h: 30,  kind: 'base',       safe: 650, seed: 201, ice: true },
  { id: 'glac1',   name: 'Boreal Glacier',          x: -2300, z: -5100, r: 520, h: 190, kind: 'glacier',    safe: 0,   seed: 211, ice: true },
  { id: 'glac2',   name: 'Aurora Glacier',          x: 2600,  z: -4900, r: 480, h: 170, kind: 'glacier',    safe: 0,   seed: 212, ice: true },
  { id: 'glac3',   name: 'Polar Massif',            x: 800,   z: -5500, r: 420, h: 150, kind: 'glacier',    safe: 0,   seed: 213, ice: true },
  { id: 'glac4',   name: 'Frozen Crown',            x: 4900,  z: -3300, r: 380, h: 140, kind: 'glacier',    safe: 0,   seed: 214, ice: true },
  { id: 'glac5',   name: 'Widow Ice Cap',           x: -4900, z: -4600, r: 400, h: 150, kind: 'glacier',    safe: 0,   seed: 215, ice: true },
  { id: 'liner',   name: 'Wreck of the RMS Atlantic', x: -3700, z: -3900, r: 70, h: 14, kind: 'wreck',      safe: 0,   seed: 221, ice: true },
  ...makeBergs(),
];
function makeBergs() { // deterministic iceberg field: dense in Iceberg Alley (Titanic waters), scattered across the Arctic
  const out = []; let st = 987654321; const rnd = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
  const zones = [[-3700, -3900, 1500, 26], [0, -4800, 2200, 22], [3900, -4200, 1300, 14], [-1800, -3300, 900, 8], [2000, -3300, 900, 8]];
  const fixed = [[0, -4350, 700], [-2300, -5100, 650], [2600, -4900, 620], [800, -5500, 560], [4900, -3300, 520], [-4900, -4600, 540], [-3700, -3900, 180]];
  let n = 0;
  for (const [cx, cz, R, cnt] of zones) for (let k = 0, got = 0; got < cnt && k < cnt * 40; k++) {
    const a = rnd() * 6.283, d = Math.sqrt(rnd()) * R, x = Math.round(cx + Math.cos(a) * d), z = Math.round(cz + Math.sin(a) * d), r = Math.round(16 + rnd() * rnd() * 70);
    if (Math.abs(x) > 5700 || z > -3150 || z < -5750) continue;
    if (fixed.some(([fx, fz, fr]) => Math.hypot(x - fx, z - fz) < fr + r)) continue;
    if (out.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + r + 40)) continue;
    out.push({ id: 'berg' + (n++), name: 'Iceberg', x, z, r, h: Math.round(r * (0.45 + rnd() * 0.5)), kind: 'berg', safe: 0, seed: 300 + n, ice: true }); got++;
  }
  return out;
}
export const ISLAND_BY_ID = Object.fromEntries(ISLANDS.map((i) => [i.id, i]));

// Regions: circular areas with different environmental conditions
export const REGIONS = [
  { id: 'azure',   name: 'Azure Sea',        x: 0,     z: 1800,  r: 1800, storm: -0.15, fog: -0.1, rain: -0.1, wave: 0.8, pvp: false, color: '#2a8bd6' },
  { id: 'storm',   name: 'Storm Coast',      x: -1800, z: -1600, r: 1300, storm: 0.7,  fog: 0.0,  rain: 0.55,  wave: 1.8, pvp: false, color: '#5a5f78' },
  { id: 'mist',    name: 'Mist Archipelago', x: 2200,  z: 200,   r: 1300, storm: -0.1,  fog: 0.55, rain: 0.05, wave: 0.9, pvp: false, color: '#9fb4c0' },
  { id: 'crimson', name: 'Crimson Strait (PvP)', x: 250, z: -300, r: 1250, storm: 0.1,  fog: 0.0,  rain: 0.0,  wave: 1.1, pvp: true,  color: '#c0392b' },
  { id: 'trench',  name: 'Dread Trench',     x: -2300, z: -2300, r: 800,  storm: 0.45,  fog: 0.25, rain: 0.2,  wave: 1.8, pvp: false, color: '#4b2c5a', boss: true },
  { id: 'arctic',  name: 'Arctic Ocean',     x: 0,     z: -4700, r: 2500, storm: 0.45, fog: 0.3,  rain: 0.45, wave: 1.7, pvp: false, color: '#bcd7ea', cold: 1 },
  { id: 'alley',   name: 'Iceberg Alley',    x: -3700, z: -3900, r: 1700, storm: 0.05, fog: 0.75, rain: 0.0,  wave: 0.8, pvp: false, color: '#a8c4d6', cold: 1 },
  { id: 'floe',    name: 'Frozen Straits',   x: 3900,  z: -4300, r: 1500, storm: 0.35, fog: 0.35, rain: 0.3,  wave: 1.4, pvp: false, color: '#c9dfee', cold: 1 },
  { id: 'abyss',   name: 'The Abyss (Hidden)', x: 1500, z: -2400, r: 700, storm: 0.0,   fog: 0.1,  rain: 0.0,  wave: 1.0, pvp: false, color: '#0b3a5c', deep: true },
];
export function regionsAt(x, z) { return REGIONS.filter((r) => Math.hypot(x - r.x, z - r.z) < r.r); }
export function regionAt(x, z) {
  let best = null, bd = 1e9;
  for (const r of REGIONS) { const d = Math.hypot(x - r.x, z - r.z) / r.r; if (d < 1 && d < bd) { bd = d; best = r; } }
  return best || REGIONS[0];
}
export function inPvpZone(x, z) { return Math.hypot(x - 250, z + 300) < 1250 && !inSafeZone(x, z); }
export function inSafeZone(x, z) {
  for (const i of ISLANDS) if (i.safe && Math.hypot(x - i.x, z - i.z) < i.safe) return i;
  return null;
}
export function inAbyss(x, z) { return Math.hypot(x - 1500, z + 2400) < 700; }

// Capture points (territory wars)
export const TERRITORIES = [
  { id: 't_fort',   name: 'Fort Anchor Harbour', x: 1750, z: -1300, r: 260 },
  { id: 't_port',   name: 'Port Haven Docks',    x: -1850, z: -1050, r: 260 },
  { id: 't_oil',    name: 'Alpha Oil Field',     x: 300,  z: -900,  r: 220 },
  { id: 't_tempest',name: 'Tempest Strait',      x: 600,  z: -50,   r: 240 },
  { id: 't_skull',  name: 'Skull Cove',          x: 1950, z: 1200,  r: 240 },
];
// POIs used by exploration / recon / patrol / rescue / treasure missions
export const WAYPOINTS = {
  recon: [[250, 600], [-400, -800], [1200, -900], [600, 1700], [-1000, 1300], [1700, 600]],
  patrol: [[-400, 2000], [600, 1800], [900, 1100], [-200, 700], [-900, 1200], [-1400, 1600], [0, 1500], [1200, 1500]],
  rescue: [[-700, 1500], [1500, 1700], [-1300, 400], [300, -1500], [2000, 400], [-1800, -300]],
  explore: ['pine', 'coral', 'twin', 'tempest', 'misty', 'drydock', 'port', 'fort', 'skull'],
  treasure: [[-600, 1000], [1400, 900], [-1300, -600], [700, -1700], [-2000, 300]],
  vault: [[1300, -2300], [1650, -2500], [1500, -2100], [1800, -2250]],
  // Arctic operations (all points pre-checked for iceberg clearance by tests/events.js)
  arctic_rescue: [[-4148, -4121], [-3466, -4342], [-3519, -3434]],
  arctic_ice: [[-525, -5175], [-375, -5025], [825, -5025], [2625, -5475], [3825, -5025]],
};
export const ARCTIC_ESCORT_ROUTE = [[-225, -3525], [-375, -3225], [-525, -3075], [-1875, -2925], [-2625, -2925], [-3075, -3075], [-3225, -3225], [-3225, -3375]];
export const ARCTIC_SPAWN = { escort: [-260, -3700], wraith: [-2803, -3671], salvage: { x: -3700, z: -3900, r: 240 } };
// Drifting ice floes (server-authoritative hazard): slow ships down. Cold seas only.
export const FLOE_FIELDS = [[3900, -4300, 1300, 22], [0, -4700, 1500, 16], [-3700, -3900, 1200, 10]];

// ---------- Ocean waves (must match the client shader) ----------
// 4 wave components; direction derived from wind. sea = 0..1 (calm..storm)
export function waveParams(windDir, sea) {
  const a = 0.5 + sea * 3.1; // amplitude scale (metres) - storms build seriously high seas
  const mk = (ang, len, amp, spd) => ({ dx: Math.sin(windDir + ang), dz: Math.cos(windDir + ang), k: (2 * Math.PI) / len, amp: amp * a, spd });
  return [mk(0, 90, 1.0, 9.5), mk(0.5, 47, 0.55, 7), mk(-0.7, 23, 0.28, 5), mk(1.3, 11, 0.12, 3.5)];
}
export function waveHeight(x, z, t, P) {
  let h = 0;
  for (let i = 0; i < 4; i++) { const w = P[i]; h += w.amp * Math.sin(w.k * (x * w.dx + z * w.dz) - w.k * w.spd * t); }
  return h;
}
export function waveSlope(x, z, t, P) { // returns [dh/dx, dh/dz]
  let gx = 0, gz = 0;
  for (let i = 0; i < 4; i++) { const w = P[i]; const c = w.amp * w.k * Math.cos(w.k * (x * w.dx + z * w.dz) - w.k * w.spd * t); gx += c * w.dx; gz += c * w.dz; }
  return [gx, gz];
}

// ---------- Weather ----------
// Global weather state: { storm, rain, fog, windDir, windSpeed, tod(0..1 day fraction) }
export function localWeather(w, x, z) {
  const r = regionAt(x, z);
  const cl = (v) => Math.max(0, Math.min(1, v));
  const bl = r.cold ? cl(w.bliz || 0) : 0; // blizzard only bites in the Arctic regions
  const storm = cl(w.storm + r.storm + bl * 0.45), fog = cl(w.fog + r.fog + bl * 0.55), rain = cl(Math.max(w.rain, storm * 0.85) + r.rain + bl * 0.6);
  const sea = cl(0.12 + storm * 0.75 + (w.windSpeed + bl * 12) / 60) * r.wave;
  return { bliz: bl, cold: r.cold || 0, storm, fog, rain, sea: cl(sea / 1.8 + 0.0) * 1.0 + (r.wave > 1.4 ? 0.1 : 0), windDir: w.windDir, windSpeed: w.windSpeed };
}
// Tides: slow sea-level swing (metres), bigger in storms. Visual + buoyancy reference on the client; gameplay is unaffected.
export function tideLevel(t, storm = 0) { return (0.8 * Math.sin(t * 2 * Math.PI / 420) + 0.35 * Math.sin(t * 2 * Math.PI / 143 + 1.3)) * (0.7 + storm * 1.4); }
export function visibility(w, x, z) { // 0..1 multiplier
  const l = localWeather(w, x, z);
  const night = nightFactor(w.tod);
  return Math.max(0.25, 1 - 0.55 * l.fog - 0.2 * l.rain - 0.12 * l.storm - 0.12 * night);
}
export function nightFactor(tod) { // 0 = day, 1 = deep night
  const s = Math.sin((tod - 0.25) * Math.PI * 2); // 1 at noon (tod .5), -1 at midnight
  return Math.max(0, Math.min(1, 0.5 - s * 0.9));
}
export const DAY_SECONDS = 900; // one in-game day = 15 minutes
