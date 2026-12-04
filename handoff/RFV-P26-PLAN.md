# Prompt 26 plan: helper computers (written 2026-12-01, before any code; nothing built yet)

The session that wrote this ran out of usage after reading the code. Nothing in the project was changed. This is the
design it settled on, with the code facts it found, so the next session can start building straight away.

## What the code already gives us (found while reading)
- `Room.sendTo(playerId, …)` (to `p.socketId`) and `Room.broadcast(…)` (to `room:CODE`) are the only ways a game
  reaches browsers. `BaseGame.emit/sync` go through them. RFV's per-player ticks (`sendTick`, hidden-from-him
  versions) use `emit(…, playerId)` → `sendTo`. So **mirroring = hook those two functions**.
- `socket.data.power` / `Room.setPower` / `room.powers()` hold each computer's score (prompt 25, `core/Power.js`).
- Staff: `Staff.roomAction` switch + `log(msg)` in `_wire`; `staffKit.roomControls` buttons; overview players carry `power`.
- RFV client: rendering happens only in `loop()` (`post.render`), `compileHidden()`, `warmFigures()`, `fun.js` compile.
  Every texture is painted through the `paintKept(id, paint)` hook (`engine/texcache.js painter`). `typefx.greySkin`
  reads the skin canvas's pixels (so paint `base:skin` for real even in light mode). The camera is set in
  `updateCamera` from `hiderCamera`/`seekerCamera` (`{eye,yaw,pitch,roll,fov}`; seeker toggles `camera.layers` 1).
  `hiderCamera` also poses the gun (`gunView.pose(adsT, kick, bob, sway, rl, lowerT, fire, punch)`, `reloadK`,
  `crouch`, `root.visible`). `onShot` skips your own shots (`p.by === me`: "drawn when you fired").
  `network()` sends `move` at 20 Hz via `ctx.send`. Graphics menu: hud.js `S.settings` (`prefs.quality`).

## Design
**Server: `server/core/Helping.js`** (made in RoomManager, `manager.helping`), opt-in by `meta.helpers: true`
(RFV) and a `helpTeam(playerId)` game hook (BaseGame default null; RFV: 'hider' / 'verity' / null for spectators).
- Computers = identified sockets with a score: room players' main tabs, plus helper tabs (`help:tab`).
  `socket.data.help = { agree, want, tab }` from `help:set` (the browser remembers the answers in localStorage).
