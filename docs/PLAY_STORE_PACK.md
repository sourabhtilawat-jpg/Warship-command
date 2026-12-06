# WARSHIP COMMAND — Google Play submission pack

Everything below is ready to paste into Play Console. Items in **[BRACKETS]** are things only you can supply.

---------------------------------------------------------------------

## 1. App basics

| Field | Value |
|---|---|
| App name (max 30) | Warship Command: Naval War |
| Package name | `com.warshipcommand.game` (cannot be changed after the first upload) |
| Default language | English (United Kingdom or India — your choice) |
| App or game | Game |
| Category | Games → Action (alternative: Strategy) |
| Free or paid | Free |
| Contains ads | **Yes** (Google AdMob: home-menu banner + opt-in rewarded video, never in battle) |
| In-app purchases | No real-money purchases in this build (gold and tokens are earned in play) |
| Contact email | **[your support email]** |
| Website (optional) | **[URL]** |
| Privacy policy URL | **[host section 3 on any public URL — see below]** |

---------------------------------------------------------------------

## 2. Store listing text

**Short description (max 80)**
> Command warships and submarines in 3D naval battles with real online players.

**Full description (max 4000)**
```
Take command of the sea.

WARSHIP COMMAND is a 3D naval strategy-action game. Captain destroyers, battleships, fast attack boats and stealth submarines, hunt enemy fleets, escort allies, and survive the creatures lurking in the deep.

REAL NAVAL COMBAT
• Guided missiles, torpedoes, deck guns and depth charges — each with its own range, reload and counters
• Missile Cam: follow your own missile in slow motion to the moment of impact
• Real damage: scorched hulls, fires, flooding — and stricken ships break in two before they sink
• Ships have real mass and collide; ram carefully, or be rammed

DIVE BENEATH THE WAVES
• Take a submarine below the surface into a living reef: coral, kelp, turtles, sharks, manta rays, octopus and fish schools
• Stay quiet and hunt from the depths, or surface and strike

SEA MONSTERS
• Giant creatures — Kraken, Sea Serpent, Abyssal Angler, Titan Crab and Ghost Leviathan — attack with their bodies and energy rays, not missiles
• Monsters hunt ships and even submerged subs; bring friends

PLAY YOUR WAY
• Solo missions and a persistent career
• Online multiplayer: real players, real-time battles
• Alliances, daily missions and achievements
• Voice chat with your crew (optional, microphone permission only when you use it)
• Built for phones: touch controls designed for landscape play

Free to play. Contains ads (optional rewarded video for bonus gold; never during battles).
```
*(Edit the list if a feature is not live at release — Play rejects descriptions that promise things the app does not do.)*

**Release notes (first release)**
> First release. Naval combat, submarine reefs, sea monsters, online multiplayer.

---------------------------------------------------------------------

## 3. Privacy policy (host this text on a public page — GitHub Pages works)

```
PRIVACY POLICY — Warship Command
Last updated: [DATE]

Warship Command ("the game") is operated by [YOUR NAME / STUDIO] ([CONTACT EMAIL]).

What we collect
• Account data: the username you choose and a password. Passwords are stored only as a salted hash, never in plain text.
• Game data: your progress, ships, currency (gold/tokens), achievements, alliance membership and match results, stored on our server so your progress persists.
• Voice chat audio: if you use voice chat, audio is streamed to the other players in your match to carry the conversation. We do not record or store it.
• Technical data: basic server logs (time, request and error information) used to run and secure the game.

What we do not collect
• No location, contacts or photos. Google AdMob shows ads and may use your advertising ID; we do not sell personal data.

Permissions
• Microphone: only for voice chat, and only when you start it.
• Internet: to play online.
• Vibration / keep-awake: haptics and keeping the screen on during battle.

How data is used
To run the game, keep your progress, match you with other players, prevent cheating and abuse, and fix bugs.

Sharing
Your username and in-game stats are visible to other players. We do not sell personal data. We may disclose data if legally required.

Security
Data is sent over an encrypted connection (HTTPS/WSS). No system is perfectly secure.

Children
The game is not directed at children under 13 and we do not knowingly collect their data. If you believe a child has given us data, contact us and we will delete it.

Your choices — deleting your account
You can request deletion of your account and all associated data at any time by emailing [CONTACT EMAIL] from [or: using the in-game option, if added]. We delete it within 30 days.

Changes
We will update this page and the date above when this policy changes.

Contact: [CONTACT EMAIL]
```

**Account-deletion requirement:** Play requires apps with accounts to offer a deletion path *both* in the app and via a web URL. Currently the game has no in-app delete button — **this must be built before release (see section 8, item 1).** Until then the policy above promises email deletion only.

---------------------------------------------------------------------

## 4. Data safety form (Play Console → App content → Data safety)

| Question | Answer |
|---|---|
| Does the app collect or share required data types? | Yes |
| Is all data encrypted in transit? | Yes (HTTPS/WSS) |
| Can users request data deletion? | Yes (after the in-app delete is added) |
| Data shared with third parties | **None** |

Collected data types:

| Data type | Collected | Shared | Purpose | Optional? |
|---|---|---|---|---|
| User IDs (username) | Yes | No | App functionality, Account management | Required |
| Passwords / auth credentials | Yes | No | Account management | Required |
| Other in-app activity (progress, matches) | Yes | No | App functionality | Required |
| Voice or sound recordings | Processed in real time, **not stored** | No | App functionality (voice chat) | Optional |
| Crash logs / diagnostics | Only if you add crash reporting | No | Analytics | — |

