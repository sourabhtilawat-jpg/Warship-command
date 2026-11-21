# WARSHIP COMMAND — *Build Your Fleet. Rule The Oceans.*
*Developed by Sourabh Tilawat*

A browser-first 3D naval warfare game with server-authoritative multiplayer, real WebRTC voice chat, alliances, a shipyard with upgrade tiers, missions, boss battles and a procedural ocean/weather/day-night system. Desktop (mouse + keyboard), mobile (touch) and gamepad.

```
npm install
npm start            # builds the client, starts the server on http://localhost:3000
```

Open the page, register an account, claim the daily reward, and press **DEPLOY**. Open it in a second browser window (different account) to see real multiplayer and voice.

## What is real and what is not

| Area | Status |
|---|---|
| Multiplayer | **Real.** Node server, WebSocket protocol, 20 Hz authoritative simulation, 10 Hz interest-managed snapshots. Clients send *inputs only*; the server owns movement, damage, ammo, rewards, detection and currency. |
| Voice chat | **Real WebRTC** (audio mesh). Signalling is relayed by the server only between peers the server has validated for a channel (proximity ≤ 900 m, alliance, fleet code, accepted private call). Mic audio leaves the device only while push-to-talk is held. Mute / block / report / mod mute+ban are implemented. No fake or simulated voice anywhere. |
| Economy | **Server-side only.** Every gold/token change goes through one logged SQLite transaction (`transactions` table). The client cannot grant itself anything. |
| Persistence | SQLite (`node:sqlite`) — accounts, fleets, upgrades, paint, missions, quests, achievements, alliances, wars, territories, reports, ledger. |
| Anti-cheat | Input clamping, speed/ammo/reload/range enforced server-side, per-socket rate limiting, REST rate limits, scrypt password hashes, session tokens, combat-log protection (your hull stays in the water 60 s if you disconnect outside a safe harbour), radar/sonar line-of-sight so clients never receive entities they cannot detect. |
| Art | **Procedural.** All 21 ships, islands, ocean, sky, effects and sounds are generated in code (no downloaded assets), so everything runs offline from one repo. They are functional placeholders, not production art — see *Roadmap*. |

### Honest limits / deviations from the recommended stack
* **Colyseus / PostgreSQL / Redis** were replaced by **Node + `ws` + `node:sqlite` + in-memory matchmaking**, because it makes the project run with a single `npm install` and no external services. The server is modular (`hub.js` rooms/protocol, `game.js` simulation, `db.js` persistence) and `server/schema.sql` is written to be PostgreSQL-portable. To scale out: put a Redis pub/sub in front of `Hub` for cross-process matchmaking, move `db.js` to `pg`, and run one `Room` per process.
* **Voice is a P2P mesh.** That is excellent for ≤ ~8 peers in range, but each talker uploads one stream per listener. For big alliances move to an SFU (LiveKit/mediasoup) — the signalling surface (`rtc`, `vpeers`, `vstate`) is small and server-validated already. **Strict NATs / mobile carriers need a TURN server** (`TURN_URL`, `TURN_USER`, `TURN_PASS`); STUN alone only works for most home networks.
* Browsers only allow the microphone on **HTTPS or localhost**.
* The headless test environment uses software WebGL (~10 fps). I could not measure real GPU frame rates here; the engine includes dynamic resolution scaling and 4 graphics presets for that reason (see *Performance*).

## Features

