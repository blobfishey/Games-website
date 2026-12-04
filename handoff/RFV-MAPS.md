# Run from Verity: the map checklist (prompts 19–22, and any map after)

Every map prompt follows this. Read `RFV-HANDOFF.md` first (its hard rules, and the "What changed" notes, prompt 18's
especially), then this. A map is **one file** plus one line in the registry, so each prompt can work in its own files
while other sessions edit theirs. Keep the rest of the game's code as it is unless the map really needs a hook; if it
does, add the hook in the shared code (small, exact edits) so the next map can use it too, and say so in the handoff.

## 1. The files

| File | What |
|---|---|
| `public/games/runfromverity/engine/maps/<id>.js` | **The map**: `export default { id, info, layout, props, objects, fx, theme?, textures?, sound? }` (below). The existing ones (`level0`, `level1`, `level2`, `level3`, `level5`, `warehouse`) are the examples. |
| `public/games/runfromverity/engine/maps/index.js` | **The registry**: import the file and add it to `MAPS` (the order is the level picker's and the README's). A map with `info.floorOnly` is never a round's level (the warehouse: floor 2). |
| `README.md` | The *Levels* table row, and its sound/look in the paragraph after it. |
| `server/games/runfromverity/index.js` `howToPlay` | Only if the map changes how to play (the levels line lists them). |

The map file **must not import the browser's modules** (`world.js`, `props.js`, `textures.js`, `three`…): the server
imports `maze.js`, which imports the registry. It may import from `../maze.js` (the grid and the layout helpers), and
must only *use* those inside its functions (never while the file is loading: the imports go both ways). Decorations,
textures and sounds get their helpers handed to them (`K`, `P`, the sound kit).

## 2. What a map provides

### `info` (shared: server and browsers; `engine/levels.js` collects them as `LEVELS`)
- `id`, `num` (the Backrooms number shown, e.g. `'4'`), `name`, `icon`, `color`.
- Text, all of it school-safe and true to the map: `text` (the start screen), `him` (his start screen), `lore`,
  `loreHim`, `announce` (the chat line as the round starts). Fun mode re-words these through `funtext.js`
  (`FUN_LEVELS`): add the map's Fun lore and announcement there.
- `rules` for him (the balance knobs; never touch `DIFFICULTY`): `squeeze` (crawl and lunge ×), `hear`, `sight`,
  `heal`, `reset`, `think`, `hearBreaker`, `beam`. Start from the closest existing level's and tune with the sims.
