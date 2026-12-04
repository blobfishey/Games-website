# Run from Verity on an iPad: what couldn't be done by touch (audit, 2026-12-03)

Written before any change, from reading `client.js setupTouch`, `keys.js`, `hider.js`, `seeker.js`, `hud.js`,
`tasks.js`, `hacker.js`, `ventfx.js`, `gearfx.js`, `style.css`, `gunsmith.js`, `upgrades.js` and the site's
`index.html` / `gameHost.js` / `room.js`. ✓ = worked by touch before, ✗ = didn't, ~ = partly.

## How touch worked before
- `this.touch` was decided once at load by `(pointer: coarse) and not (pointer: fine)`. An iPad with a trackpad or
  Magic Keyboard reports a fine pointer, so it got **no touch controls at all** (and pointer lock instead).
- `setupTouch` built: a move stick (bottom left), drag-to-look on the canvas, 🔫 🎯 ✋ 📦 🔄 🔦 🥛 🏃 🧨 🤲 ⭐ for hiders,
  one ✋ for him, ⏸. Verity's ability buttons were the HUD's slot bar (`hud.js`), moved to a column on the right.
- Layout rules used `.rv:has(.rv-touch)`, so once built they could never switch off.

## Hiding (`ACTIONS.hider`)
| Action | Before | Notes |
|---|---|---|
| forward / back / left / right | ✓ | stick |
| run (hold) | ~ | 🏃 toggle only; no "push the stick further to run" (the knob stopped at the ring) |
| aim (hold) | ~ | 🎯 toggle (fine), but it didn't cancel placing a block as the key does |
| crouch / crouchHold | ✗ | no button |
| use (hold E: breakers, fixing, reviving, the vault door, the button, prying, fitting) | ~ | ✋ pointerdown/up, but **no pointer capture**: slide the finger off the button and the hold never let go |
| reload | ✓ | |
| melee | ✗ | |
| laser | ✗ | |
| flash | ✓ | |
| block (place) | ✓ | 📦, then 🔫 puts it down; cancel = 📦 again. **Rotating**: blocks and objects have no rotate action on any input: a block goes in the cell you look at, an object turns square to how you face (so you turn yourself) |
| drink | ~ | 🥛 always shown, even with no water |
| tnt | ✓ | 🧨 once you have some |
| drop (a part, floor 2) | ✗ | |
| grab (objects) | ✓ | 🤲 |
| toss | ✓ | 🔫 throws while carrying |
| ping | ✗ | |
| getup (mash) | ✓ | ✋ and 🔫 mash |
| gear (tap or hold: laptop 0.45 s) | ~ | ⭐ tap/hold, no pointer capture (the laptop's hold could stick) |
| nvg | ✓ | ⭐ toggles goggles too |
| list (Tab: who's left + missions) | ✗ | |
| **fire** | ✗ | 🔫 called `shoot()` directly: **no automatic fire, no minigun spin-up**, no "shot waits for the fire rate", no lowered-while-running rule (it skipped `pullTrigger`/`trigger`) |

## Playing him (`ACTIONS.verity`)
| Action | Before | Notes |
|---|---|---|
| move | ✓ | stick |
| attack (grab, burst out of a parcel, smash an object) | ✓ | ✋ |
| lunge, sabotage, flicker, ghost, noclip, sense, blackout, form, boxes, special | ~ | the HUD slots took a tap, showed cooldowns and the too-hurt grey; but **34–52 px**, in a column high on the right, out of the thumb's reach; the hold to grow back / drop the disguise works |
| taunt | ✗ | |
| camera (first/third) | ✗ | in Settings only |
| map (big map) | ✗ | |
| list | ✗ | |
| vents: pick 1/2/3 (`ACTIONS.other` back1–3) | ✓ | the vent buttons take a tap |
| vents: look round | ~ | touch drag turned him, but ignored the vent's pitch limits (−1.55…−0.2) |

## `ACTIONS.other`
- job (lever: hold on the switch ✓; laptop firewalls: tap the bars ✓; wires: drag ✓), back1–3 ✓.
- Gunsmith gsLaser / gsLook / gsView: its own buttons ✓; drag to turn and pinch ✓ (pointer events).

## Everything else in a round
- Two fingers: the stick and look used their own pointer ids, but **every finger on the view turned the camera**
  (two fingers looking = double speed), and buttons had no capture.
- Watching (dead, got out, spectator): ✗ "tap to switch" did nothing (the mouse handler returns when unlocked; watchers
  had no buttons). Hiders who were out had 🔫 for it.
- Pause ⏸ ✓; the start screen, ❓ Help, Settings ✓ (buttons). Settings had no touch look sensitivity (mouse sensitivity
  hidden), no invert, no button size, no left-handed. ⌨️ Keybinds hidden on touch (nothing shown instead).
- In-round chat ✗ (the room's chat panel is beside the game, not in it; full screen hides it).
- Help text, prompts and guide: `keyHint` swapped only 8 actions for icons; the rest printed key names ("Hold E" ok,
  but "X: put it down", "V", "T", "Tab", "C", "Mash Space"…). `howToPlay` (lobby) named keys.

## Safari on iPad
- No pointer lock: `touchPlaying` ✓ (but only when `this.touch` was set at load). A failed `requestPointerLock` on an
  iPad with a trackpad left the start screen up forever.
- Sound: `begin()` starts it ✓; **not resumed** after the iPad sleeps or the tab is switched (iOS leaves the context
  'interrupted', and `start()` only resumed 'suspended').
- Double-tap / pinch zoom, long-press selection and callouts, page bounce: `user-select: none` on `.rv` only; no
  `-webkit-touch-callout`, no `gesturestart` block, no `overscroll-behavior`, the viewport meta had no `viewport-fit`.
- Height: `.rv` is `min(78vh, 760px)`, full screen `100vh` (Safari's `vh` includes the hidden address bar).
- Fullscreen: `toggleFullscreen` handles `webkitRequestFullscreen` ✓; the game only listened to `fullscreenchange`.
- No web app manifest, no apple-touch-icon, no `apple-mobile-web-app-capable`.

## Memory / speed
- `texcache.js` keeps **3 levels** of painted canvases in memory (+ shared). On an iPad that's the main risk.
- `startStep(touch)` used `this.touch` (input-based): an iPad with a trackpad started at a desktop step.

## The rest of the site
To check by touch: home, sign in, accounts, rooms, lobby, chat, results, the tree (pointer events, pinch ✓ by code),
the Gunsmith (✓ by code), the staff panel, hover-only tooltips (`title=`), the other games in `public/games/`.
