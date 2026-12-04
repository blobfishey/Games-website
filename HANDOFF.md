# Handoff: Bullis Games — continue work (focus: Run from Verity)

You are picking up an ongoing project with the user. Read this whole prompt before doing anything. The project is at
`/Users/gavinbarber/Documents/Bullis Games` (not a git repo). The README.md there is detailed and up to date; read the
"Run from Verity" section and "Adding a new game" section before changing code.

---

## 1. Who you're working with, and how

- The user builds a multiplayer browser game site ("Bullis Games") for their office/school group, played on the same
  Wi-Fi (and sometimes over an internet link). They're a fan of the games' source material and judge work on
  **faithfulness** and **creativity**. They write casual, short requests ("lets add 2 more features for verity…") and
  like ambitious, well-polished results. They have asked for "max effort" before.
- Keep everything workplace/school-safe: no gore, no suicide, no real YouTubers as victims.
- **Pronouns: Verity is he/him.** Use they/them for the user and for anyone whose pronouns aren't stated.
- When a game is based on a real character/series, **research the source first and match it closely** (looks of every
  form, behaviour, catchphrases, lore). The user explicitly asked for this after an early version strayed.
- Talk to the user in plain language; give short progress updates during long work; when done, say what changed, what
  was tested, and tell them how to restart (see §3).

## 2. Hard rules (security and the user's data)

