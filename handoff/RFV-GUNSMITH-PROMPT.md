# Prompt: the Gunsmith (gun attachments screen)

Suggested effort (Opus 5.5): **xhigh**. It touches models, a new 3D screen, the tree, the wallet, the server and the in-round gun.

---

Read `handoff/RFV-HANDOFF.md` first and follow its hard rules. Other sessions may be editing the same files, so make small, exact edits, and add your "what changed" note to the bottom of the handoff.

## What to build

In Run from Verity, add a **Gunsmith**: a full-screen 3D screen that opens when you pick or inspect a gun. You see your gun up close in a detailed room. You can turn it around with the mouse and change its parts: **optic, laser, magazine, muzzle, grip, stock and finish**. Every part has a realistic, detailed 3D model. The parts change how the gun handles, and you see them on your gun in the round (first person) and on other players (third person).

### 1. Where it lives (fit it into what's there)

- Today the upgrade tree (`upgrades.js`, `engine/tree.js`) is the only place to unlock **and** pick things (see the note at the top of `armory.js`). The owner has decided that **gun parts are bought and equipped in the Gunsmith**, not in the tree. Guns themselves, Verity types, abilities and the other upgrades stay in the tree. So:
  - **Buying parts happens in the Gunsmith.** A part you don't own shows its price (from $250, like the tree) and a **Buy** button. Buying asks to confirm, spends from the same wallet the tree uses, and equips the part straight away.
  - Some parts need another one first (e.g. Drum mag needs Extended mag). A part like that shows what it needs, with no Buy button until you own it.
  - A part is bought **per gun** (a scope for the rifle doesn't give you one for the sniper), unless you decide one-buy-fits-all is clearer. Write down which you chose in the handoff.
  - **Buying goes through the server**: a new message that checks the price, the money, the "needs first" part and that the part fits that gun. It uses the same wallet code as tree buys, so missions, refunds and the no-farming rules all still hold.
  - **Move the existing part nodes out of the tree**: the sight and laser-colour nodes (`gun.<id>.sight`, `guns.laserTint`, `guns.laser`), and any magazine-size nodes that are really "a bigger mag". Where one sat in the tree, the tree shows a small "Gun parts are in the Gunsmith" link that opens it. Anyone who already bought one keeps it as an owned part in the Gunsmith, with no refund, no double charge and nothing lost. Fix any tree links that needed those nodes first.
  - **Equipping** also happens in the Gunsmith. Open it from the gun cards in the tree, from the lobby's loadout and from the start screen's loadout chips. Keep the start screen minimal: just a button or a click on the chip, with no new clutter.
- **Read what's there first**: `SIGHTS` and `LASERS` in `engine/tree.js` (irons, red dot, holo, scope, sniper; red and green lasers), the `gun.<id>.sight`, `guns.laser`, `guns.laserTint` and `gun.<id>.mag` effects, and `gunWith()`. Build on these instead of making a second system. Existing buys must keep working: anyone who bought a sight or a green laser in the tree **owns that part** in the Gunsmith, with no refund and no double charge.
- Save each player's choices per gun (`attachments: { [gunId]: { optic, laser, mag, muzzle, grip, stock, finish } }`) in the wallet, the same way loadouts are saved now. **The server checks them**: you can only equip parts you own that fit that gun. The server applies the stat changes too, so the client can't cheat them. Tests must use temp wallet files (hard rules).

### 2. The parts (at least 3–5 per slot, each one modelled)

Use **generic names only, never real brand names**. Every part has a trade-off; nothing is better at everything. The stats feed into `gunWith()`, so they work everywhere the gun's numbers are used.

| Slot | Options (suggested) | What changes |
|---|---|---|
| **Optic** | Iron sights (default) · Reflex red dot · Holographic · 2× prism · 4× combat scope · 8× long scope (sniper only) · Canted backup irons (combo) | Zoom, aim-down-sights speed, reticle; magnified scopes get a working lens (render-to-texture or a zoomed reticle overlay when aiming) |
| **Laser** | None · Red laser module · Green laser module (brighter, longer) · Laser + flashlight combo · IR-style "faint" laser (only you see it, dimmer dot) | Hip-fire spread (`guns.laser`), beam colour (`laserTint`), whether Verity sees the beam; the combo also gives the flashlight a wider cone |
| **Magazine** | Standard · Extended · Drum · Fast-mag (taped twin) · Light polymer | Mag size, reload time, move speed, aim speed |
| **Muzzle** | None · Flash hider · Compensator · Muzzle brake · Suppressor | Recoil climb, loudness (`loud`: how far Verity hears it), muzzle flash size |
| **Grip** | None · Vertical foregrip · Angled grip · Stubby grip · Folding bipod (rifle/sniper/minigun) | Recoil, spread, aim speed; bipod: big steadiness when crouched |
| **Stock** | Fixed · Collapsible (adjustable) · Skeleton (light) · Padded heavy | Recoil vs aim speed / move speed |
| **Finish** | Factory black · Desert tan · Olive drab · Woodland camo · Urban grey · Gold (expensive) | Looks only |

**What fits which gun.** Not every slot fits every gun. The revolver gets no magazine options (offer speed-loader / cylinder options instead) and no stock. The pistol gets a compact laser and a short suppressor only. The minigun and RPG get only the slots that make sense. The **orbital** gets none. Show a slot that doesn't fit as "Not available on this gun" instead of hiding it silently.

**Balance.** Keep the bot win-rate targets in the handoff in mind. Equipped parts should be **side-grades**, not raw power. The best full kit should move time-to-down by no more than ~10–15%.

### 3. The models (realistic and detailed)

- Build them procedurally with Three.js, in the same style and helper (`K.box`, cylinders, anchors) as `engine/figures.js`. Put them in a new `engine/attachmodels.js`. No external model files.
- **Mount points.** Give every gun model in `figures.js` named anchors: `rail` (top), `muzzle`, `under` (under-barrel), `side` (laser), `magwell`, `stock`. Each part snaps to its anchor and lines up exactly: no floating, no clipping through the gun. The iron sights fold down or come off when an optic is on.
- **Detail level.** Real-looking shapes and proportions: bevelled edges, knurling, screws, rail notches (Picatinny-style ridges), lens glass with a tinted, slightly reflective coating, rubber eye cups, windage/elevation turrets with caps, a lit reticle (red dot, holo ring, scope crosshair) that only shows from behind. The suppressor has rings and vent holes. The drum mag has a winding key and a round window. The laser module has an emitter lens and a pressure pad. The flashlight has a reflector and a lens.
- **Materials.** Metal (dark, slightly rough, a little shiny on edges), polymer (matte), rubber, glass, emissive reticles. Finishes recolour the body, not the glass or rubber. Reuse materials and share geometries across copies, and dispose of them when the screen closes.
- **Performance.** Two versions of every part: a **detailed** one for the Gunsmith and first person, and a **cheap** one (few triangles) for other players' figures. Don't add or remove lights at runtime (it forces shader recompiles).

### 4. The 3D viewer

- **Turn it with the mouse.** Drag to rotate (both axes, with the up/down tilt clamped), scroll or pinch to zoom (clamped), right-drag or two fingers to pan a little. Movement eases out after you let go. A slow idle turn starts after a few seconds of no input. Double-click resets the view. Touch works too.
- **Click the gun.** Hovering a part highlights it (a soft outline or glow) and names it. Clicking it opens that slot. Picking a slot **moves the camera smoothly** to look at that spot (the muzzle for muzzle parts, the side for the laser, close behind the optic for optics, so you can see the reticle).
- **Swapping a part** animates it: the old one slides off its anchor, the new one slides on, with a small click sound.
- **Laser test.** A toggle turns the laser on in the viewer. The beam shows through dust in the air, and the dot lands on the room's back wall or target, in that laser's colour.
- **Look-through** button (optics only): the camera goes behind the sight so you see the reticle and zoom as you would in the round.
- **Side panel.** The slot list, then the options for the chosen slot (ones you don't own show the price and a Buy button). Your money shows at the top. Clicking an option you don't own **previews it on the gun** before you buy, so you can see it and its stats first, and a **stats panel with before → after bars**: damage, fire rate, recoil, spread, aim speed, mag size, reload, move speed, loudness. Green is better, red is worse. Reuse `traits()` where it fits.
- **Buttons.** Save, reset to default and cancel. Esc closes. Every key the screen uses goes through the rebindable keys (`keys.js`).

### 5. The room (detailed background)

The gun sits on a padded mat on a **gunsmith's workbench** in a believable workshop:

- A pegboard wall with tools (wrenches, screwdrivers, hex keys) and outlines drawn around them.
- A wall rack holding the other guns (cheap versions).
- Metal parts drawers, a vice clamped to the bench, a cleaning kit, spent brass, a coffee mug and a small lamp on an arm.
- Concrete floor, brick or painted block walls, a hanging industrial lamp, a fluorescent tube, and a high window with light shafts.
- **Dust in the air** (a soft volumetric look or small particles) so the laser beam is visible.
- A **target or paper silhouette on the far wall** for the laser dot to land on.
- Lighting that makes metal read well: a warm key light from the bench lamp, a cool fill from the window, rim light on the gun. Soft shadows of the gun on the mat. Light fog for depth, plus the game's tone mapping.
- Built procedurally (canvas textures for wood grain, concrete and brick, as in `engine/textures.js`). Keep the theme in line with the game, and school-safe.

The room is a background: keep it slightly out of focus (depth-of-field or soft fog) so the gun stays the star.

### 6. Performance and cleanliness

One renderer while the screen is open. It renders only while open (stops when closed or the tab is hidden). Cap the pixel ratio at 2. Dispose of everything on close. Opening and closing it 20 times shouldn't leak memory (check `renderer.info`).

### 7. In the round

- The equipped parts show on your first-person gun (`makeGunView`) and on other players' figures (cheap versions), with the finish colour.
- The optic changes your aim-down-sights view.
- The laser module is where the beam comes from (`laserTip`).
- Suppressors make shots quieter **for the server's hearing too**, not just the sound.
- The new mag shape is what moves during the reload animation.

### 8. Docs

Update the README, `howToPlay` and the Help text with a short line about the Gunsmith. Put details in Help, not on the start screen.

## Testing (keep it light: only what changed)

- Add one test part to `scripts/runfromverity-test.js`:
  - Buying a part takes the right money.
  - The server refuses a buy without enough money, without the part it needs first, or for a part that doesn't fit the gun.
  - Buying the same part twice doesn't charge twice.
  - The server refuses to equip parts you don't own.
  - It applies a part's stats (e.g. the suppressor lowers `loud`, the extended mag raises `mag`).
  - Old sight and laser buys from the tree show as owned.
- Run that part only, on the isolated port-3100 test server with the test key and temp wallet files (hard rules).
- One browser check of the screen:
  - Open the Gunsmith, drag to rotate, buy a part, swap a part in each slot, and toggle the laser (beam plus dot on the wall).
  - Take a screenshot of the gun in the room with a scope, the laser on and a suppressor.
  - Then join a round and check that the parts show in first person.
- No full suites and no balance sims unless you changed the stat numbers after a first pass.

When done, tell the owner to restart their server (Ctrl+C, then `npm start`), since this changes the server.
