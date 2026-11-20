# Manual testing checklist

Automated: `npm run test:all` (server smoke 65, combat 24, browser e2e 21, WebRTC voice 12). The items below need humans/devices.

## Devices
- [ ] Desktop Chrome/Edge/Firefox: pointer lock aim, WASD, all hotkeys, window resize
- [ ] Safari (macOS/iOS): WebGL, audio unlock after first tap, microphone prompt
- [ ] Android Chrome mid-range phone: touch joystick, buttons, drag-to-aim, layout editor (Settings → Edit touch layout), rotate device, safe-area insets
- [ ] iPad / tablet: touch + on-screen layout scaling
- [ ] Gamepad (Xbox/PS): drive, aim, fire, weapons, lock, map, PTT (LT)
- [ ] Low-end device: Low preset holds ≥ 30 fps; dynamic resolution kicks in

## Gameplay
- [ ] New account → daily reward → buy a 2nd ship (6,000 starting gold) → select → deploy
- [ ] Throttle/steer feel for each class (patrol vs. carrier); submarine dive/surface, torpedoes only when submerged
- [ ] Guns, missiles (lock first), cruise, torpedo, depth charge, drone, carrier aircraft launch + recovery, CIWS/AA auto
- [ ] Take damage: fires, engine/weapon/radar component states, repair in safe harbour, respawn fee
- [ ] Sink pirates → rewards toast + ledger entry; level-up toast; achievements
- [ ] Each mission kind completes and fails (timeout/abandon) correctly; boss fight (Iron Colossus) zones
- [ ] Beginner protection (<lvl 3), safe zone no-damage, PvP zone, war PvP, no friendly fire in alliance
- [ ] Disconnect mid-battle (outside harbour) → hull persists 60 s → reconnect reattaches; logged in elsewhere → kicked
- [ ] Weather transitions, night, lightning/thunder, underwater visuals, low-HP alarm

## Voice (2+ real people, ideally on different networks)
- [ ] Mic permission flow (HTTPS), PTT hold/release, LED + "TRANSMITTING"
- [ ] Proximity range (<900 m) and falloff; alliance; fleet code; private call accept/decline/end
- [ ] Mute, block, report; moderator mute/ban cuts voice and chat
- [ ] Behind strict NAT/4G: works only with TURN configured (set `TURN_*`)

## Economy / security
- [ ] Spend more than you have → rejected; double-click buy → single charge; upgrade tiers 1-4 costs (tokens at tiers 3-4)
- [ ] Tamper with client (`window.__wc`) cannot change gold/ammo/hp (server ignores)
- [ ] Rate limits: spam chat / REST returns errors rather than crashing