- **Never type, use, print or repeat the user's personal staff key.** It lives in `data/staff-key.txt` and is printed
  in the `npm start` banner (so don't read their terminal output back to them). Use only a test key on an isolated
  test server (see §8).
- Never read or print `data/anthropic-key.txt`, `data/openai-key.txt`, `data/secret.key`.
- Don't kill or restart the user's own server (port 3000, sometimes 80) without asking. Tell them to restart it:
  Ctrl+C in their terminal, then `npm start` (or `npm run share` for the internet link). Server-side changes need a
  restart; client-only changes need a page refresh.
- Tests write to `data/staff-log.jsonl` (and the staff test can create `data/bans.json`). Back up the staff log before
  testing; afterwards verify the backup is an identical prefix and remove **only** test entries (test staff names
  "Sky"/"Sam" and the "Staff (key) login" lines from test runs). The user plays on their own server during long
  sessions and their own entries (e.g. "blobfishey (staff key)") land in the same file — never blindly truncate.
  Delete a `data/bans.json` the tests created (it normally doesn't exist), and the temp stats/wallet files.
- `data/wallets.json` is real players' money. Tests must use `BULLIS_WALLET_FILE` pointing at a temp file.
- Don't create accounts for the user (ngrok/Cloudflare etc.) or start real public tunnels yourself.
- Don't send the user's email anywhere.

## 3. The platform (brief)

Node.js + Express + Socket.IO server, ES-module browser client, Three.js r186 (vendored at `/vendor/three/`).
`npm start` (port 3000, plus port 80 / mDNS short link when possible), `npm run dev` (watch), `npm run share`
(internet tunnel via ngrok or Cloudflare, configured in `data/config.json` "tunnel" or env vars).

Key pieces (see README "Project layout"):
- `server/core/`: `Room.js` (lobby, settings, **5 s start countdown** with an optional game `preview`, host can
  cancel; `BULLIS_COUNTDOWN_MS` env overrides), `RoomManager.js` (sockets, `net:ping`, rooms), `BaseGame.js` (game base
  class: `emit(type, payload, toPlayerId?)`, `sync(playerId?)`, `setTimer`, `announce`, `player()`, `getState(viewer)`
  per-viewer snapshots, `onAction`, `end`), `GameRegistry.js` (auto-discovers `server/games/*`; `meta.shop`, lobby
  widgets), `Wallet.js` (site-wide money, shop, equip; rounds pay via `results.playerMoney`), `Staff.js` (staff panel,
  game staff actions/commands), `Tunnel.js`, `Moderation.js` (bans, staff log), `Stats.js`, `Auth.js` (optional
  Google sign-in).
- Client: `public/js/app.js` (router), `public/js/core/` (net.js with ping loop, ui.js, gameHost.js mounting a game's
  `client.js` with `ctx` = { me, send, serverNow, player, sound, ui, fullscreen… }), `public/js/views/` (home, room with
  countdown overlay + invite modal, staff panel), `public/css/main.css`.
- Games: `wordbomb`, `blockcraft` (Bullis Craft), `granny`, `verity` (office game with Verity's ball + parcel + true
  form + AI dialogue), `runfromverity` (current focus), `_template`.
- Adding a game: server class `extends BaseGame` with `static meta` (settings, staffActions, stats, howToPlay) and
  `static init/preview/onStaffCommand`; client `public/games/<id>/client.js` exporting `{ mount(root, ctx) }`.
- Pending, never answered by the user: which voice provider to use for a voice feature (OpenAI vs Fish Audio).
  Don't implement until they answer.

## 4. Run from Verity — what it is

Asymmetric hide-and-seek horror in the Backrooms (Level 0: yellow wallpaper, damp carpet, hum). One player is Verity
(ThatMob's Minecraft-horror character) or a bot is; everyone else hides with guns and cardboard blocks. Hiders win by
switching on breakers and escaping through the exit, or surviving the timer. Verity grabs ("pins") a hider, friends
have 2 s to shoot him off, then he eats the brain (cartoonish, no gore).

**Source-faithful look of Verity (keep it this way):** his ball = 50 cm glossy lemon-yellow plastic ball with a
printed face (two small black oval eyes, a thin smooth U smile with dimple ticks; moods include a creepy wide grin of
gritted teeth); he arrives in a cardboard parcel with his label ("VERITY™ Personal Helper Friend", his face on it).
His true form = a 21-foot skeletal, sickly yellow humanoid, hollow black eyes, human teeth, gaping grinning mouth,
crawling under the ceiling. In the series his face turns sinister before the true form is revealed. Built
procedurally in `public/games/verity/engine/` (`figures.js` makeVerity/makeBox/faceMaterial, `face.js`,
`monster.js` makeMonster, `textures.js` TextureLib incl. `parcelLabel()`), reused by Run from Verity.

### Files
Server `server/games/runfromverity/`:
- `index.js` — the game class: settings/meta, constructor (event pick, level gen, hiders, Verity state `this.v`),
  tick loop (50 ms), hiders (fear, linger, breakers), Verity (states, grab/eat, damage, knockDown, vanish/comeBack),
  hit parts (`partsOf`), `shotHits`, `shoot` (per-gun), orbital strike, abilities (`ability()`), ghosts, eyes, blocks,
  actions (`hiderAction`, `verityAction`), end/payout, snapshots (`verSnap`, `sendTick`, `getState`), staff actions.
  Mixins assigned at the bottom: `EventsMixin`, `FormsMixin`.
- `events.js` — the round's Event logic (EventsMixin). `forms.js` — ball form + parcels (FormsMixin; exports FORM,
  PARCEL, FROM_BOX, NOT_BALL). `bots.js` — VerityBot and HiderBot.

Shared engine (ES modules, imported dynamically by the server in `init()`), `public/games/runfromverity/engine/`:
`maze.js` (seeded level generator, collisions `blocked/slide`, `los`, `raycast/raycast3`, `findPath`, `walkable`,
`wallsNear/breakWalls`, constants CELL 2.5, CEIL 3, EYE 1.62, HIDER_R 0.3, VERITY_R 0.55, REACH 2.4), `guns.js`
(HP 300, WOUND 100, all guns), `events.js` (Event catalog + `pickEvent`), plus client-only `world.js` (level build,
per-cell lighting `cellLit()` shader patch, `rebuildWalls`), `figures.js` (hiders, guns, items, blocks, eyes),
`textures.js` (RoomsLib, falls back to the office TextureLib; `parcelLabel()`), `audio.js` (RoomsAudio extends the
office audio: synthesized Web Audio, no files), `post.js` (HuntPost: flash/tint/glitch/fear).

Client `public/games/runfromverity/`: `client.js` (RunGame class: engine load, level, state/events, monster render,
camera, lights, fx, hit prediction, audio, network), mixins `hud.js` (HUD, ABILITIES list with keys, slots, map,
start screen), `hider.js` (hider controls, guns, interact/E, blocks), `seeker.js` (Verity controls/camera), `eventfx.js`
(Event visuals), `forms.js` (ball render + transformation + parcel/box events + prompts), plus classes `parcels.js`
(ParcelFx), `orbital.js` (OrbitalFx), and `armory.js`, `lobby.js`, `staff.js`, `style.css`.

### Gameplay systems (current state)
- **Difficulty** (easy/medium/hard) sets his crawl/lunge speed, heal, reset time, cooldown ×, reach, bot senses,
  hider ammo/blocks/stamina (`DIFFICULTY` in index.js).
- **Verity rules:** he can only grab when all of him (hips, middle, head) is in the victim's plain view (`inFullView`),
  never through walls/corners; after noclip he needs 1.5 s before grabbing. 300 HP in three 100 "wounds"; wounds heal
  one at a time if left alone; at 0 he's down, glitches out, comes back (he picks one of 3 far spots). Click = grab.
- **Abilities** (key): lunge Shift, jump scare Q, flicker E, ghost R, mimic F, noclip Space, watcher eye 1, sense 2,
  blackout 3, **ball form C**, **parcels B**, taunt T, camera V, map M.
- **Guns & money** (`engine/guns.js`): carbine (free, semi, 3 hits), pistol (quiet), revolver, shotgun (pellets,
  stagger), rifle (auto), minigun (spin-up), sniper (one-shot, one round at a time, ammo box = 1 round), staff-only
  orbital strike cannon (laser crossfire from the sky erases him and breaks walls). Bought in the armory with
  site-wide money; staff own everything and can give guns/money (staff panel "Game tools").
- **Events** (one per round, revealed in the countdown; setting: random / none / pick one): Cardboard Kingdom,
  The Crumbling, The Mist, Doppelgänger, Payday, Gun Roulette, Lights Out, Blood Moon, Supply Drops, Haunted,
  Adrenaline. Details in README and `engine/events.js` / `server/.../events.js`.
- Hiders' laser and flashlight start ON. The site top bar shows ping.

### Latest feature: ball form + parcels (forms.js, both sides)
- **Ball form (C):** state `v.form` 'big'|'ball'; changing = state `'shift'` (`v.shift = {from,to,at,until}`; grow
  0.9 s, shrink 0.7 s). Growing has **no cooldown**; shrinking is only allowed **15 s after he last grew**
  (`v.cds.form` set when he becomes big; fixed, not scaled by difficulty/events). Ball rolls at crawl × 1.3, can't
  grab/lunge/jump scare/tear blocks (`NOT_BALL`), hit sphere r 0.3 at y 0.25. Comes back from a knockdown big.
  Client: flicker between models with glitch, face turns sinister first; ball face smiles far away, gritted grin close.
- **Parcels (B):** context key — next to a parcel → climb in; in one → climb out quietly; otherwise (cooldown 50 s ×
  difficulty) place 15 new parcels (one in front of him, ~4 around him, a few near hiders, rest random; random ids;
  life 90 s; decoys "scoot" a little; clients shake them randomly). In a parcel: `v.state = 'box'`, `v.box = id`,
  creep 0.85 m/s, only flicker/mimic/sense/blackout allowed (`FROM_BOX`), click = burst out (true form, short lunge,
  immediate grab attempt). Hiders: shoot a parcel (decoy bursts; his → he's out + damaged) or open with E within 2.8 m
  (decoy → jack-in-the-box + Verity gets an alert; his → he's out, flinch, 1.4 s grab cooldown). Collapses and orbital
  strikes destroy parcels / force him out.
- **No-leak rule (important):** while he's in a parcel the server never sends his position/form to anyone but him:
  broadcast tick has `v = { st:'box', hid:1, … }`, his player gets `'vt'` with the real snapshot; `boxIn` goes only to
  hiders who had line of sight; parcel lists never say which is real (`mine` only for him); fear, sounds, spectating,
  block-placement messages and pings must not depend on his stale position. Keep this invariant in any change.
- Bots: VerityBot rolls as the ball only while patrolling far (grows when someone's within 8.5 m or a block is in the
  way), drops parcels near unfinished breakers / open exit and ambushes from one (`ambushSpot`, `toParcel`, `boxed`).
  HiderBot shoots or opens parcels it sees. Bot win rate was checked to be about the same as before these features
  (user previously asked to make him a bit easier — keep the bot's overall strength stable).

### Network/snapshot conventions
- Server → client: `game:event` {type, payload} (broadcast or to one player) and `game:state` (per-viewer full
  snapshot via `getState`). `tick` every 50 ms when dirty: `h` hiders, `v` Verity, `g` ghosts, `fk` the Event copy,
  `pc` parcels (only when changed). Client → server: `game:action` {type, payload}; moves validated for speed and
  collisions (too fast → `tp` snap-back with `tpSeq`).
- Client mixins use `this` = the RunGame; `this.v` server Verity snapshot, `this.vr` rendered position.

## 5. Testing workflow (do this for every change)

1. Back up the staff log: `cp data/staff-log.jsonl <scratchpad>/staff-log.bak`.
2. Start an isolated server in the background (never port 3000):
   `PORT=3100 BULLIS_MDNS=0 BULLIS_PORT80=0 STAFF_KEY=t-3100 BULLIS_STATS_FILE="$TMPDIR/bg-stats.json" BULLIS_WALLET_FILE="$TMPDIR/bg-wallets.json" BULLIS_COUNTDOWN_MS=1500 node server/index.js`
3. Run tests with `URL=http://localhost:3100 STAFF_KEY=t-3100`:
   - `node scripts/runfromverity-test.js` (parts A–J; `ONLY=J` etc. runs one part; full run ~10 min). J = ball/parcels.
   - Other suites: smoke, chat, staff, autopilot, granny, verity, verity-night, craft (`scripts/*-test.js`).
   Tests are timing-sensitive; on battery/idle the Mac slows down and random checks fail — judge by a normal run.
   Some checks depend on map luck; make them robust rather than retrying blindly.
4. In-process bot simulations (fast, virtual clock): load `server/games/runfromverity/index.js`, stub `room`
   (sendTo/broadcast/systemMessage/endGame/getPlayer), `await Game.init()`, construct with 3 bot players, override
   `Date.now`, call `g.tick()` in a loop; tally outcomes/events, check for exceptions and leaks. Useful for balance.
5. Visual checks in the built-in browser pane (it's usually hidden, which throttles timers):
   - Set `localStorage.bullis.debug = '1'` and reload → `window.__rfv` is the game instance.
   - `computer` screenshots work even while hidden (show DOM HUD).
   - For WebGL frames: call `g.loop()` manually and immediately `g.canvas.toDataURL('image/jpeg')`, POST to a tiny
     local receiver, then Read the jpg. dt is capped at 0.05 per step.
   - Drive the other role with a node socket.io script exposing HTTP commands; call it from the page with
     `fetch(url, {mode:'no-cors'})`. Keep JS calls short (45 s limit). Server-side timers (e.g. parcel life) keep
     running in real time.
   - Remove the debug flag afterwards.
6. Cleanup: stop the test server and helper scripts, delete temp files, restore the staff log as in §2, then tell the
   user to restart their server.

## 6. Loose ends / ideas

- The jack-in-the-box ball's shine was toned down (it blew out under a flashlight at arm's length) but that final look
  wasn't re-checked visually.
- Tunable numbers if the user wants balance changes: `FORM` and `PARCEL` in `server/games/runfromverity/forms.js`,
  `ABILITY` and `DIFFICULTY` in `index.js`, guns in `engine/guns.js`.
- Voice provider question (OpenAI vs Fish Audio) still unanswered.
- When adding a Verity ability: server `ABILITY` + `ability()` case (respect ball/box restrictions and the no-leak
  rule), client `ABILITIES` in hud.js (key, icon, tip), seeker.js handling, events in client.js/forms.js, bot usage in
  bots.js, how-to-play text (index.js meta + hud.js start screen), README, and a test part.
