// WARSHIP COMMAND - shared static game data (used by server AND client).
// The server is the only authority; the client uses this for display + prediction.

export const TAGLINE = 'Build Your Fleet. Rule The Oceans.';
export const G = 30; // arcade gravity for shells

export const ARMOR_TYPES = {
  steel:     { name: 'Steel Plate',        kinetic: 1.0,  explosive: 1.0,  torpedo: 1.0,  depth: 1.0 },
  composite: { name: 'Composite Armor',    kinetic: 0.85, explosive: 0.92, torpedo: 1.0,  depth: 1.0 },
  reactive:  { name: 'Reactive Plating',   kinetic: 1.0,  explosive: 0.7,  torpedo: 1.0,  depth: 1.0 },
  belt:      { name: 'Anti-Torpedo Belt',  kinetic: 1.0,  explosive: 1.0,  torpedo: 0.65, depth: 0.8 },
  pressure:  { name: 'Pressure Hull',      kinetic: 0.95, explosive: 1.0,  torpedo: 0.9,  depth: 0.7 },
};

// ---- Weapons ---------------------------------------------------------------
// cls: kinetic | explosive | torpedo | depth | air | util
export const WEAPONS = {
  gun_small:   { name: '30mm Autocannon',    kind: 'gun',     cls: 'kinetic',   dmg: 14,  pen: 25,  reload: 0.28, range: 750,  ammo: 1600, spread: 0.022, aoe: 0,  sfx: 'mg' },
  tentacle:    { name: 'Crushing Strike',   kind: 'melee',   cls: 'kinetic',   dmg: 240, pen: 300, reload: 3.0,  range: 420,  ammo: 9999, spread: 0,     aoe: 40, sfx: 'big', monster: true },
  ink_bolt:    { name: 'Atomic Breath',     kind: 'beam',    cls: 'explosive', dmg: 170, pen: 300, reload: 6.0,  range: 1500, ammo: 9999, spread: 0,     aoe: 36, sfx: 'cannon', monster: true },
  cannon_sec:  { name: '127mm Secondary Gun',kind: 'gun',     cls: 'kinetic',   dmg: 48,  pen: 70,  reload: 1.5,  range: 1150, ammo: 520, spread: 0.014, aoe: 6,  sfx: 'gun' },
  cannon_main: { name: 'Main Naval Cannon',  kind: 'gun',     cls: 'kinetic',   dmg: 160, pen: 190, reload: 5.0,  range: 1750, ammo: 180,  spread: 0.010, aoe: 14, sfx: 'big' },
  missile:     { name: 'Guided Missile',     kind: 'missile', cls: 'explosive', dmg: 270, pen: 160, reload: 6.5,  range: 2300, ammo: 24,  speed: 230, turn: 2.6, aoe: 22, sfx: 'missile' },
  cruise:      { name: 'Cruise Missile',     kind: 'missile', cls: 'explosive', dmg: 640, pen: 320, reload: 18,   range: 4300, ammo: 10,   speed: 280, turn: 1.3, aoe: 32, sfx: 'missile' },
  torpedo:     { name: 'Torpedo',            kind: 'torpedo', cls: 'torpedo',   dmg: 720, pen: 280, reload: 9,    range: 1500, ammo: 16,   speed: 150, turn: 0.9, aoe: 26, sfx: 'torpedo' },
  depth:       { name: 'Depth Charge',       kind: 'depth',   cls: 'depth',     dmg: 540, pen: 200, reload: 5,    range: 160,  ammo: 24,  aoe: 48, sfx: 'depth' },
  aa_gun:      { name: 'Anti-Air Gun',       kind: 'aa',      cls: 'air',       dmg: 38,  pen: 20,  reload: 0.5,  range: 900,  ammo: 1800, aoe: 0,  sfx: 'mg', auto: true },
  ciws:        { name: 'Close-In Weapon System', kind: 'ciws',cls: 'air',       dmg: 60,  pen: 20,  reload: 0.25, range: 520,  ammo: 1200,aoe: 0,  sfx: 'ciws', auto: true },
  railgun:     { name: 'Naval Railgun',       kind: 'gun',     cls: 'kinetic',   dmg: 340, pen: 420, reload: 8.0,  range: 2400, ammo: 80,  spread: 0.004, aoe: 5,  sfx: 'big' },
  harpoon:     { name: 'Harpoon Anti-Ship Missile', kind: 'missile', cls: 'explosive', dmg: 480, pen: 260, reload: 12, range: 3600, ammo: 14, speed: 250, turn: 1.6, aoe: 28, sfx: 'missile' },
  laser:       { name: 'Laser Defence Turret',kind: 'ciws',    cls: 'air',       dmg: 45,  pen: 10,  reload: 0.12, range: 650,  ammo: 3000,aoe: 0,  sfx: 'ciws', auto: true },
  searam:      { name: 'SeaRAM Missile CIWS', kind: 'ciws',    cls: 'air',       dmg: 110, pen: 30,  reload: 0.6,  range: 800,  ammo: 220, aoe: 0,  sfx: 'ciws', auto: true },
  drone:       { name: 'Recon Drone',        kind: 'drone',   cls: 'util',      dmg: 0,   pen: 0,   reload: 25,   range: 2500, ammo: 8,   speed: 170, dur: 35, sfx: 'drone' },
  aircraft:    { name: 'Carrier Strike Aircraft', kind: 'aircraft', cls: 'explosive', dmg: 480, pen: 230, reload: 10, range: 3200, ammo: 8, speed: 230, aoe: 30, sfx: 'jet' },
};

// ---- Upgrades --------------------------------------------------------------
export const UPGRADE_TIERS = ['Stock', 'Standard', 'Advanced', 'Elite', 'Legendary'];
export const UPGRADE_BONUS = [0, 0.08, 0.18, 0.30, 0.46];
export const UPGRADE_CATS = {
  armor:    { name: 'Armor',    desc: '+Armor, +Hull HP' },
  engine:   { name: 'Engines',  desc: '+Top speed, +Acceleration' },
  radar:    { name: 'Radar',    desc: '+Radar range, +Detection' },
  guns:     { name: 'Guns',     desc: '+Gun damage, faster reload' },
  missiles: { name: 'Missiles', desc: '+Missile/Torpedo damage, +ammo' },
  defense:  { name: 'Defense',  desc: '+CIWS/AA power, fire resistance' },
};
// cost for reaching tier n (1..4) = ship gold cost * factor (+ min) ; Legendary also needs battle tokens
export function upgradeCost(ship, tier) {
  const base = Math.max(1500, ship.cost.gold * 0.12);
  const f = [0, 1, 2.4, 5, 9][tier];
  const gold = Math.round(base * f / 50) * 50;
  const tokens = tier === 3 ? Math.round(3 + ship.tierRank * 2) : tier === 4 ? Math.round(10 + ship.tierRank * 5) : 0;
  return { gold, tokens };
}