- Pairing runs at round start (in `Room._launch`, **before** `game.sync()`, so the helped browser knows before it
  mounts) and every ~3 s while playing. Struggling = participant with score < 25, or reported fps < 30, or load
  > 10 s, and `want !== false`. Helpers = agreed, score ≥ 50, not hidden, own fps ≥ 40; capacity 1 (fast),
  2 (≥ 110), 3 (≥ 160) unless staff set a load. Order: staff picks → preferred → not in the round (spectators,
  helper tabs) → same team in the round. **Team rule per person** (a helper tab has its player's team): different
  non-null teams only if staff trusted it; re-checked every pass (someone eaten turns Verity mid-run → link stopped).
- A link: `{ id, helped, helperSocket, token (one-time, 60 s), state connecting/streaming/fell back/no direct
  connection, delay, quality }`. Helper gets `help:draw { token, link, quality }`; helped gets `help:link`.
- Draw frame joins with `help:join { token }` → registered as a **mirror** of the helped player:
  `sendTo(helped)` for `game:*` also goes to mirrors, `broadcast` also goes to a `room:CODE:draw` channel; on join it
  gets `room:state` + `getState(helped)`. Mirrors never get a `playerId`/profile and nothing they send reaches the game.
- Signaling relay `help:signal { link, sdp | cand }`. Drop non-`host` candidates and host IPs that aren't private/
  loopback/link-local (`.local` mDNS names kept); optionally add a copy of a `.local` candidate with the sender's
  private LAN IP as the server sees it (helps where multicast is blocked).
- Helper reports `help:stats` (its page fps, hidden?, per link draw fps/size); helped reports delay/state. Helper
  page fps < 40 or hidden → hand its newest link off. A fallback for delay/stutter: no more auto help for that player
  this round (staff pick still works); helper lost: re-pair allowed.
- Never touches rewards/stats. Staff actions in `Staff.roomAction` (logged): `helpPick {helper, players}`,
  `helpPrefer`, `helpLoad`, `helpTrust`, `helpStop {link}`, `helpRoom {on}` (whole room off), `helpTab {tab, code,
  players}` (a trusted helper tab to another room). Staff can only choose computers whose player agreed.
- `help:computers` (room) → live list: everyone gets names + tier; staff also score, fps, load, agreed, links with
  delay/quality/state.

**Client core: `public/js/core/helping.js`** (imported by app.js): consent pop-up once (score ≥ 50, in a room;
text from the brief), remembered; "🖥️ Helping 2 players · Stop" badge; spawns hidden iframes `/draw.html#token`
(off-screen, not display:none); `helpedStream()` for games: the answering RTCPeerConnection (`iceServers: []`),
the `<video>`, the data channel, delay measurement and fallback callbacks.
**`public/draw.html` + `public/js/draw.js`**: no profile, no power benchmark; own socket, `help:join`, loads the
game client and mounts it with a draw ctx (`ctx.drawFor = { quality, pose() }`, `ctx.send` no-op, muted sound),
`canvas.captureStream(fps)` → offer, data channel `look` (unordered, no retransmits).
**`/helper` route** in app.js (HelperView: identified like the main tab, only helps, says to keep the window visible:
a hidden or fully covered window stops drawing).
**Computers panel**: room.js "🖥️ Computers" button by the Players panel head → live modal; staff controls from
staffKit (`computersControls`).

**Run from Verity**
- *Helped (light) mode* when `help:link` arrived before mount: `paintKept` returns tiny stub canvases (real paint
  later into the same textures: `tex.image = real; tex.dispose(); tex.needsUpdate = true`), skip `compileHidden`/
  `warmFigures`, skip `post.render` while the video shows. All game logic, HUD, sounds, input and `move` to the server
  run as now. Each frame send over the channel: seq + time, camera (position incl. shake, rotation, fov, layers mask),
  the post params object, `p`, `bodyYaw`, gun pose args/reloadK/crouch/visible, flashOn/battery, laserOn, nvOn,
  placing, shotAt. Video element under the HUD; mid-round pairing just shows the video (already loaded = instant back).
- *Fallback*: delay > 120 ms for 3 s, no new frame for 1.5 s, or the link closes → message, render again. Background
  loading while helped if score ≥ 25 or every texture is on disk (one texture per idle slot); otherwise "Loading the
  3D view…" with progress on fallback. Graphics menu: "Helper computer: On / Off" (`want`).
- *Draw-for mode* (helper's hidden frame): HUD hidden, no audio/input/network, fixed size (e.g. 1280×720, ratio 1),
  skip hider/seekerUpdate and updateHud; apply the latest packet, set the camera from it, post from it; draw own shots
  from the server's `shot` event (muzzle at `gunView.rifle.muzzle`, `motion.shot()`).
- *Measuring delay*: the draw frame renders the 3D at W×(H+8) and writes the packet seq (8 bits, scissor-cleared
  black/white blocks) in the bottom strip; the helped page reads it with `requestVideoFrameCallback` + a tiny canvas
  and hides the strip (video sized (H+8)/H, overflow hidden). delay = displayTime − sentAt[seq].

**Tests (minimal)**: staff-test.js check (pick, prefer, stop); two or three tabs on the isolated server (pairing
picks the slow tab, stream shows with a local HUD, `move` still reaches the server, fallback when the helper tab
closes, team rule). CPU throttling wasn't available to prompt 25 (CDP refused, pane has none): stand in with a forced
low score plus busy-work per frame in one tab, and say so. The built-in pane stops rAF when hidden, so the stream
only runs while it's visible. Docs: README, howToPlay, hud.js guide, handoff.