- Optional `flicker` (the level's own blackouts: `levelFlicker`), `floorOnly`.

### `layout` (shared; deterministic from the seed: the server and every browser build the same map)
Either the **braided-maze recipe** (as levels 1–5 and the warehouse): `braid`, `holes`, `stubs`, `maxRun`, `rooms(map,
X)`, `light(map, X)`, `dampAt(v)`, `tintAt(t)`, and `ceil`, `shelfHalls`, `keepHalls` if wanted; or a **shape of its own**:
`build(map, X)` (as Level 0): every wall starts up; open what you want with `setWall` / `carveRoom` (long corridors,
rooms off them, big halls, loops), add `map.rooms` entries (`{ c0, r0, w, h, hall, kind }`), fill `map.light` /
`flick` / `lamp` / `tint` / `damp` for every cell, and return the rooms the hiders may start in (or nothing: any room
that isn't a hall, 2 × 2 or more). `X = { rnd, ri, ns, dk, opts, seed }`: use only `X.rnd` / `X.ri` for chance (never
`Math.random`). **Every cell must stay reachable** (`allReached(map)`; `connectAll(map, rnd)` fixes it). Keep the
cell/edge grid (cells `CELL` = 2.5 m, walls on edges, pillars on corners, `KIND` for what a wall is): the rest of the
game relies on it (walls, pathfinding, his sight, breakers, the elevator, the vault, `keepWalls`, walls coming down,
`comebackSpots`).
- **Spawns**: where the hiders start is picked from the rooms you return (lit for them); his start is worked out far
  from them and the way out. Nothing to do unless you want a say (`starts(map)` for the recipe).
- **Breakers**: `breakerOk(map, c, r)` (optional) says which cells they may go in (rooms too: they need a plain wall).
- **The elevator and the vault** are placed in a dead end (one is made if there isn't one); a map with few corridors
  falls back to any cell (`liftOk` / `vaultOk` can narrow it). They must work on floor 1 (`lift: 'leave'`) and floor 3
  (`lift: 'arrive'`, vault): the path check below covers both.
- **Comeback spots** are picked by the server from open cells (nothing to do).

### `props(K)` (the browser only): decorations
A factory: `props(K) → { materials(T, lib, U), fixed(X), walls(X) }`, `K` being props.js's helpers (`cellLit`,
`glowMaterial`, `puddles`, `ceilingPipes`, `faceRuns`, `eachPillar`, `plate`, …: see `KIT` in `engine/props.js`).
`fixed` is built once; `walls` again whenever walls come down (`rebuild()`), so anything on a wall goes there. Rules:
merged meshes per material per chunk (`X.B.at(mat, x, z)`), **nothing solid** (props hug the walls, the ceiling or the
floor), every choice from a hash of where it is (`X.h`), emitters (`drip`, `steam`, `spark`) and `anim` as in the
others.

### `objects` (shared): the things lying about
`objects: { kinds: { <kind>: weight, … }, per, own? }`. Aim for **8–12 kinds per map**, from `engine/objects.js`
`KINDS` or its own in `own` (same shape): `name`, `icon`, `size` `[w, h, d]` (m), `hp` (gun damage: a pistol does 50,
the carbine 100), `mat` (its break sound and pieces: `wood | metal | plastic | glass | card`), `heavy` (slower to
carry), `col` (colours), `parts` (its look: `['box', x, y, z, sx, sy, sz, colour, rx]`, `['cyl', x, y, z, r, h,
colour, r2, segs]`, a few hundred triangles at most). `per`: objects per cell on average (0.4–0.55 so far; 100–260 a
floor). The natural set is placed for you (against walls, in corners, a few out in rooms) and run through the path
check; keep a map's kinds smallish (≤ 0.8 m across) so they fit along corridors.

### `fx` (the browser only): special effects
`fx: { build(F) → { update(dt, now), dispose() } }`, built when the floor is (levelfx.js), `F` from
`engine/mapfx.js` `fxKit`: `{ T, map, U, lib, theme, root (add to it), audio, now() (the server's clock: everyone sees
the same), fun(), cellLit, glowMaterial, chunked(T, geo, mat, items) (instanced, by chunk), hash, M }`. Flowing water
(a scrolling texture), gas puffs (a pool of sprites), sweeping lights (glow cones, not real lights), spinning turbines
(`chunked(...).set(i, …)` each frame). **The light budget: no real-time light of your own, ever** (the level's light is
the per-cell field: `map.light`, `lamp`, `flick`; changing the number of lights recompiles every shader). No
allocation per frame. Test it with `__rfv` stepping (below).

### Optional: `theme`, `textures(P)`, `sound`
For a map with its own look (the existing levels keep theirs in `themes.js`, `textures.js`, `audio.js`):
- `theme`: shaped like `THEMES` entries in `engine/themes.js` (`base`, `palette`, `tints`, `floorShade`, `baseboard`,
  `pillars`, `fixture`, `roll`, **`fog`** `{ color, density, dark }`, `mist`, `step` (footsteps), `hum`, `far`,
  `loading` lines).
- `textures(P)` → specs shaped like `LEVEL_SPECS` in `engine/textures.js` (`wall`, `floor`, `ceiling`, and any of its
  own: `{ size, paint(s), m, mv }`), `P` its painters (`wallpaper`, `blockWall`, `brickWall`, `metal`, `Surface`, …).
- `sound`: `{ bed(A, kit) → loudness 0–1, tick(A, dt) }`: the ambience (`kit`: `{ c, g, lfo, out, loop, brown,
  pink, white }`) and its now-and-then noises (`A.noise`, `A.tone`, `A.clang`, `A.creak`, positioned with `pos`).

### Hooks a map can use (added with prompt 19's Levels 1 and 2; all optional)
- `layout.breakerOk(map, c, r)` now also says where the **vault's switches** may go (maze.js `map.okBreaker`).
- `layout.wade(map, x, z)` → water you wade through: maze.js `wading()`, `WADE` (hiders ×0.85, bots too; him not; he hears
  someone walking in it from ×0.6 of his range, as if they ran; every step a splash in the browsers: `hider.js dampAt`).
- `layout.gas(map, x, z, now)` → in a puff of gas at `now` (the server's clock): maze.js `gassed()`, `GAS`. The server's
  `updateGas` makes anyone in it cough (event `cough { id, x, z }`: `levelfx.js onLevelEvent`, `audio.cough`, Fun's
  sneeze) at most every `GAS.every` ms, and it's a lead for every bot Verity within `GAS.hear` m.
- `objects.place(map, rnd)` → `[{ k, x, z, yaw }]`: spots the map picks itself, placed before the natural set (the same
  checks: inside the level, not in a kept cell, clear of walls and the others; then the path check). `objects.ok(map, o,
  rect)` → false keeps a natural one off a spot (a channel, a dock door). A kind with `fixed: true` can't be picked up
  (the server refuses, the prompt says nothing): furniture, forklifts.
- `fx`: the kit (`engine/mapfx.js fxKit`) has `camera()`, `muffle(pos)`, `light()` (the live per-cell light, the
  Flickering included) and `sprites(tex, n, { flat, lit, blend })` (a pool of soft sprites in one draw call: gas, splashes,
  ripples, dust; per-instance size, colour and alpha). levelfx keeps the fx's group as `lfx.mapFxRoot` (hide it to see
  what the effects cost).
- (added with prompt 21's military complex and containment facility) `fx` kit: `tint()` hands back a per-cell colour
  multiplier ([r, g, b] × every cell, all 1 to start; `world.js LightField.write` applies it on top of everything) for an
  alarm's red or a lockdown's amber without any real light, and `untint()` takes it away (always call it in `dispose`);
  `say(text, ms)` puts a line on everyone's screen (a PA announcement: the game's `message`); `role()`. A map's
  timed events (alarms, doors, lockdowns) are worked out from `now()` and the seed (`hash2`), so every browser agrees
  without anything on the wire.
- (added with prompt 22's Poolrooms, mall and night subway) **Deep water, a pit, a fountain**: the layout's `build` sets
  `map.deep = new Uint8Array(cells)`, 1 for something solid with the floor still drawn (the mall's fountain basin), 2 for
  a pit (no floor drawn there: world.js leaves it out, and the map's props draw what's below: a deep pool, a track bed,
  an escalator well, stairs going down). Such a cell is solid to everyone (maze.js adds a `RECT.deep` rect over the
  whole cell), it's out of every path and reach (`neighbours` never steps into it, `allReached` / `connectAll` don't
  count it as cut off: `M.deepAt(map, i)`), but it isn't wall: sight lines (`raycast`, `los`, `clearLine`) and bullets go
  straight over it, nothing's drawn there as wall, and the HUD's map shows it blue. Whole cells only. Keep them off the
  starts (a start room must have none: spawns are picked from its cells), and keep doors out of them; `liftOk` /
  `vaultOk` should refuse cells beside one. Part K's "joined up" and the path check both skip them.
- `layout.wadeHim` (a number): where `layout.wade` says it's water, his speed × that too (`M.wadeHim(map, x, z)`:
  seeker.js for a person, bots.js `speed` for the bot), his steps splash in every browser (client.js), and hider bots hear
  him from 11 m instead of 7 (bots.js). The Poolrooms: 0.85, the same as the hiders' `WADE.speed`.
- `fx` kit: `shake(pos, amt, range)` (the camera shakes a little near pos: client.js `shakeNear`; never in Fun mode) and
  `obj(id)` (one of the objects as it is now in this browser, `{ k, x, z, yaw, st }`, `st: 'gone'` once broken; null if
  there's no such object): the mall's coin ride finds its own object in `map.objs` and stops lighting up once it's broken.
- `theme` / `textures` / `sound` in the map file are used once the level's entry is gone from `themes.js` /
  `textures.js` `LEVEL_SPECS` / `audio.js levelBeds` (Levels 1 and 2 moved theirs into their map files).
- The sims (`handoff/rfv-sims.js`) take `LR='squeeze=0.6,hear=0.5,think=400'` to try a level's `info.rules` without
  editing it. Part OB checks each map has 4–12 kinds (shared or its own) and that its own kinds are complete.

## 3. The checks (all of them, before the handoff note)

1. **The path check** (objects never cut anything off): `ONLY=OB OB_LOCAL=1 node scripts/runfromverity-test.js` runs
   `checkObjects` over 300 seeds × every level × every floor kind (add the new map to the `combos` list in part OB if
   it isn't picked up). By hand: `const m = M.generate(seed, { level, size, breakers, lift, vault }); OB.checkObjects(m,
   m.objs).ok`. It checks every passage, every cell, the starts, breakers, switches, the elevator and the vault.
2. **The map itself**: generate 1,000 seeds on every size and floor kind: no exceptions, `allReached`, a lift on
   `'leave'`/`'arrive'`/`'stuck'` maps, a vault when asked for, breakers where `breakerOk` says.
3. **The balance sims** (bot vs bot, `handoff/rfv-sims.js`): `N=600 LEVELS=<id> node handoff/rfv-sims.js` (three
   floors) and `FLOORS=one` for the classic round. Target: **noneSafe** about 70% on Level 0 and every level within about
   10 points of it; tune with `info.rules` only. Run a "before" from a frozen copy of the tree (`rsync` to the
   scratchpad, `ROOT=`) when comparing. ±2 at 600 runs is noise. Use bash, not zsh, for sweeps of `K=V` knobs.
4. **Frame time**: on a **large** map, the isolated 3100 server, `localStorage['bullis.debug']='1'`, `window.__rfv`:
   step `g.loop()` by hand with a `readPixels` sync (CPU+GPU) for 60 frames at a fixed spot, compare with the map's
   props/fx/objects hidden (`g.level.props.root.visible`, `g.objRoot.visible`, your fx root), and report
   `g.renderer.info.render` (triangles, calls) and `programs.length` (no new shaders after the first frame).
5. **Fun mode** (`fun.js`): the level washed pastel (automatic), its objects in toy colours (automatic), its fx and
   sounds friendly (`F.fun()`; a Fun sound for anything scary in `engine/funaudio.js`), its text in `funtext.js`.
6. **The whole test suite** (`runfromverity-test.js` every part, plus the other games' scripts if shared code changed),
   on the isolated server, plugged in and awake (`caffeinate -i`; check `pmset -g batt`).
7. **The browser**: screenshots of the map (lit and dark), its decorations, objects (one of each kind, whole,
   cracked, broken), its fx, the elevator and vault on it, Fun mode, and a phone-sized window.

## 4. The rules (never break these)

- **School-safe**: no gore, no blood, nothing gruesome; scary is fine, gross isn't. Fun mode must be friendly.
- **Verity is he/him.** The owner is they/them.
- Faithful to the source: research the Backrooms wiki's version of the level first and match it (names, look, sound).
- Deterministic: the seed decides the map, the decorations and the natural objects (hashes and `X.rnd`, never
  `Math.random` in shared code).
- Performance: merged or instanced meshes per material/kind, chunked; no real-time lights; nothing allocated per
  frame; measure before and after.
- The handoff's hard rules (the staff key, the owner's server, the data files, stopping servers by port).
- Append a "What changed" note to `RFV-HANDOFF.md` (don't rewrite it): the map, its decisions, the sims table, the
  frame times, what was and wasn't checked.