// ---- Weapon swapping (shipyard): replace the weapon in a loadout slot with another of the same family ----
export const SWAP_GROUPS = [['gun_small', 'cannon_sec', 'cannon_main', 'railgun'], ['missile', 'cruise', 'harpoon'], ['torpedo', 'depth'], ['aa_gun', 'ciws', 'laser', 'searam']];
export const WEAPON_PRICE = { gun_small: 2500, cannon_sec: 9000, cannon_main: 30000, missile: 6000, cruise: 24000, torpedo: 5000, depth: 3000, aa_gun: 4000, ciws: 9000, railgun: 85000, harpoon: 18000, laser: 22000, searam: 15000 };
const MIN_LEN = { cannon_main: 70, cruise: 60, cannon_sec: 30, railgun: 110, harpoon: 45, laser: 40, searam: 40 };
export function swapOptions(def, slot, up = {}) {
  const base = def.loadout[slot]?.[0]; const g = SWAP_GROUPS.find((x) => x.includes(base)); if (!g || def.sub && base !== 'torpedo' && base !== 'missile') return [];
  return g.filter((w) => w !== (up.slots?.[slot] || base) && (def.len >= (MIN_LEN[w] || 0)) && !(def.sub && (w === 'depth' || w === 'cannon_main' || w === 'cannon_sec')) && !(w === 'cannon_main' && def.len < 70))
    .map((w) => ({ id: w, gold: w === base ? 0 : WEAPON_PRICE[w] }));
}
// loadout with the player's slot swaps applied
export function slotLoadout(def, up = {}) { return def.loadout.map(([w, n], i) => [up.slots?.[i] && WEAPONS[up.slots[i]] ? up.slots[i] : w, n]); }

