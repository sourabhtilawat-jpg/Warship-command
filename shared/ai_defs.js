// AI-only hulls (pirates, enemy fleets, convoy ships, boss). Same schema as player ships.
import { SHIPS, SHIP_BY_ID } from './data.js';

export const AI_DEFS = {
  pirate_skiff: { id: 'pirate_skiff', name: 'Pirate Skiff', cat: 'A', len: 18, beam: 4.6, height: 6, speed: 26, accel: 6, turn: 1.2, hp: 320, armor: 5, armorType: 'steel', radar: 900, sonar: 0, stealth: 0.1, tierRank: 1, level: 1,
    loadout: [['gun_small', 1]], bounty: { gold: 260, tokens: 0, xp: 40 },
    design: { bow: 0.6, flare: 0.5, tower: [{ x: 0.0, w: .5, l: .2, h: 1 }], turrets: [{ x: 0.28, s: 0.4, n: 1, k: 'gun' }], masts: [{ x: 0, h: 1.2 }], radar: [], funnels: [], vls: [], stripe: 0x222222, rust: true, pirate: true } },
  pirate_gunboat: { id: 'pirate_gunboat', name: 'Pirate Gunboat', cat: 'A', len: 30, beam: 6.6, height: 8, speed: 23, accel: 5, turn: 0.95, hp: 800, armor: 14, armorType: 'steel', radar: 1100, sonar: 0, stealth: 0.1, tierRank: 1, level: 1,
    loadout: [['gun_small', 2], ['cannon_sec', 1]], bounty: { gold: 520, tokens: 0, xp: 80 },
    design: { bow: 0.5, flare: 0.4, tower: [{ x: -0.05, w: .6, l: .28, h: 1.3 }], turrets: [{ x: 0.3, s: 0.65, n: 1, k: 'gun' }], masts: [{ x: -0.05, h: 1.6 }], radar: [], funnels: [{ x: -0.2, s: .5 }], vls: [], stripe: 0x3a1c12, rust: true, pirate: true } },
  pirate_frigate: { id: 'pirate_frigate', name: 'Pirate Raider Frigate', cat: 'B', len: 68, beam: 11, height: 18, speed: 19, accel: 2.8, turn: 0.5, hp: 2800, armor: 40, armorType: 'steel', radar: 1500, sonar: 0, stealth: 0, tierRank: 3, level: 5,
    loadout: [['cannon_main', 1], ['gun_small', 2], ['missile', 2]], bounty: { gold: 1800, tokens: 1, xp: 220 },
    design: { bow: 0.4, flare: 0.3, tower: [{ x: -0.05, w: .75, l: .28, h: 1.9 }], turrets: [{ x: 0.3, s: 1, n: 1, k: 'main' }], masts: [{ x: -0.05, h: 2.4 }], radar: [{ x: -0.05, t: 'dish' }], funnels: [{ x: -0.22, s: .8 }], vls: [], stripe: 0x4a1f1f, rust: true, pirate: true } },
  enemy_destroyer: { id: 'enemy_destroyer', name: 'Hostile Destroyer', cat: 'C', len: 112, beam: 14, height: 25, speed: 20, accel: 2.6, turn: 0.45, hp: 5200, armor: 72, armorType: 'steel', radar: 2200, sonar: 800, stealth: 0.05, tierRank: 5, level: 8,
    loadout: [['cannon_main', 1], ['missile', 4], ['torpedo', 2], ['ciws', 1]], bounty: { gold: 3800, tokens: 2, xp: 420 },
    design: { bow: 0.3, flare: 0.4, tower: [{ x: -0.08, w: .8, l: .24, h: 2.3 }], turrets: [{ x: 0.35, s: 1.05, n: 1, k: 'main' }], masts: [{ x: -0.08, h: 3 }], radar: [{ x: -0.08, t: 'array' }], funnels: [{ x: -0.25, s: .8 }], vls: [{ x: 0.18, n: 8, box: true }], helipad: true, stripe: 0x6b1d1d, enemy: true } },
  enemy_cruiser: { id: 'enemy_cruiser', name: 'Hostile Cruiser', cat: 'C', len: 165, beam: 20, height: 32, speed: 17, accel: 2, turn: 0.34, hp: 12500, armor: 160, armorType: 'composite', radar: 2800, sonar: 0, stealth: 0, tierRank: 6, level: 14,
    loadout: [['cannon_main', 3], ['cannon_sec', 2], ['missile', 4], ['ciws', 2]], bounty: { gold: 7500, tokens: 4, xp: 800 },
    design: { bow: 0.3, flare: 0.3, tower: [{ x: -0.04, w: .9, l: .2, h: 2.8 }], turrets: [{ x: 0.36, s: 1.35, n: 3, k: 'main' }, { x: 0.22, s: 1.3, n: 3, k: 'main' }, { x: -0.36, s: 1.3, n: 3, k: 'main' }], masts: [{ x: -0.04, h: 3.8 }], radar: [{ x: -0.04, t: 'array' }], funnels: [{ x: -0.14, s: 1.2 }], vls: [{ x: 0.08, n: 8, box: true }], stripe: 0x7a2323, enemy: true } },
  enemy_battleship: { id: 'enemy_battleship', name: 'Hostile Battleship', cat: 'D', len: 200, beam: 29, height: 40, speed: 14, accel: 1.4, turn: 0.22, hp: 21000, armor: 240, armorType: 'steel', radar: 3000, sonar: 0, stealth: 0, tierRank: 7, level: 20,
    loadout: [['cannon_main', 3], ['cannon_sec', 3], ['missile', 4], ['ciws', 2]], bounty: { gold: 16000, tokens: 9, xp: 1700 },
    design: { bow: 0.3, flare: 0.3, tower: [{ x: -0.04, w: .8, l: .16, h: 2.9, pagoda: true }], turrets: [{ x: 0.36, s: 1.6, n: 3, k: 'main' }, { x: 0.22, s: 1.6, n: 3, k: 'main' }, { x: -0.3, s: 1.6, n: 3, k: 'main' }], masts: [{ x: -0.04, h: 4.2 }], radar: [{ x: -0.04, t: 'array' }], funnels: [{ x: -0.13, s: 1.5 }], vls: [], secondary: 6, stripe: 0x7a2323, enemy: true } },
  enemy_sub: { id: 'enemy_sub', name: 'Hostile Submarine', cat: 'F', len: 74, beam: 9.2, height: 12, speed: 16, accel: 2.2, turn: 0.5, hp: 2400, armor: 38, armorType: 'pressure', radar: 900, sonar: 1800, stealth: 0.45, tierRank: 4, level: 8, sub: true, maxDepth: 80, subSpeed: 0.85,
    loadout: [['torpedo', 4]], bounty: { gold: 4200, tokens: 3, xp: 520 },
    design: { sub: true, sail: { x: 0.08, w: 0.9, l: 0.12, h: 1.4 }, fins: 'x', prop: 1, stripe: 0x3a1010, enemy: true } },
  cargo: { id: 'cargo', name: 'Cargo Ship', cat: 'B', len: 118, beam: 18, height: 26, speed: 11, accel: 0.9, turn: 0.18, hp: 2600, armor: 22, armorType: 'steel', radar: 600, sonar: 0, stealth: -0.1, tierRank: 2, level: 1,
    loadout: [], bounty: { gold: 0, tokens: 0, xp: 0 },
    design: { cargo: true, bow: 0.35, flare: 0.2, tower: [{ x: -0.38, w: .9, l: .08, h: 3.2 }], turrets: [], masts: [{ x: -0.38, h: 3.8 }], radar: [], funnels: [{ x: -0.4, s: 1 }], vls: [], stripe: 0x1d4f7a } },
  tanker: { id: 'tanker', name: 'Oil Tanker', cat: 'B', len: 150, beam: 24, height: 24, speed: 9.5, accel: 0.7, turn: 0.14, hp: 3400, armor: 26, armorType: 'steel', radar: 600, sonar: 0, stealth: -0.15, tierRank: 2, level: 1,
    loadout: [], bounty: { gold: 0, tokens: 0, xp: 0 },
    design: { tanker: true, bow: 0.3, flare: 0.15, tower: [{ x: -0.4, w: .8, l: .08, h: 3.4 }], turrets: [], masts: [{ x: -0.4, h: 3.8 }], radar: [], funnels: [{ x: -0.42, s: 1 }], vls: [], stripe: 0x8c2f1f } },
  lifeboat: { id: 'lifeboat', name: 'Lifeboat', cat: 'A', len: 7, beam: 2.6, height: 2.4, speed: 0, accel: 1, turn: 1, hp: 50, armor: 0, armorType: 'steel', radar: 100, sonar: 0, stealth: 0, tierRank: 0, level: 1,
    loadout: [], bounty: { gold: 0, tokens: 0, xp: 0 },
    design: { bow: 0.5, flare: 0.3, tower: [], turrets: [], masts: [], radar: [], funnels: [], vls: [], stripe: 0xff7a00, lifeboat: true } },
  iron_colossus: { id: 'iron_colossus', name: 'IRON COLOSSUS', cat: 'D', len: 330, beam: 52, height: 62, speed: 9, accel: 0.5, turn: 0.1, hp: 95000, armor: 460, armorType: 'composite', radar: 3600, sonar: 0, stealth: -0.4, tierRank: 11, level: 40,
    boss: true, bounty: { gold: 90000, tokens: 120, xp: 9000 },
    loadout: [['cannon_main', 6], ['cannon_sec', 6], ['missile', 12], ['cruise', 4], ['ciws', 6]],
    zones: [{ id: 'fore', name: 'Forward Battery', at: 0.32 }, { id: 'bridge', name: 'Command Bridge', at: 0.0 }, { id: 'aft', name: 'Aft Battery', at: -0.32 }, { id: 'engine', name: 'Reactor / Engines', at: -0.46 }],
    design: { bow: 0.25, flare: 0.3, tower: [{ x: 0.0, w: 1.1, l: .18, h: 4.0, pagoda: true }, { x: 0.12, w: .8, l: .1, h: 2.4 }], turrets: [{ x: 0.42, s: 2.4, n: 3, k: 'main' }, { x: 0.3, s: 2.4, n: 3, k: 'main' }, { x: 0.18, s: 2.0, n: 2, k: 'main' }, { x: -0.22, s: 2.0, n: 2, k: 'main' }, { x: -0.32, s: 2.4, n: 3, k: 'main' }, { x: -0.42, s: 2.4, n: 3, k: 'main' }], masts: [{ x: 0, h: 5.4 }, { x: -0.15, h: 3.4 }], radar: [{ x: 0, t: 'array' }, { x: 0.12, t: 'dome' }, { x: -0.1, t: 'dish' }], funnels: [{ x: -0.1, s: 2.2 }, { x: -0.16, s: 2.2 }], vls: [{ x: 0.08, n: 24, box: true }, { x: -0.27, n: 16, box: true }], secondary: 12, armorBelt: true, boss: true, stripe: 0x3a0d0d, enemy: true } },
  // Arctic boss: stealth cruiser that sees through fog (hunter) and hits hard but is far smaller than the Colossus.
  fog_wraith: { id: 'fog_wraith', name: 'Fog Wraith', cat: 'D', len: 210, beam: 26, height: 36, speed: 17, accel: 1.6, turn: 0.3, hp: 42000, armor: 300, armorType: 'composite', radar: 3400, sonar: 0, stealth: 0.45, tierRank: 9, level: 30,
    boss: true, hunter: true, bounty: { gold: 60000, tokens: 60, xp: 5000 },
    loadout: [['cannon_main', 4], ['cannon_sec', 4], ['missile', 8], ['harpoon', 4], ['ciws', 4]],
    design: { bow: 0.3, flare: 0.3, tower: [{ x: -0.05, w: 0.85, l: 0.17, h: 3.0, pagoda: true }], turrets: [{ x: 0.36, s: 1.5, n: 3, k: 'main' }, { x: 0.2, s: 1.5, n: 3, k: 'main' }, { x: -0.32, s: 1.5, n: 3, k: 'main' }], masts: [{ x: -0.05, h: 4.4 }], radar: [{ x: -0.05, t: 'array' }], funnels: [{ x: -0.14, s: 1.4 }], vls: [{ x: 0.08, n: 16, box: true }], stripe: 0x8fa3b0, enemy: true, boss: true } },
};
import { SIZE_MUL } from './data.js';
for (const d of Object.values(AI_DEFS)) { d.len = Math.round(d.len * SIZE_MUL); d.beam = +(d.beam * SIZE_MUL).toFixed(1); d.height = Math.round(d.height * SIZE_MUL); }
export const DEF_BY_ID = { ...SHIP_BY_ID, ...AI_DEFS };
export const ALL_PLAYER_SHIPS = SHIPS;