* **21 ships / 6 classes** — patrol boats, frigates, destroyers, giant warships, carriers, submarines — each with a unique procedurally lofted hull and superstructure (carriers have flight decks and parked aircraft, subs have sails/planes, etc.). Visible upgrade parts per tier. Paint + flag.
* **Weapons** — cannons (ballistic arcs with a solver), guided missiles, cruise missiles, torpedoes, depth charges, anti-air guns and CIWS (auto), recon drones, carrier aircraft that fly out, strike and are recovered.
* **Damage model** — armor types, penetration vs. armor, critical hits, fires, component damage (engine / weapons / radar), boss zones, beginner protection (< lvl 3), safe zones, PvP zone, war-enabled PvP, no friendly fire within alliances.
* **Ocean** — 4-component wave field evaluated identically in the vertex shader and in the ship-pose code (ships heave/pitch/roll on the real waves), foam, subsurface colour, procedural sky with clouds, stars + moon, sun-height colour grading, rain, lightning, fog, storms, underwater view, 15-minute day/night cycle.
* **Radar / sonar / map** — heading-up radar with sweep and relation colours, sonar pings for subs, minimap, fullscreen tactical map (pan/zoom/pinch, territories, mission waypoints, contacts fade after loss). Only server-detected contacts are ever shown.
* **Progression** — 40 levels, 4 upgrade tiers × 6 categories (Standard → Legendary, tokens for the top tiers), daily login rewards, daily + weekly quests, 10 achievements, 22 missions covering all 14 mission kinds, Iron Colossus boss battle, treasure/vault exploration, leaderboards.
* **Alliances** — create, invite/request, roles, treasury donations, announcements, wars with scoring, ceasefires, 5 capturable territories paying income, weekly tournament payout.
* **Controls** — keyboard + pointer-lock mouse, touch (virtual joystick, buttons, drag-to-aim, **customisable layout**), gamepad.
* **Audio** — fully procedural WebAudio (engines, ocean, wind, rain, guns, explosions, sonar, alarms, radio squelch, HRTF positional sound, generative music).

## Controls

| Action | Keyboard / mouse | Touch | Gamepad |
|---|---|---|---|
| Throttle / rudder | W S / A D | left stick (up/down sets throttle) | left stick |
| Aim camera | mouse (click canvas for pointer lock) | drag right side | right stick |
| Fire | LMB | FIRE | RT |
| Boost / brake | Shift / Space | ⚡ / ■ | A / B |
| Weapon | 1-9, Q/E | ⇄ | LB / RB |
| Lock target / sonar | T or RMB / R | ◎ / ((•)) | Y / X |
| Dive / rise (subs) | Z / B | ▼ / ▲ | D-pad |
| Map / menu / chat | M / Esc / Enter | MAP / MENU buttons | Back / Start |
| Push-to-talk | V (hold) | 🎤 | LT |
| Ship horn | G | 📯 | |
| Camera / HUD / FPS | C / H / F | | |

Chat: `/a text` alliance, `/f text` fleet, `/call name`, `/endcall`, `/mute name`, `/unmute name`, `/block name`, `/report name reason`, `/fleet code`.

## Configuration (environment variables)

| Var | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP + WebSocket port |
| `DB_PATH` | `./data/warship.db` | SQLite file (back this up) |
| `OWNER_KEY` | secret needed to register the reserved owner name (see Owner account) |
| `OWNER_USERNAME` | reserved owner username (default `Sourabhtilawat`) |
| `MOD_USERS` | – | Comma-separated usernames that become moderators **when they register** |
| `STUN_URLS` | Google STUN | Comma-separated STUN URLs |
| `TURN_URL`, `TURN_USER`, `TURN_PASS` | – | TURN server for voice behind strict NATs (recommended in production, e.g. coturn) |

## Development

```
npm run dev:server   # API + WS on :3000
npm run dev:client   # Vite dev server on :5173 (proxies /api and /ws)
npm run build        # production client -> client/dist
```

Project layout

```
shared/   data.js (ships, weapons, missions…), world.js (islands, waves, weather), physics.js (ship physics used by server AND client prediction), ai_defs.js
server/   index.js · hub.js (rooms, WS protocol, voice signalling) · game.js (simulation) · ai.js · missions.js · alliance.js · progress.js · api.js (REST) · db.js · schema.sql
client/   src/main.js (state machine) · game.js (render loop, prediction, entities) · world3d.js · ships.js · fx.js · hud.js · controls.js · voice.js · ui.js · audio.js · net.js
tests/    smoke.js · combat.js · e2e.js · voice.js
```

### Netcode in one paragraph
The client sends `{seq, thr, rud, boost, brake, dive, aim, fire, sel}` at 20 Hz. The server steps `shared/physics.js` and replies in snapshots containing the acknowledged `seq`. The client keeps its own ship predicted with the *same* `stepShip`, and on every snapshot replays unacknowledged inputs from the authoritative state and smooths the difference (hard-snaps above 25 m). Other ships are buffered and rendered ~150 ms in the past with interpolation; projectiles are extrapolated from server velocity.