// ---- Ships -----------------------------------------------------------------
// loadout: [weaponId, mounts]  (mounts = barrels/launchers fired per salvo)
// design: parameters consumed by the procedural ship factory so every hull is unique
const S = (o) => o;
export const SHIPS = [
  // ===== A: PATROL BOATS =====
  S({ id: 'viper', name: 'Viper Fast Attack Boat', cat: 'A', len: 22, beam: 5.2, height: 7, speed: 34, accel: 7.5, turn: 1.25, hp: 450, armor: 8, armorType: 'steel', radar: 700, sonar: 0, stealth: 0.15, tierRank: 1, level: 1,
    cost: { gold: 0, tokens: 0 }, loadout: [['gun_small', 2], ['torpedo', 2]], desc: 'Starter boat. Blisteringly fast, paper-thin.',
    design: { bow: 0.6, flare: 0.5, tower: [{ x: 0.05, w: .5, l: .22, h: 1.1 }], turrets: [{ x: 0.3, s: 0.5, n: 1, k: 'gun' }], masts: [{ x: 0.05, h: 1.6 }], radar: [{ x: 0.05, t: 'dish' }], funnels: [], vls: [], stripe: 0xb5322b } }),
  S({ id: 'sentinel', name: 'Sentinel Coastal Patrol', cat: 'A', len: 32, beam: 6.8, height: 9, speed: 28, accel: 5.5, turn: 1.05, hp: 900, armor: 16, armorType: 'steel', radar: 1100, sonar: 600, stealth: 0.1, tierRank: 1, level: 2,
    cost: { gold: 4500, tokens: 0 }, loadout: [['cannon_sec', 1], ['gun_small', 2], ['depth', 1], ['drone', 1]], desc: 'Coastal workhorse with depth charges and a recon drone.',
    design: { bow: 0.5, flare: 0.4, tower: [{ x: -0.02, w: .62, l: .3, h: 1.4 }], turrets: [{ x: 0.32, s: 0.7, n: 1, k: 'gun' }, { x: -0.36, s: 0.45, n: 1, k: 'gun' }], masts: [{ x: -0.02, h: 2.2 }], radar: [{ x: -0.02, t: 'dish' }], funnels: [{ x: -0.18, s: .5 }], vls: [], stripe: 0x2f6f9f } }),
  S({ id: 'hornet', name: 'Hornet Missile Boat', cat: 'A', len: 38, beam: 7.4, height: 9, speed: 30, accel: 5.2, turn: 0.95, hp: 850, armor: 14, armorType: 'steel', radar: 1400, sonar: 0, stealth: 0.2, tierRank: 2, level: 3,
    cost: { gold: 9500, tokens: 0 }, loadout: [['gun_small', 2], ['missile', 2], ['ciws', 1]], desc: 'Missile racks on a fast hull.',
    design: { bow: 0.65, flare: 0.6, tower: [{ x: 0.12, w: .5, l: .26, h: 1.2 }], turrets: [{ x: 0.36, s: 0.55, n: 1, k: 'gun' }], masts: [{ x: 0.12, h: 2 }], radar: [{ x: 0.12, t: 'dome' }], funnels: [{ x: -0.1, s: .4 }], vls: [{ x: -0.22, n: 4, box: true }], stripe: 0xd4a017 } }),
  S({ id: 'bulwark', name: 'Bulwark Heavy Attack Craft', cat: 'A', len: 46, beam: 9.5, height: 11, speed: 25, accel: 4.2, turn: 0.8, hp: 1900, armor: 34, armorType: 'composite', radar: 1500, sonar: 500, stealth: 0.05, tierRank: 2, level: 4,
    cost: { gold: 17000, tokens: 2 }, loadout: [['cannon_sec', 2], ['missile', 2], ['torpedo', 2], ['ciws', 1]], desc: 'Armored brawler of the patrol fleet.',
    design: { bow: 0.45, flare: 0.3, tower: [{ x: -0.05, w: .7, l: .3, h: 1.6 }, { x: 0.08, w: .5, l: .15, h: 1.1 }], turrets: [{ x: 0.34, s: 0.8, n: 2, k: 'gun' }], masts: [{ x: -0.05, h: 2.4 }], radar: [{ x: -0.05, t: 'dome' }], funnels: [{ x: -0.22, s: .6 }], vls: [{ x: -0.34, n: 4, box: true }], stripe: 0x4a5d23 } }),
  // ===== B: FRIGATES =====
  S({ id: 'havoc', name: 'Havoc Light Frigate', cat: 'B', len: 72, beam: 10.5, height: 18, speed: 24, accel: 3.6, turn: 0.62, hp: 3300, armor: 48, armorType: 'steel', radar: 1900, sonar: 800, stealth: 0.1, tierRank: 3, level: 5,
    cost: { gold: 32000, tokens: 4 }, loadout: [['cannon_main', 1], ['gun_small', 2], ['missile', 4], ['ciws', 1]], desc: 'Balanced escort frigate.',
    design: { bow: 0.4, flare: 0.35, tower: [{ x: -0.08, w: .7, l: .26, h: 1.8 }], turrets: [{ x: 0.3, s: 1, n: 1, k: 'main' }], masts: [{ x: -0.08, h: 2.6 }, { x: -0.3, h: 1.6 }], radar: [{ x: -0.08, t: 'dome' }], funnels: [{ x: -0.24, s: .7 }], vls: [{ x: 0.08, n: 8, box: true }], helipad: true, stripe: 0x7a7a7a } }),
  S({ id: 'tempest', name: 'Tempest Advanced Frigate', cat: 'B', len: 88, beam: 12, height: 20, speed: 23, accel: 3.3, turn: 0.55, hp: 4600, armor: 65, armorType: 'composite', radar: 2400, sonar: 900, stealth: 0.2, tierRank: 4, level: 7,
    cost: { gold: 62000, tokens: 12 }, loadout: [['cannon_main', 1], ['missile', 6], ['torpedo', 2], ['ciws', 1], ['aa_gun', 1], ['drone', 1]], desc: 'Multi-role frigate with angular, low-signature hull.',
    design: { bow: 0.3, flare: 0.5, tower: [{ x: -0.04, w: .8, l: .32, h: 2.1, slope: true }], turrets: [{ x: 0.32, s: 1.05, n: 1, k: 'main' }], masts: [{ x: -0.04, h: 3 }], radar: [{ x: -0.04, t: 'array' }], funnels: [{ x: -0.26, s: .6 }], vls: [{ x: 0.12, n: 12, box: true }, { x: -0.38, n: 4, box: true }], helipad: true, stripe: 0x3c6e91 } }),
  S({ id: 'marlin', name: 'Marlin ASW Frigate', cat: 'B', len: 82, beam: 11.4, height: 19, speed: 22, accel: 3.3, turn: 0.6, hp: 4000, armor: 58, armorType: 'belt', radar: 2100, sonar: 2200, stealth: 0.12, tierRank: 3, level: 8,
    cost: { gold: 52000, tokens: 10 }, loadout: [['cannon_sec', 1], ['depth', 2], ['torpedo', 2], ['ciws', 1], ['drone', 1]], desc: 'Sub hunter: powerful sonar and depth charges.',
    design: { bow: 0.38, flare: 0.3, tower: [{ x: 0.0, w: .75, l: .3, h: 1.9 }, { x: -0.2, w: .5, l: .12, h: 1.2 }], turrets: [{ x: 0.34, s: 0.7, n: 1, k: 'gun' }], masts: [{ x: 0, h: 2.7 }], radar: [{ x: 0, t: 'dish' }, { x: -0.2, t: 'dome' }], funnels: [{ x: -0.3, s: .7 }], vls: [], helipad: true, sonarDome: true, stripe: 0x1f4e5f } }),
  // ===== C: DESTROYERS =====
  S({ id: 'aegis', name: 'Aegis Missile Destroyer', cat: 'C', len: 120, beam: 14.5, height: 26, speed: 21, accel: 2.8, turn: 0.46, hp: 7200, armor: 92, armorType: 'composite', radar: 3000, sonar: 1000, stealth: 0.15, tierRank: 5, level: 10,
    cost: { gold: 120000, tokens: 25 }, loadout: [['cannon_main', 1], ['missile', 8], ['cruise', 2], ['ciws', 2], ['aa_gun', 1]], desc: 'Missile-heavy destroyer.',
    design: { bow: 0.3, flare: 0.4, tower: [{ x: -0.1, w: .85, l: .22, h: 2.4, slope: true }, { x: 0.12, w: .6, l: .1, h: 1.3 }], turrets: [{ x: 0.36, s: 1.1, n: 1, k: 'main' }], masts: [{ x: -0.1, h: 3.1 }, { x: -0.32, h: 2 }], radar: [{ x: -0.1, t: 'array' }], funnels: [{ x: -0.26, s: .8 }, { x: -0.17, s: .8 }], vls: [{ x: 0.2, n: 16, box: true }, { x: -0.4, n: 8, box: true }], helipad: true, stripe: 0x30363d } }),
  S({ id: 'titan', name: 'Titan Heavy Destroyer', cat: 'C', len: 132, beam: 16.5, height: 27, speed: 20, accel: 2.5, turn: 0.4, hp: 9800, armor: 125, armorType: 'steel', radar: 2600, sonar: 900, stealth: 0.05, tierRank: 5, level: 12,
    cost: { gold: 165000, tokens: 35 }, loadout: [['cannon_main', 2], ['cannon_sec', 2], ['torpedo', 4], ['ciws', 2]], desc: 'Gun-armed heavy destroyer with twin main turrets.',
    design: { bow: 0.35, flare: 0.25, tower: [{ x: -0.02, w: .95, l: .3, h: 2.5 }], turrets: [{ x: 0.34, s: 1.2, n: 2, k: 'main' }, { x: 0.2, s: 1.0, n: 2, k: 'main' }, { x: -0.34, s: 0.85, n: 1, k: 'gun' }], masts: [{ x: -0.02, h: 3.3 }], radar: [{ x: -0.02, t: 'dish' }], funnels: [{ x: -0.16, s: 1 }, { x: -0.26, s: 1 }], vls: [], torpTubes: true, stripe: 0x6d3b2e } }),
  S({ id: 'phantom', name: 'Phantom Stealth Destroyer', cat: 'C', len: 118, beam: 18, height: 22, speed: 22, accel: 3, turn: 0.5, hp: 6600, armor: 82, armorType: 'reactive', radar: 3200, sonar: 1100, stealth: 0.5, tierRank: 6, level: 14,
    cost: { gold: 210000, tokens: 45 }, loadout: [['cannon_sec', 1], ['missile', 8], ['cruise', 4], ['torpedo', 2], ['ciws', 1]], desc: 'Low observable. Hard to detect, hits hard from afar.',
    design: { bow: 0.12, flare: 0.9, tower: [{ x: -0.05, w: 1.2, l: .4, h: 2.0, slope: true, stealth: true }], turrets: [{ x: 0.35, s: 0.8, n: 1, k: 'stealth' }], masts: [], radar: [{ x: -0.05, t: 'flat' }], funnels: [], vls: [{ x: 0.15, n: 12, box: true }, { x: -0.35, n: 8, box: true }], stripe: 0x14171c, dark: true } }),
  S({ id: 'sentry', name: 'Sentry Air-Defense Destroyer', cat: 'C', len: 125, beam: 15.5, height: 29, speed: 21, accel: 2.7, turn: 0.44, hp: 7600, armor: 96, armorType: 'composite', radar: 4000, sonar: 900, stealth: 0.1, tierRank: 5, level: 12,
    cost: { gold: 150000, tokens: 30 }, loadout: [['missile', 10], ['aa_gun', 2], ['ciws', 3], ['cannon_sec', 1], ['drone', 2]], desc: 'Huge radar and layered air defense; protects the fleet from missiles and aircraft.',
    design: { bow: 0.33, flare: 0.35, tower: [{ x: -0.04, w: .8, l: .24, h: 2.8 }, { x: 0.18, w: .6, l: .12, h: 1.6 }], turrets: [{ x: 0.37, s: .75, n: 1, k: 'gun' }], masts: [{ x: -0.04, h: 3.6 }], radar: [{ x: -0.04, t: 'array' }, { x: 0.18, t: 'dome' }, { x: -0.3, t: 'dish' }], funnels: [{ x: -0.22, s: .8 }], vls: [{ x: 0.3, n: 16, box: true }, { x: -0.38, n: 12, box: true }], helipad: true, stripe: 0x244a75 } }),
  // ===== D: GIANT WARSHIPS =====
  S({ id: 'dreadnought', name: 'Dreadnought Battleship', cat: 'D', len: 195, beam: 28, height: 38, speed: 16, accel: 1.6, turn: 0.26, hp: 22000, armor: 230, armorType: 'steel', radar: 3000, sonar: 0, stealth: -0.1, tierRank: 7, level: 18,
    cost: { gold: 420000, tokens: 80 }, loadout: [['cannon_main', 3], ['cannon_sec', 4], ['missile', 4], ['ciws', 2], ['aa_gun', 2]], desc: 'Classic big-gun battleship.',
    design: { bow: 0.3, flare: 0.3, tower: [{ x: -0.04, w: .75, l: .16, h: 2.8, pagoda: true }], turrets: [{ x: 0.36, s: 1.6, n: 3, k: 'main' }, { x: 0.22, s: 1.6, n: 3, k: 'main' }, { x: -0.28, s: 1.6, n: 3, k: 'main' }, { x: -0.38, s: 1.5, n: 3, k: 'main' }], masts: [{ x: -0.04, h: 4 }, { x: -0.2, h: 2.4 }], radar: [{ x: -0.04, t: 'array' }], funnels: [{ x: -0.13, s: 1.5 }, { x: -0.19, s: 1.5 }], vls: [{ x: 0.08, n: 8, box: true }], secondary: 6, helipad: true, stripe: 0x5b5f66 } }),
  S({ id: 'bastion', name: 'Bastion Heavy Armored Battleship', cat: 'D', len: 220, beam: 34, height: 40, speed: 14.5, accel: 1.3, turn: 0.22, hp: 31000, armor: 330, armorType: 'composite', radar: 3200, sonar: 0, stealth: -0.15, tierRank: 8, level: 21,
    cost: { gold: 650000, tokens: 120 }, loadout: [['cannon_main', 4], ['cannon_sec', 6], ['missile', 6], ['ciws', 3], ['aa_gun', 2]], desc: 'Thickest belt armor in the fleet. Slow and terrifying.',
    design: { bow: 0.5, flare: 0.15, tower: [{ x: -0.02, w: .85, l: .2, h: 3.0, pagoda: true }, { x: 0.1, w: .6, l: .1, h: 1.6 }], turrets: [{ x: 0.37, s: 1.8, n: 2, k: 'main' }, { x: 0.25, s: 1.8, n: 2, k: 'main' }, { x: 0.12, s: 1.8, n: 2, k: 'main' }, { x: -0.3, s: 1.8, n: 2, k: 'main' }, { x: -0.4, s: 1.8, n: 2, k: 'main' }], masts: [{ x: -0.02, h: 4.4 }], radar: [{ x: -0.02, t: 'array' }, { x: -0.34, t: 'dish' }], funnels: [{ x: -0.12, s: 1.7 }, { x: -0.2, s: 1.7 }], vls: [{ x: 0.0, n: 12, box: true }], secondary: 8, armorBelt: true, stripe: 0x4c4f3c } }),
  S({ id: 'atomic', name: 'Atomic Nuclear Battle Cruiser', cat: 'D', len: 245, beam: 30, height: 42, speed: 19, accel: 2.2, turn: 0.3, hp: 35000, armor: 270, armorType: 'reactive', radar: 4200, sonar: 1200, stealth: -0.05, tierRank: 9, level: 24,
    cost: { gold: 980000, tokens: 170 }, loadout: [['cannon_main', 3], ['missile', 12], ['cruise', 6], ['ciws', 3], ['aa_gun', 2], ['drone', 2]], desc: 'Nuclear-powered. Fast for its size, packed with missiles.',
    design: { bow: 0.22, flare: 0.55, tower: [{ x: -0.06, w: .9, l: .22, h: 3.2, slope: true }, { x: 0.14, w: .65, l: .12, h: 1.8, slope: true }], turrets: [{ x: 0.38, s: 1.5, n: 3, k: 'main' }, { x: -0.38, s: 1.4, n: 2, k: 'main' }], masts: [{ x: -0.06, h: 4.6 }], radar: [{ x: -0.06, t: 'array' }, { x: 0.14, t: 'dome' }], funnels: [], vls: [{ x: 0.25, n: 24, box: true }, { x: -0.22, n: 24, box: true }], nuclear: true, helipad: true, stripe: 0x1d6f42 } }),
  S({ id: 'leviathan', name: 'Leviathan Legendary Battleship', cat: 'D', len: 275, beam: 40, height: 48, speed: 13, accel: 1.1, turn: 0.19, hp: 52000, armor: 430, armorType: 'composite', radar: 4500, sonar: 1500, stealth: -0.25, tierRank: 10, level: 28,
    cost: { gold: 1500000, tokens: 260 }, loadout: [['cannon_main', 4], ['cannon_sec', 8], ['missile', 16], ['cruise', 6], ['torpedo', 4], ['ciws', 4], ['aa_gun', 4], ['drone', 2]], desc: 'Legendary titan. Four heavy turret groups, missile decks, enormous armor.',
    design: { bow: 0.25, flare: 0.35, tower: [{ x: -0.04, w: 1, l: .2, h: 3.6, pagoda: true }, { x: 0.1, w: .8, l: .12, h: 2.0 }, { x: -0.18, w: .7, l: .1, h: 1.8 }], turrets: [{ x: 0.4, s: 2.1, n: 4, k: 'main' }, { x: 0.28, s: 2.1, n: 4, k: 'main' }, { x: 0.16, s: 1.8, n: 3, k: 'main' }, { x: -0.3, s: 2.1, n: 4, k: 'main' }, { x: -0.42, s: 2.1, n: 4, k: 'main' }], masts: [{ x: -0.04, h: 5.2 }, { x: -0.24, h: 3.2 }], radar: [{ x: -0.04, t: 'array' }, { x: -0.18, t: 'dome' }, { x: 0.1, t: 'dish' }], funnels: [{ x: -0.1, s: 2 }, { x: -0.15, s: 2 }], vls: [{ x: 0.05, n: 24, box: true }, { x: -0.36, n: 16, box: true }], secondary: 10, armorBelt: true, helipad: true, legendary: true, stripe: 0xb8860b } }),
  // ===== E: AIRCRAFT CARRIERS =====
  S({ id: 'falcon', name: 'Falcon Light Aircraft Carrier', cat: 'E', len: 210, beam: 34, height: 36, speed: 17, accel: 1.5, turn: 0.22, hp: 15500, armor: 150, armorType: 'steel', radar: 4000, sonar: 0, stealth: -0.1, tierRank: 8, level: 25,
    cost: { gold: 780000, tokens: 140 }, loadout: [['aircraft', 1], ['aa_gun', 2], ['ciws', 3], ['missile', 4]], hangar: 6, desc: 'Light carrier with a short flight deck.',
    design: { bow: 0.4, flare: 0.2, deck: 'carrier', islandX: 0.18, tower: [{ x: 0.18, w: .3, l: .1, h: 2.6, side: 1 }], turrets: [], masts: [{ x: 0.18, h: 3.4, side: 1 }], radar: [{ x: 0.18, t: 'array', side: 1 }], funnels: [], vls: [], stripe: 0x6b7280, ski: true } }),
  S({ id: 'colossus', name: 'Colossus Heavy Aircraft Carrier', cat: 'E', len: 290, beam: 44, height: 44, speed: 15, accel: 1.2, turn: 0.17, hp: 27000, armor: 230, armorType: 'composite', radar: 4500, sonar: 0, stealth: -0.2, tierRank: 9, level: 28,
    cost: { gold: 1250000, tokens: 210 }, loadout: [['aircraft', 1], ['aa_gun', 3], ['ciws', 4], ['missile', 6], ['drone', 2]], hangar: 10, desc: 'Big-deck carrier with angled flight deck.',
    design: { bow: 0.35, flare: 0.25, deck: 'carrier', angled: true, islandX: 0.12, tower: [{ x: 0.12, w: .34, l: .1, h: 3.2, side: 1 }, { x: 0.02, w: .25, l: .06, h: 2.2, side: 1 }], turrets: [], masts: [{ x: 0.12, h: 4.2, side: 1 }], radar: [{ x: 0.12, t: 'array', side: 1 }, { x: 0.02, t: 'dome', side: 1 }], funnels: [], vls: [], stripe: 0x3d4452 } }),
  S({ id: 'poseidon', name: 'Poseidon Nuclear Supercarrier', cat: 'E', len: 335, beam: 52, height: 50, speed: 17, accel: 1.4, turn: 0.2, hp: 42000, armor: 300, armorType: 'reactive', radar: 5200, sonar: 0, stealth: -0.3, tierRank: 10, level: 32,
    cost: { gold: 2000000, tokens: 320 }, loadout: [['aircraft', 1], ['aa_gun', 4], ['ciws', 5], ['missile', 8], ['drone', 3]], hangar: 16, nuclear: true, desc: 'The ultimate flagship. Sixteen aircraft, nuclear powered.',
    design: { bow: 0.3, flare: 0.3, deck: 'carrier', angled: true, islandX: 0.1, tower: [{ x: 0.1, w: .4, l: .12, h: 3.6, side: 1 }, { x: -0.02, w: .3, l: .07, h: 2.4, side: 1 }], turrets: [], masts: [{ x: 0.1, h: 5 }], radar: [{ x: 0.1, t: 'array', side: 1 }, { x: -0.02, t: 'dome', side: 1 }, { x: 0.22, t: 'dish', side: 1 }], funnels: [], vls: [], nuclear: true, stripe: 0xb8860b } }),
  // ===== F: SUBMARINES =====
  S({ id: 'barracuda', name: 'Barracuda Attack Submarine', cat: 'F', len: 72, beam: 9, height: 12, speed: 18, accel: 2.4, turn: 0.5, hp: 3100, armor: 42, armorType: 'pressure', radar: 1200, sonar: 2000, stealth: 0.45, tierRank: 4, level: 14, sub: true, maxDepth: 90, subSpeed: 0.85,
    cost: { gold: 95000, tokens: 20 }, loadout: [['torpedo', 4], ['missile', 2]], desc: 'Quiet diesel-electric hunter.',
    design: { sub: true, sail: { x: 0.08, w: 0.9, l: 0.12, h: 1.4 }, fins: 'x', prop: 1, stripe: 0x203040 } }),
  S({ id: 'nautilus', name: 'Nautilus Nuclear Submarine', cat: 'F', len: 112, beam: 13, height: 16, speed: 20, accel: 2.0, turn: 0.4, hp: 6600, armor: 85, armorType: 'pressure', radar: 1500, sonar: 2800, stealth: 0.35, tierRank: 6, level: 20, sub: true, maxDepth: 130, subSpeed: 0.95, nuclear: true,
    cost: { gold: 330000, tokens: 60 }, loadout: [['torpedo', 6], ['cruise', 4], ['missile', 2]], desc: 'Nuclear boat: huge torpedo bay and cruise missiles.',
    design: { sub: true, sail: { x: 0.12, w: 1.1, l: 0.14, h: 2.0 }, fins: '+', prop: 1, vlsBack: true, stripe: 0x2c3e50 } }),
  S({ id: 'shadow', name: 'Shadow Advanced Stealth Submarine', cat: 'F', len: 96, beam: 11.5, height: 14, speed: 17, accel: 2.2, turn: 0.45, hp: 5200, armor: 70, armorType: 'pressure', radar: 1600, sonar: 3200, stealth: 0.7, tierRank: 8, level: 24, sub: true, maxDepth: 150, subSpeed: 1.0,
    cost: { gold: 640000, tokens: 110 }, loadout: [['torpedo', 6], ['missile', 4], ['drone', 2]], desc: 'Nearly undetectable. Pump-jet propulsion.',
    design: { sub: true, sail: { x: 0.05, w: 0.8, l: 0.16, h: 1.2 }, fins: 'x', pump: true, prop: 0, stripe: 0x0b0f14, dark: true } }),
];
// ---- Expansion hulls (GLB art; the procedural `design` is cloned from a similar base and only used as fallback / far LOD)
const V = (base, o) => { const b = SHIPS.find((x) => x.id === base); return { ...b, ...o, design: { ...b.design, ...(o.design || {}) } }; };
SHIPS.push(
  V('tempest', { id: 'corsair', name: 'Corsair Railgun Corvette', cat: 'B', len: 78, beam: 11, height: 17, speed: 27, accel: 4, turn: 0.7, hp: 3900, armor: 56, tierRank: 4, level: 9,
    cost: { gold: 78000, tokens: 14 }, loadout: [['railgun', 1], ['gun_small', 2], ['harpoon', 2], ['laser', 1]], desc: 'Fast corvette carrying an experimental naval railgun and a laser point-defence turret.' }),
  V('marlin', { id: 'mercy', name: 'Mercy Hospital Support Ship', cat: 'B', len: 104, beam: 17, height: 22, speed: 17, accel: 2, turn: 0.4, hp: 9800, armor: 110, tierRank: 4, level: 9, radar: 2200, sonar: 1600,
    cost: { gold: 70000, tokens: 12 }, loadout: [['gun_small', 2], ['aa_gun', 2], ['searam', 1]], desc: 'Huge, tough, lightly armed relief ship. Slow but very hard to sink.' }),
  V('aegis', { id: 'frostbreaker', name: 'Frostbreaker Arctic Icebreaker', cat: 'C', len: 118, beam: 22, height: 26, speed: 16, accel: 2.2, turn: 0.4, hp: 14500, armor: 190, armorType: 'composite', tierRank: 5, level: 11, stealth: 0.05,
    cost: { gold: 150000, tokens: 28 }, loadout: [['cannon_sec', 2], ['gun_small', 2], ['aa_gun', 2], ['ciws', 1]], desc: 'Reinforced bow shrugs off ice. Built for the Arctic, tanky everywhere.' }),
  V('titan', { id: 'valkyrie', name: 'Valkyrie Missile Cruiser', cat: 'C', len: 150, beam: 19, height: 30, speed: 20, accel: 2.4, turn: 0.38, hp: 12500, armor: 150, tierRank: 7, level: 17, radar: 3600,
    cost: { gold: 380000, tokens: 60 }, loadout: [['cannon_main', 1], ['harpoon', 4], ['missile', 12], ['searam', 2], ['laser', 1], ['drone', 1]], desc: 'Long-range cruiser: Harpoons, a missile battery, SeaRAM and a laser.' }),
  V('atomic', { id: 'landfall', name: 'Landfall Amphibious Assault Ship', cat: 'D', len: 235, beam: 36, height: 40, speed: 15, accel: 1.4, turn: 0.22, hp: 34000, armor: 300, tierRank: 8, level: 22, radar: 3800,
    cost: { gold: 900000, tokens: 150 }, loadout: [['cannon_sec', 4], ['missile', 12], ['harpoon', 4], ['ciws', 3], ['laser', 2], ['drone', 3]], desc: 'Floating fortress with a hangar deck and a heavy missile screen.' }),
);
// Hull size: everything (physics, hits, models, camera) derives from len/beam/height, so scaling here keeps it all consistent.
export const SIZE_MUL = 2.3;
for (const sh of SHIPS) { sh.len = Math.round(sh.len * SIZE_MUL); sh.beam = +(sh.beam * SIZE_MUL).toFixed(1); sh.height = Math.round(sh.height * SIZE_MUL); }
export const SHIP_BY_ID = Object.fromEntries(SHIPS.map((s) => [s.id, s]));
export const CATEGORIES = { A: 'Patrol Boats', B: 'Frigates', C: 'Destroyers', D: 'Giant Warships', E: 'Aircraft Carriers', F: 'Submarines' };
// Level at which each category unlocks (ship.level is the per-ship gate; this is the category gate)
export const CAT_UNLOCK = { A: 1, B: 5, C: 10, D: 18, E: 25, F: 14 };