Not collected: location, contacts, photos, files, financial info, health, device or other IDs.

**Ads are now in the app, so ALSO tick:** Device or other IDs → Device or other IDs (advertising ID). Collected + Shared (with Google AdMob), not optional, purpose: Advertising or marketing. Also App info and performance → none unless a crash reporter is added.

---------------------------------------------------------------------

## 5. Content rating questionnaire (IARC) — suggested answers

- Category: Game
- Violence: **Yes — fantasy/realistic-style naval combat, ships destroyed; no blood, no humans shown.** Expect rating around **Teen / PEGI 12** (violence).
- Blood/gore: No
- Sexual content / nudity: No
- Profanity: No (check voice/text chat — see below)
- Controlled substances / gambling: No
- User interaction: **Yes — players can communicate (voice chat)**, usernames visible. Answer "Yes" to *users can interact* and *shares user location: No*.
- Digital purchases: No

Because voice chat is user-generated, Play expects reporting/blocking tools — see section 8.

---------------------------------------------------------------------

## 6. Store graphics checklist

| Asset | Spec | Status |
|---|---|---|
| App icon | 512×512 PNG, 32-bit, ≤1 MB | **[create/check]** |
| Feature graphic | 1024×500 PNG/JPG | **[create]** |
| Phone screenshots | 2–8, JPG/PNG, 16:9 or 9:16, 320–3840 px | **[take on a real phone — landscape]** |
| 7"/10" tablet screenshots | Optional but recommended | optional |
| Promo video | Optional YouTube URL | optional |

Suggested screenshot set (use real gameplay, no fake UI):
1. Missile Cam slow-motion shot
2. A destroyed ship breaking in two
3. Submarine in the coral reef
4. A Kraken / Sea Serpent attack
5. Fleet battle at sea with HUD
6. Home / ship select screen

---------------------------------------------------------------------

## 7. Technical status (what is already done)

| Requirement | Status |
|---|---|
| Target API level | **Done** — Capacitor 9, API 37 (Play currently requires 36+) |
| Android App Bundle (.aab) | **Built by CI** (`WarshipCommand.aab` in the GitHub release) — currently **unsigned** |
| 64-bit | Done (WebView-based, no native libs of our own) |
| Version code | Auto-increments from the CI run number |
| Permissions | INTERNET, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS, VIBRATE, WAKE_LOCK — each is justified in the policy above |
| Minimum Android | 8.0 (API 26) |

### Signing — the one step only you can do
Use **Play App Signing** (default). You only need an *upload key*:

```
keytool -genkeypair -v -keystore upload.keystore -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000
```
Keep the file and passwords somewhere safe (lose it = a support process to reset). Then in GitHub → repo Settings → Secrets → Actions add:

- `WC_KEYSTORE_B64` — output of `base64 -w0 upload.keystore`
- `WC_KEYSTORE_PASSWORD`
- `WC_KEY_ALIAS` (e.g. `upload`)
- `WC_KEY_PASSWORD`

Re-run the "build" workflow; it will then produce a signed `.aab` ready to upload. **Never share the keystore or passwords in chat.**

---------------------------------------------------------------------

## 8. Must-fix before submitting (honest gaps)

1. **In-app account deletion** — Play requires it for apps with accounts, plus a web page/URL for requesting deletion. *Not built yet.*
2. **Report / block for voice chat and usernames** — required for apps with user-generated content. *Check what exists; likely needs a Report button + moderation process.*
3. **Real-device testing** — nothing here has been run on a phone by me. Test: install, register, solo mission, multiplayer, voice chat (mic permission prompt), background/foreground, rotate, low-end device FPS.
4. **Closed testing requirement** — a *new personal developer account* must run a **closed test with at least 12 testers for 14 continuous days** before it can apply for production. (Organisation accounts are exempt.) Verify the current rule in Play Console when you register, as Google changes it.
5. **Server uptime** — the multiplayer server must be hosted somewhere reliable and secure (HTTPS/WSS) **before** release; reviewers will open the app and need it to work. **[Server URL: ____ ]**
6. **Developer account** — one-time $25 fee, identity verification, and a phone/ID check can take days.
7. **Store assets** — icon, feature graphic, screenshots (section 6).
8. **Edge-to-edge display** — API 35+ forces edge-to-edge; check the HUD isn't hidden behind the status bar / gesture bar on notched phones.

---------------------------------------------------------------------

## 9. Submission order

1. Create developer account → verify identity.
2. Create app → fill basics (section 1).
3. App content: privacy policy URL, ads (Yes), data safety (section 4), content rating (section 5), target audience (13+ / 18+ not "children"), news app (No), government app (No), account deletion URL.
4. Store listing: text (section 2) + graphics (section 6).
5. Upload the **signed .aab** to **Internal testing** first → install on your own phone from the link and test.
6. Promote to **Closed testing** → gather 12+ testers for 14 days (if personal account).
7. Apply for production → submit → review usually takes a few days (longer for new accounts).

---------------------------------------------------------------------

## 10. Suggested quick wins after launch

- Crash reporting (update Data safety first)
- Daily reward / season pass (no real-money until you've reviewed Play's payments policy)
- A guided first-match tutorial and a low-graphics mode for older phones