## Deployment

**Docker**
```
docker build -t warship-command .
docker run -d -p 3000:3000 -v wc_data:/data \
  -e MOD_USERS=youradmin -e TURN_URL=turn:turn.example.com:3478 -e TURN_USER=u -e TURN_PASS=p warship-command
```
**Bare metal / VPS**: Node ≥ 22, `npm ci && npm run build`, run `node server/index.js` under systemd/pm2, and put it behind a TLS-terminating reverse proxy that forwards WebSocket upgrades on `/ws` (nginx: `proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";`). **HTTPS is required for microphone access.** `trust proxy` is already enabled for correct client IPs.

Scaling: one process comfortably runs several rooms (24 players each by default). Run multiple instances behind sticky load balancing per room, or implement the Redis hand-off described above.

## Android
The game is a PWA (`manifest.webmanifest` + `sw.js`), so on Android Chrome use *Add to Home screen*. For a Play Store build:

1. **Trusted Web Activity (recommended):** deploy over HTTPS, then `npx @bubblewrap/cli init --manifest https://YOURDOMAIN/manifest.webmanifest && npx @bubblewrap/cli build` → signed AAB/APK. Add the Digital Asset Links file Bubblewrap prints to `/.well-known/assetlinks.json`.
2. **Capacitor:** `npm i @capacitor/core @capacitor/cli @capacitor/android && npx cap init warship com.example.warship --web-dir client/dist && npx cap add android`; set `server.url` in `capacitor.config.json` to your HTTPS host (the game needs the live server), add `RECORD_AUDIO` to `AndroidManifest.xml`, `npx cap open android`.

I could not build or run an APK in this environment, so Android packaging is documented but **untested here**; the touch controls and layouts are tested only in emulated headless Chrome.

## Performance
* 4 presets (Low/Medium/High/Ultra): ocean mesh density, shadows, particle budget, pixel ratio, rain density. Default is picked from device type/memory. Changing the preset reloads the game.
* **Dynamic resolution**: if frame time stays above ~26 ms the render scale drops in 10 % steps down to 55 % and recovers when there is headroom (toggle in Settings).
* Radially-tessellated ocean (dense near the camera), instanced trees/containers, 3-level ship LOD, GPU particle pools, distance-limited labels.

## Testing

```
npm test              # server smoke tests (65 checks: auth, economy, shipyard, alliances, voice permissions…)
node tests/combat.js  # deterministic combat tests (24 checks: ballistics, armor, PvP rules, fires, sinking, rewards…)
npm run test:e2e      # real server + headless Chrome: register → buy/inspect 21 ships → deploy → drive → fire → map → chat → mic/PTT → panels (21 checks)
npm run test:voice    # two real browsers + real WebRTC: peer connection, RTP bytes only while PTT, mute, channel permission, block (12 checks)
npm run test:all
```
Screenshots from the e2e run land in `tests/shots/`. See `docs/TESTING_CHECKLIST.md` for the manual device checklist.

## Database
`server/schema.sql` — tables: `players, sessions, ships_owned, transactions, mission_progress, quests, achievements, discoveries, alliances, alliance_members, alliance_invites, alliance_wars, territories, reports, blocks, meta`. Keep `DB_PATH` on a persistent volume.

## Roadmap (not done)
Production 3D art/animation (the procedural hulls are placeholders), SFU voice for large groups, Redis/PostgreSQL scale-out, replays/spectator mode, account recovery/e-mail, store IAP (currency is earn-only by design), native app wrappers tested on real devices, and real-GPU profiling.

## Play without a server (room-code mode)
`npm run build:party` produces `dist-share/warship-command-party.html` — one self-contained file. Open it on any device: **Host a game** (that device runs the whole server in its browser tab; accounts/progress are stored on the host) and friends **Join with the 5-letter code**. Peers are introduced by the free PeerJS broker, then traffic is WebRTC peer-to-peer. Keep the host tab open and in the foreground. Behind strict mobile/corporate NATs a TURN server may be required (none is configured). Tested by `npm run test:party`.