// ---- Progression ----------------------------------------------------------
export const MAX_LEVEL = 40;
export const xpForLevel = (lvl) => Math.round(120 * Math.pow(lvl, 1.55));      // xp needed to go lvl -> lvl+1
export function levelFromXp(xp) { let l = 1; let need = xpForLevel(1); while (xp >= need && l < MAX_LEVEL) { xp -= need; l++; need = xpForLevel(l); } return { level: l, into: xp, need: l >= MAX_LEVEL ? 1 : need }; }
export const shipSlots = (lvl) => 3 + Math.floor(lvl / 5);
export const REGION_UNLOCK = { azure: 1, storm: 4, mist: 8, crimson: 3, abyss: 14, trench: 20, restricted: 15 };
export const BEGINNER_LEVEL = 3;                 // players below this level are immune to PvP damage (and can't deal it)

// ---- Quests / achievements ------------------------------------------------
export const DAILY_QUESTS = [
  { id: 'd_kills',   title: 'Sink 8 enemy vessels',      stat: 'kills',     goal: 8,  gold: 3000, tokens: 1, xp: 200 },
  { id: 'd_damage',  title: 'Deal 8,000 damage',          stat: 'damage',    goal: 8000, gold: 2500, tokens: 0, xp: 150 },
  { id: 'd_miss',    title: 'Complete 2 missions',        stat: 'missions',  goal: 2,  gold: 4000, tokens: 2, xp: 250 },
  { id: 'd_sail',    title: 'Sail 15 km',                 stat: 'sailed',    goal: 15000, gold: 2000, tokens: 0, xp: 120 },
  { id: 'd_pvp',     title: 'Win 1 PvP duel',             stat: 'pvpKills',  goal: 1,  gold: 3500, tokens: 2, xp: 250 },
];
export const WEEKLY_QUESTS = [
  { id: 'w_kills',   title: 'Sink 60 enemy vessels',      stat: 'kills',     goal: 60, gold: 25000, tokens: 10, xp: 1500 },
  { id: 'w_miss',    title: 'Complete 12 missions',       stat: 'missions',  goal: 12, gold: 30000, tokens: 14, xp: 1800 },
  { id: 'w_boss',    title: 'Contribute to 1 boss kill',  stat: 'bossKills', goal: 1,  gold: 40000, tokens: 25, xp: 2500 },
  { id: 'w_terr',    title: 'Hold territory for 10 min',  stat: 'territory', goal: 600, gold: 30000, tokens: 12, xp: 1500 },
];
export const ACHIEVEMENTS = [
  { id: 'a_first',  title: 'First Blood',           stat: 'kills',      goal: 1,    gold: 1000,  tokens: 1 },
  { id: 'a_k25',    title: 'Sea Wolf (25 kills)',   stat: 'kills',      goal: 25,   gold: 6000,  tokens: 3 },
  { id: 'a_k250',   title: 'Admiral (250 kills)',   stat: 'kills',      goal: 250,  gold: 60000, tokens: 25 },
  { id: 'a_pvp10',  title: 'Duelist (10 PvP wins)', stat: 'pvpKills',   goal: 10,   gold: 15000, tokens: 8 },
  { id: 'a_win10',  title: 'Victor (10 victories)', stat: 'wins',       goal: 10,   gold: 12000, tokens: 6 },
  { id: 'a_miss10', title: 'Mission Runner',        stat: 'missions',   goal: 10,   gold: 10000, tokens: 5 },
  { id: 'a_explr',  title: 'Cartographer (8 sites)',stat: 'discoveries',goal: 8,    gold: 15000, tokens: 8 },
  { id: 'a_boss',   title: 'Giant Slayer',          stat: 'bossKills',  goal: 1,    gold: 50000, tokens: 40 },
  { id: 'a_tier5',  title: 'Heavy Metal (tier 5 ship)', stat: 'maxTier',goal: 5,    gold: 20000, tokens: 10 },
  { id: 'a_tier10', title: 'Legend (tier 10 ship)', stat: 'maxTier',    goal: 10,   gold: 150000,tokens: 80 },
];
export const LOGIN_REWARDS = [ // 7-day cycle
  { gold: 1500, tokens: 0 }, { gold: 2000, tokens: 0 }, { gold: 2500, tokens: 1 }, { gold: 3000, tokens: 1 },
  { gold: 4000, tokens: 2 }, { gold: 5000, tokens: 2 }, { gold: 10000, tokens: 5 },
];
export const START_GOLD = 6000;
export const START_TOKENS = 0;

// ---- Missions (14 activity types) ----------------------------------------------
export const MISSION_KINDS = {
  recon:      { n: 1,  name: 'Enemy Reconnaissance', icon: '🛰' },
  patrol:     { n: 2,  name: 'Patrol Mission', icon: '🧭' },
  convoy:     { n: 3,  name: 'Cargo Convoy Protection', icon: '🚢' },
  rescue:     { n: 4,  name: 'Rescue Operation', icon: '🛟' },
  pirates:    { n: 5,  name: 'Pirate Fleet Elimination', icon: '☠' },
  basedef:    { n: 6,  name: 'Naval Base Defence', icon: '🏰' },
  explore:    { n: 7,  name: 'Island Exploration', icon: '🏝' },
  subdetect:  { n: 8,  name: 'Submarine Detection', icon: '📡' },
  fleet:      { n: 9,  name: 'Enemy Fleet Destruction', icon: '💥' },
  treasure:   { n: 10, name: 'Treasure Hunting', icon: '💰' },
  survival:   { n: 11, name: 'Survival Battle', icon: '🔥' },
  boss:       { n: 12, name: 'Giant Boss Ship Battle', icon: '👹' },
  allianceop: { n: 13, name: 'Alliance Operation', icon: '🤝' },
  domination: { n: 14, name: 'Territory Domination', icon: '🚩' },
  salvage:    { n: 15, name: 'Wreck Salvage', icon: '⚓' },
};
// difficulty 1..5 ; reward scales
export const MISSIONS = [
  { id: 'recon1',   kind: 'recon',    title: 'Eyes On The Strait',       diff: 1, minLevel: 1,  time: 600, desc: 'Fly your radar past 3 recon waypoints and report back.', obj: 'Reach 3 recon waypoints', gold: 2200, tokens: 0, xp: 160 },
  { id: 'recon2',   kind: 'recon',    title: 'Deep Recon: Skull Waters', diff: 3, minLevel: 8,  time: 780, desc: 'Scout pirate waters near Skull Island.', obj: 'Reach 4 recon waypoints', gold: 9000, tokens: 2, xp: 520 },
  { id: 'patrol1',  kind: 'patrol',   title: 'Harbor Patrol',            diff: 1, minLevel: 1,  time: 600, desc: 'Run a loop around the starter bay.', obj: 'Reach 4 patrol points', gold: 2000, tokens: 0, xp: 140 },
  { id: 'patrol2',  kind: 'patrol',   title: 'Grand Circuit',            diff: 2, minLevel: 4,  time: 900, desc: 'Long patrol across several regions.', obj: 'Reach 6 patrol points', gold: 5200, tokens: 1, xp: 320 },
  { id: 'convoy1',  kind: 'convoy',   title: 'Merchant Run',             diff: 2, minLevel: 3,  time: 720, desc: 'Escort cargo ships to Port Haven. Pirates will strike.', obj: 'Get 2 cargo ships to port', gold: 6000, tokens: 1, xp: 380 },
  { id: 'convoy2',  kind: 'convoy',   title: 'Oil Convoy',               diff: 4, minLevel: 12, time: 900, desc: 'Tanker convoy through hostile waters.', obj: 'Get 2 tankers to port', gold: 22000, tokens: 5, xp: 1100 },
  { id: 'rescue1',  kind: 'rescue',   title: 'Mayday: Lifeboats',        diff: 1, minLevel: 2,  time: 600, desc: 'Find and reach two lifeboats.', obj: 'Rescue 2 lifeboats', gold: 2800, tokens: 0, xp: 200 },
  { id: 'rescue2',  kind: 'rescue',   title: 'Storm Survivors',          diff: 3, minLevel: 8,  time: 700, desc: 'Reach survivors inside the Storm Coast.', obj: 'Rescue 3 lifeboats', gold: 10500, tokens: 2, xp: 640 },
  { id: 'pirates1', kind: 'pirates',  title: 'Clear The Cove',           diff: 1, minLevel: 1,  time: 600, desc: 'Sink the pirate skiffs.', obj: 'Sink 4 pirate boats', gold: 2500, tokens: 0, xp: 220 },
  { id: 'pirates2', kind: 'pirates',  title: 'Pirate Armada',            diff: 3, minLevel: 6,  time: 840, desc: 'A full pirate flotilla with frigates.', obj: 'Sink 8 pirate vessels', gold: 11000, tokens: 3, xp: 700 },
  { id: 'basedef1', kind: 'basedef',  title: 'Hold Fort Anchor',         diff: 3, minLevel: 7,  time: 480, desc: 'Defend the naval base from raiders.', obj: 'Destroy all attackers, stay near base', gold: 9500, tokens: 2, xp: 600 },
  { id: 'explore1', kind: 'explore',  title: 'Uncharted Isles',          diff: 1, minLevel: 2,  time: 900, desc: 'Visit three islands to chart them.', obj: 'Chart 3 islands', gold: 3200, tokens: 1, xp: 220 },
  { id: 'subdet1',  kind: 'subdetect',title: 'Silent Hunter',            diff: 3, minLevel: 8,  time: 720, desc: 'Locate and destroy a hostile submarine. Use sonar!', obj: 'Destroy 1 hostile submarine', gold: 12000, tokens: 3, xp: 760 },
  { id: 'fleet1',   kind: 'fleet',    title: 'Hostile Task Force',       diff: 3, minLevel: 7,  time: 840, desc: 'Sink an enemy task force.', obj: 'Sink 5 enemy warships', gold: 13000, tokens: 3, xp: 820 },
  { id: 'fleet2',   kind: 'fleet',    title: 'Battle Fleet',             diff: 5, minLevel: 18, time: 1000, desc: 'Destroyers and cruisers in line-ahead.', obj: 'Sink 7 enemy warships', gold: 60000, tokens: 15, xp: 2600 },
  { id: 'treas1',   kind: 'treasure', title: 'Dead Man\'s Chest',        diff: 2, minLevel: 3,  time: 900, desc: 'Follow the map to buried chests.', obj: 'Find 3 treasure chests', gold: 8000, tokens: 2, xp: 380 },
  { id: 'treas2',   kind: 'treasure', title: 'Abyssal Vault',            diff: 4, minLevel: 14, time: 900, desc: 'Submarine-only vault in the Abyss.', obj: 'Reach 3 vaults (dive!)', gold: 30000, tokens: 8, xp: 1300, needsSub: true },
  { id: 'surv1',    kind: 'survival', title: 'Last Stand',               diff: 2, minLevel: 3,  time: 300, desc: 'Survive waves of pirates for 5 minutes.', obj: 'Survive 300 s', gold: 5500, tokens: 1, xp: 420 },
  { id: 'surv2',    kind: 'survival', title: 'Gauntlet',                 diff: 5, minLevel: 15, time: 420, desc: 'Brutal waves of warships.', obj: 'Survive 420 s', gold: 40000, tokens: 10, xp: 1900 },
  { id: 'boss1',    kind: 'boss',     title: 'Hunt The Iron Colossus',   diff: 5, minLevel: 12, time: 1200, desc: 'Take on the giant boss ship. Bring friends.', obj: 'Destroy the Iron Colossus', gold: 50000, tokens: 40, xp: 3000 },
  { id: 'ally1',    kind: 'allianceop', title: 'Joint Operation',        diff: 3, minLevel: 5,  time: 900, desc: 'Alliance members destroy a task force together (needs alliance).', obj: 'Sink 8 enemy ships (shared with alliance)', gold: 14000, tokens: 4, xp: 800, needsAlliance: true },
  { id: 'dom1',     kind: 'domination', title: 'Flag The Isles',         diff: 3, minLevel: 6,  time: 900, desc: 'Hold a capture zone for 120 seconds.', obj: 'Hold zone 120 s', gold: 10000, tokens: 3, xp: 650 },
];
MISSIONS.push(
  { id: 'mon1', kind: 'boss', monster: 'abyssal_angler', title: 'Light In The Deep', diff: 3, minLevel: 6, time: 900, desc: 'An Abyssal Angler lures ships with its glowing lure. Find it on your radar (purple skull) and sink it.', obj: 'Destroy the Abyssal Angler', gold: 14000, tokens: 3, xp: 800 },
  { id: 'mon2', kind: 'boss', monster: 'sea_serpent', title: 'Serpent Of The Strait', diff: 4, minLevel: 10, time: 1000, desc: 'A giant Sea Serpent is hunting merchant lanes. Chase it down.', obj: 'Destroy the Sea Serpent', gold: 26000, tokens: 5, xp: 1300 },
  { id: 'mon3', kind: 'boss', monster: 'kraken', title: 'Wrath Of The Kraken', diff: 5, minLevel: 14, time: 1100, desc: 'The Kraken drags ships under. Bring missiles and friends.', obj: 'Destroy the Kraken', gold: 48000, tokens: 8, xp: 2200 },
  { id: 'mon4', kind: 'boss', monster: 'titan_crab', title: 'Titan Of The Shallows', diff: 4, minLevel: 10, time: 1000, desc: 'A armoured Titan Crab guards the reefs. Hit its soft joints.', obj: 'Destroy the Titan Crab', gold: 30000, tokens: 5, xp: 1400 },
  { id: 'arc_rescue', kind: 'rescue', title: 'Atlantic Survivors', diff: 3, minLevel: 8, time: 780, desc: 'Lifeboats from the RMS Atlantic are adrift in Iceberg Alley. Watch the ice.', obj: 'Rescue 3 lifeboats', gold: 12000, tokens: 3, xp: 700, wp: 'arctic_rescue', n: 3 },
  { id: 'arc_escort', kind: 'convoy', title: 'Mercy Run', diff: 3, minLevel: 10, time: 900, desc: 'Escort the hospital ship MV Mercy and a relief freighter through the Arctic to the wreck site. Pirates will ambush.', obj: 'Get Mercy and the freighter to the wreck', gold: 26000, tokens: 6, xp: 1300, route: 'arctic' },
  { id: 'arc_icebreak', kind: 'patrol', title: 'Breaking The Ice', diff: 4, minLevel: 10, time: 900, desc: 'Icebreaker only: cut a route through the densest ice field and Frozen Straits.', obj: 'Reach 5 ice-route points', gold: 30000, tokens: 7, xp: 1500, wp: 'arctic_ice', n: 5, needsShip: 'frostbreaker' },
  { id: 'arc_salvage', kind: 'salvage', title: 'Wreck Of The Atlantic', diff: 3, minLevel: 12, time: 900, desc: 'Hold station over the wreck while divers salvage her vault. Raiders smell blood. Fastest runs make the salvage board.', obj: 'Stay near the wreck at low speed for 60 s', gold: 28000, tokens: 6, xp: 1400 },
  { id: 'arc_fog', kind: 'boss', title: 'The Fog Wraith', diff: 5, minLevel: 16, time: 1200, desc: 'A stealth cruiser hunts ships in Iceberg Alley, and the fog is closing in. It sees you long before you see it.', obj: 'Destroy the Fog Wraith', gold: 70000, tokens: 50, xp: 3600, boss: 'fog_wraith' },
);
// Plain-language "what do I actually do" for each mission kind (shown in the mission list and the in-battle tracker).
export const MISSION_HOW = {
  recon: 'Sail to each GREEN marker and stay inside its circle until it turns done. Watch for enemy patrols near the markers.',
  patrol: 'Sail through the GREEN markers one after another. Order does not matter; the HUD points to the next one.',
  convoy: 'Cargo ships (blue) follow a route to port. Stay close, sink pirates that attack them. Lose too many ships and the mission fails.',
  rescue: 'Drive close to each lifeboat (orange) and stay beside it a few seconds. Slow down when you arrive.',
  pirates: 'Hunt the red pirate boats. Lock on (◎), pick Guns, aim with the scope (🔭) and fire. Every sunk boat counts.',
  basedef: 'Stay near the base marker and destroy every attacker before they wear the base down.',
  explore: 'Sail close to each marked island to chart it. Stay away from the cliffs.',
  subdetect: 'A hostile submarine hides below the surface. Use SONAR (((•))) to find it, then drop depth charges or torpedoes.',
  fleet: 'Sink the red enemy warships. Use missiles/torpedoes for big ships and keep moving so they miss.',
  treasure: 'Sail to each marker and stay on it to dig up the chest.',
  survival: 'Waves of enemies keep coming. Stay alive until the timer reaches zero. Repair in a safe harbour if you can.',
  boss: 'One giant ship with several parts. Shoot its weapon turrets first, then the engine. Bring friends.',
  allianceop: 'Fight together with your alliance: everyone\'s kills count toward the shared goal.',
  domination: 'Drive into the capture circle and stay inside it until the bar fills. Push enemies out.',
  salvage: 'Park inside the wreck circle and keep your speed low until the salvage bar is full.',
};
export const MISSION_BY_ID = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