### Single player, Discord, graphics
- **Single player (offline):** in the room-code build tap *SINGLE PLAYER* — the server runs in your tab, no internet needed.
- **Discord voice:** paste a Discord voice-channel invite link (host field on the start screen, Settings → Discord voice, or `DISCORD_INVITE` env on the Node server). Everyone gets a 🎧 menu button and the `/discord` chat command; the host's link is shared with guests automatically. Voice itself runs in Discord (Discord's in-game Activity SDK needs a registered Discord app and is not included). The built-in WebRTC voice stays available.
- **Graphics (High/Ultra):** HDR + MSAA, bloom, sun light-shafts, grading/vignette/grain, ocean glitter + fine ripples, bump-mapped hulls, glowing night lights, dynamic explosion/muzzle lighting. Pick quality in Settings (`?nopost` disables post-processing).


## Custom GLB models (user-supplied art)
`client/src/models/*.glb` are loaded by `client/src/models.js` and bundled into both builds (inlined in the single-file party build).

| Asset | Used for |
|---|---|
| Stealth_Destroyer | classes B and C |
| Heavy_Battleship | class D |
| Aircraft_Carrier | class E |
| Nuclear_Submarine | class F |
| Single_Peak / Twin_Peak / Mesa mountain | Mount Tempest / Twin Peaks / The Redoubt |
| Electrical_Substation | base, port and shipyard islands |
| shark / dolphin / tropical fish | ambient sea life (cosmetic, client-only, never networked) |

Class A patrol boats stay procedural (no GLB supplied). The GLBs are low-poly blockouts, so `ship_glb.js` stretches the hull along its length and
spaces the superstructure out to match each ship's real length/beam; turret nodes are re-pivoted so they track targets. Fixes applied on load:
the `Hull_Animation_Root` scale-0 node, bobbing/turret-spin tracks removed, floating trees/rocks dropped onto the terrain.
Weapon refit visuals (CIWS, tubes, etc.) are procedural-only; GLB ships keep the same stats. Toggle **Settings -> Custom 3D models** to fall back to procedural art.


## Expansion pack (v2): new ships, weapons, crew, Arctic
- **Ships (26 total):** 10 new hulls (patrol gunboat, corvette, frigate, LCS, guided-missile destroyer, missile cruiser, dreadnought, amphibious assault ship, hospital ship, icebreaker) now skin the existing fleet by class, and 5 new playable ships were added: Corsair, Mercy, Frostbreaker, Valkyrie, Landfall.
- **Weapons:** new Railgun, Harpoon, Laser Defence and SeaRAM (server stats in `shared/data.js`, available in the Weapon Refit). Every loadout weapon is mounted on deck as its GLB model and the mounts track targets.
- **Crew:** animated officer, gunner/loader pairs and deck crew aboard each ship (cosmetic, client-only, only animated when the camera is near).
- **Arctic map:** the world is now 12 km x 12 km. North of the old archipelago: Arctic Ocean, Iceberg Alley (the wreck of the RMS Atlantic, bow-up, fog and night), Frozen Straits, five glaciers, 78 icebergs and the Frostbound Naval Station safe harbour. Icebergs are solid; hitting one does 2.5x collision damage ("Titanic rules"), the Frostbreaker icebreaker takes 0.15x. Cold regions get snow, freezing fog, darker water and an aurora on clear nights.
- **Weather:** more frequent and heavier storms, denser rain, bigger swell (up to ~3.6 m amplitude) and a slow tide cycle (up to ~2 m in storms).
- **UI:** Settings now has a separate **Button layout** tab (show/hide, customise, size, opacity, left-handed, reset). `tests/overlap.js` boots a battle at 4 screen sizes and fails if any HUD panel overlaps another or a touch button.