// Story campaign: finish the chapters in any order; each win plays the next briefing. Clearing the last one pays a one-time bonus.
export const CAMPAIGN = {
  id: 'tidebreaker', title: 'Operation Tidebreaker', bonus: { gold: 60000, tokens: 12, xp: 3000 },
  chapters: [
    { m: 'patrol1', story: 'Chapter 1 - Shake Down: Fleet Command wants the starter bay swept before the convoys sail.' },
    { m: 'pirates1', story: 'Chapter 2 - The Cove: Pirate skiffs are raiding the shipping lane. Burn them out.' },
    { m: 'convoy1', story: 'Chapter 3 - Merchant Run: Escort the cargo ships to Port Haven. Raiders will strike.' },
    { m: 'mon1', story: 'Chapter 4 - Light In The Deep: Something huge is luring ships with a glowing lure. Find it on the radar.' },
    { m: 'fleet1', story: 'Chapter 5 - Task Force: The pirates have an enemy navy behind them. Break the task force.' },
    { m: 'mon3', story: 'Final Chapter - The Kraken: The source of the attacks rises. End Operation Tidebreaker.' },
  ],
};

// ---- Balance pass (applied once at load, shared by client + server) ----
// Missiles / torpedoes / aircraft hit much harder; guns a bit harder; every reload is quicker. Monster weapons are left alone.
for (const w of Object.values(WEAPONS)) {
  if (w.monster) continue;
  const k = w.kind === 'missile' || w.kind === 'torpedo' || w.kind === 'aircraft' || w.kind === 'depth' ? 2.4 : w.kind === 'gun' ? 1.5 : 1;
  w.dmg = Math.round(w.dmg * k); if (w.aoe) w.aoe = Math.round(w.aoe * 1.3);
  if (w.kind !== 'ciws' && w.kind !== 'aa' && w.reload > 0.6) w.reload = +(w.reload * 0.45).toFixed(2);
}
// Every combat ship gets a proper surface battery, a missile rack and (big ships) torpedoes + long-range strike weapons.
const CIVIL = new Set(['mercy']);
for (const sh of SHIPS) {
  if (CIVIL.has(sh.id)) continue; const L = sh.loadout, has = (...ids) => L.some(([w]) => ids.includes(w)), sub = sh.cat === 'F' || sh.design?.sub;
  if (sub) { if (!has('missile', 'cruise', 'harpoon')) L.push(['missile', 2]); continue; }
  if (!has('cannon_main', 'cannon_sec', 'railgun')) L.push([sh.len >= 200 ? 'cannon_main' : 'cannon_sec', sh.len >= 200 ? 2 : 1]);
  if (sh.len >= 200 && !has('cannon_main', 'railgun')) L.push(['cannon_main', 2]);
  if (sh.len >= 250 && !has('railgun')) L.push(['railgun', 1]);
  if (!has('gun_small')) L.push(['gun_small', 2]);
  if (!has('missile')) L.push(['missile', sh.len >= 200 ? 6 : 2]);
  if (sh.len >= 150 && !has('torpedo')) L.push(['torpedo', 2]);
  if (sh.len >= 250 && !has('harpoon', 'cruise')) L.push(['harpoon', 4]);
}