## Hazards, Arctic missions & polish (v3)
- **Sea hazards (server-authoritative, `server/hazards.js`):** rogue waves (a travelling crest that damages ships, smaller hulls more), lightning strikes in storms (can hit a ship and start fires), blizzards in cold regions, drifting ice floes (slow ships to 45 % and damage non-icebreakers; the Frostbreaker cracks them), hull icing (up to 35 % speed loss in a blizzard — shown as a HUD alert; seek harbour), glacier calving. The MV Mercy hospital ship repairs allies within 300 m.
- **Arctic missions (5 new, 27 total):** Rescue survivors, Escort the MV Mercy (route verified clear of bergs), Icebreaker route (Frostbreaker only), Wreck salvage (hold station 60 s while raiders attack; best time goes on the new **⚓ Salvage** leaderboard tab), and the Fog Wraith boss (ignores fog, forces fog while alive).
- **Visuals (client-only, cosmetic):** damaged hulls list and sit lower below 50 % HP, a hull-break blast with fire/steam/bubbles when a ship sinks, bow wake and heavy-sea slam spray, rain splashes, rogue-wave crest in the ocean shader, floe meshes, lightning.
- **Sound:** ship's horn (key **G**, 📯 on touch, 3 s cooldown, heard by nearby players), hull creaks near ice, wreck bell, rogue-wave rumble, floe crack/calve, heal chime, blizzard-aware ambience.
- **Performance mode** (Settings): forces Low preset, 0.75 pixel ratio, no crew/aurora/hull animation. **Tutorial**: 6-step modal on first launch; replay from Settings.
- **Tests:** `npm run test:events` (61 server checks) and `npm run test:fx` (browser, solo bundle). Existing browser tests set `wc_tut=1` to skip the tutorial.
- **Not done / limits:** dedicated hosting, team modes, replays/spectator, in-game Discord Activity, new art, a real APK (no Android SDK here), real-phone testing. Hull-break is an effect, not a true model split; icebergs don't drift (floes do); the rogue-wave visual uses the client's clock so timing is approximate.

## ElevenLabs sound pack (v3.1)
14 ElevenLabs-generated samples (`client/src/sfx/*.mp3`, mono 32 kHz, inlined as data URIs so the single-file build still works offline): horn, cannon, explosion, splash, thunder, blizzard wind, ice crack, bell, rogue-wave rumble, missile, heal chime, sonar ping, ocean ambience, hull creak. `client/src/samples.js` maps game sounds to samples (`big`/`gun`→cannon, `expl`/`sink`→explosion, `crack`/`calve`→ice crack, etc.). Samples are decoded in the background; until a sample is ready (or if decoding fails) the original procedural WebAudio sound plays. Ocean and wind samples run as looped layers driven by sea state / wind / blizzard. Replace any mp3 with the same name and rebuild to swap a sound. `npm run test:audio` checks decode, mapping and loops.
Note: the uploaded files were unlabeled, so each was matched to its sound by analysing duration, spectrum and envelope — a few (e.g. ice crack vs rogue wave, splash vs missile) could be swapped; just rename the files in `client/src/sfx/`.
Not included: engine, rain, radar, UI and CIWS sounds stay procedural; no ElevenLabs music or voice-over was generated.

## Voice callouts (v3.2)
Bridge-officer lines recorded with ElevenLabs (voice "Stray – Deep and Grounded"), inlined from `client/src/vo/*.mp3` and played by `client/src/callouts.js`. Never synthesised at runtime. One line at a time, per-line cooldowns, urgent lines (abandon ship, torpedo, heavy damage) interrupt calmer ones. Toggle in Settings → "Voice callouts".
Wired: enemy contact, torpedo incoming, hull critical (<25 %), ice on the hull, lightning strike on your ship, target locked, direct hit, ship sinking, Fog Wraith, mission accepted, survivors (rescue missions), welcome aboard, level up.
Generated on ElevenLabs but not yet added (no file supplied): missile launch, ice floes ahead, mission complete. (Fire on deck, rogue wave and mission failed are wired.) Add `client/src/vo/<name>.mp3`, an import and a `LINES` entry in `callouts.js`, plus a trigger, to enable.

## Owner account, full-open access & button editor (v3.3)
- **Owner:** the username `Sourabhtilawat` (override with `OWNER_USERNAME`) is reserved. On a real server set `OWNER_KEY=<secret>` and register that name with the key (a key field appears on the register form when the name is reserved). Without `OWNER_KEY` only the very first registration can claim it. The owner gets access level 2: every ship owned, unlimited slots, every mission/spawn/alliance gate open — all enforced on the server (`players.access`, `DB.gateLevel`).
- **Give the full game to anyone:** Settings → ⭐ Owner panel → type a username → *Give full game* / *Remove* (`POST /api/admin/access`, owner-only; the owner can't be revoked). Full-open (access 1) accounts get every ship added and all gates open; revoking removes the gates but keeps ships already owned. Currency is not minted — gold/tokens still come only from play.
- **Solo / room-code mode:** the server runs inside each browser with its own database, so the owner name is claimed by the first registration on that device and grants only affect that device.
- **Button editor (touch):** Settings → Customise button layout → select a button → **🗑 Delete**, or **＋ Add button** to bring back deleted ones or add extras (Chat, Previous weapon, Zoom ±, Hide HUD, FPS). Reset restores the defaults. Physical gamepad mappings are not editable.
- Tests: `npm run test:owner` (26 checks), touch tests cover add/delete, `tests/events.js` now seeds its RNG so it is deterministic. All 19 voice lines are wired.

## v3.4 — menus, map back button, fullscreen
- Login/after-battle now lands on a **Home** menu (▶ PLAY, Shipyard, Missions, Alliance, Leaderboard, Profile, Settings, How to play). Deploy only opens when you press PLAY.
- Tactical map has a top-left **← BACK** button (safe-area aware); touch controls are hidden while the map is open.
- Android: immersive fullscreen (system bars hidden, swipe to peek) and display-cutout support. Desktop app starts fullscreen; F11 toggles, Shift+Esc leaves fullscreen.

## v3.5 — pace, scale, aim, minimap, underwater
- **Speed:** hull speeds are multiplied in `shared/physics.js` (`speedMul`, ≈2.2–3.4× by size; merchants 1.7×) with 1.6× turn rate, so crossing the map takes minutes, not tens of minutes. Torpedoes (150 m/s), drones and aircraft were sped up to stay faster than ships. Client prediction and server use the same code.
- **Scale:** every hull is 35 % bigger (`SIZE_MUL` in `shared/data.js`; physics, hit tests, camera and models derive from `len/beam/height`).
- **Living sea:** merchant ships, tankers and Coast Guard cutters sail looping routes around the start bay; pirate raiders roam open water. Visible contacts get diamonds + distance on screen, and arrows at the screen edge when off-screen.
- **Scope & lead:** 🔭 button / `Y` cycles 1× → 2.5× → 4.5× → 8× (narrow FOV, reduced look sensitivity, mil-dot reticle, range/flight-time readout). A yellow ⊕ shows the lead point for the locked target.
- **Minimap:** the radar is now a PUBG-style heading-up chart with coastlines, shallows, safe zones, grid, contacts and objective; ＋/－ zoom, tap for the full map.
- **Missions:** the tracker shows objective, progress bar, distance + "turn left/right N°", and a plain-language HOW-TO; the mission list shows GOAL and HOW for each job.
- **Underwater (`client/src/underwater.js`):** surface seen from below with Snell's window, god rays, caustic relief seabed with shelves around islands, fish schools, marine snow, colour absorption with depth.
- Removed the duplicate left 🔥 button; dive/rise moved clear of the status panel.

### v3.6 — real horn, attack guidance, cinematic slow-motion
- **Horn**: `client/src/sfx/horn.mp3` is now a real recorded ship horn (ElevenLabs, supplied by you); pitch/volume scale with hull size.
- **Attack guidance**: when you are hit, a red arrow points at the attacker (camera-relative, with name + range) and a banner shows `HIT FROM 090° E · name · 600 m`. Incoming missiles/torpedoes get pulsing orange arrows. If the attacker is not on radar it says so instead of guessing. Optional voice lines `client/src/vo/atk_front|port|starboard|aft.mp3` are picked up automatically when present.
- **Cinematic slow-motion** (Settings → toggle): kills you score, your own sinking and heavy hits slow effects, water and animation with letterbox bars. It is a visual effect — the authoritative simulation and your controls stay real-time.
- Tests: `tests/ships_all.js` (all 26 ships move, turn, every manual weapon fires), `tests/guidance.js`, `tests/sweep.js`.
