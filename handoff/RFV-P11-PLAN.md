# Prompt 11 plan: floor 2, the warehouse and the elevator's parts

(Written before the work started, 2026-10-26, so a session that gets cut off can pick it up. The "what changed" note
goes at the bottom of RFV-HANDOFF.md as usual; where it and this plan differ, the note wins.)

**Done** (2026-10-26): see "What changed: prompt 11" at the bottom of RFV-HANDOFF.md for what was built.

## The floor

- `RUN = ['lift', 'parts', 'vault']`. `FLOORS.parts`: n 2, its own time share, hide, late, squeeze; `level: 'warehouse'`
  (its own look and rules, whatever the round's level); `lift: 'stuck'` (they arrive in the car, its doors jammed; once
  fixed it's the way on: `map.exit` is the cell in front of it, like floor 1); `button: true` (it goes when someone's
  pressed its button and everyone alive is in).
- Arriving: the ride from floor 1 is the **breaking ride** (longer: `LIFT.stuck`): normal, then a bang, the car drops,
  sparks, the light dies and flickers red, an alarm bell, grinding, a crunch: stuck. Doors stay shut (jammed).
- **Pry**: hiders in the car hold E on the doors; progress shared, rate `n^0.75` (alone `PRY.ms`). Moving off lets go.
  Loud (a lead for him). If they're still jammed `PRY.give` ms into the hunt, they give way on their own.
- **Parts**: `engine/parts.js`: 12 kinds (fuse, gear, cable spool, pulley, motor, control board, brake pad, battery,
  lever, counterweight, relay, governor), each a model (`engine/partmodels.js`). A round picks `breakers` of them (the
  room's Breakers setting, 0–6). Server items `kind: 'part'`, `part: id`, placed far from the car, spread out, tucked
  against walls/racks, a blinking amber tag so they can be found in the dark.
- **Carry**: one at a time (`h.part`), slower (×0.85, heavy ones ×0.72), drawn on them (others: under the arm; you: in
  your left hand). Dropped when eaten, when they leave, or by the drop key (X).
- **Fit**: in the car, at the open control cabinet on its back wall, hold E (`PART.fit`). Every part fitted (and the
  doors pried) = the elevator works (`exitOpen`). The cabinet shows a slot per part (its label; fitted ones in place,
  lamp green). The HUD lists the parts still needed.
- **Button**: in the car (the button panel by the doors), E. Arms it (`lift.called`): it goes as soon as everyone
  alive is in (the floor-1 rules: nobody pinned, none of him in it). The dead turn, as on every departure.
- Time up on floor 2: if it's fixed, a minute's overtime (it goes once they're all in); if not, the run ends there
  (whoever's alive survived).
- Verity: guards the car (bot: patrol scores near it once parts are going in; leads from prying, pick-ups, fitting),
  chases carriers (heard further: the part clanks). His map shows loose parts. Smash (Q) has nothing to smash there.
- Hider bots: pry in the car, fetch known parts (shared knowledge, one each), fit them, then into the car, press the
  button.
- Staff: "Open the exit / power the elevator" on floor 2 fixes it (pries and fits everything).

## The warehouse (maze.js LAYOUTS.warehouse; themes/textures/props/world)

- `map.ceil` (5.5 m; `M.ceilOf(map)` everywhere `M.CEIL` meant this map's ceiling): walls to it, the roof, raycast3,
  TNT, the cameras. The car stays 3 m inside (a wall piece above its doors outside).
- Layout: a braided maze base, big rack halls (pallet racking on cell edges, `KIND.shelf`, every line or every other:
  wide aisles), an open dispatch hall (crate stacks: new `KIND.crate` edges; steel columns: pillars), small offices.
  No limitRuns (open). Light: a sparse grid of high-bay lamps, most dead, pools of sodium light, BFS falloff (not
  through walls). Palette sodium / cold blue / white.
- Look: corrugated steel cladding over a block base with a hazard band, sealed concrete with tyre marks and yellow
  lines, a corrugated roof with trusses, high-bay lamps on chains (fixture 'highbay', only on lamp cells), orange-and-
  blue pallet racks loaded with pallets, boxes, shrink-wrap, drums; big plywood crates; steel I-columns with guards;
  roller shutters on the outer walls; red emergency lamps (unlit glow). No extra real-time lights (the light field and
  the existing pooled lights only).
- Browser: a texture library per level (`libFor`, sharing the base library and the common textures), the theme and
  the audio bed swapped with the level (`swapLevel`), `this.floorLevel` for what the floor looks like.

## Tests, sims, docs

- New part W (in-process): floor 2's map (warehouse, stuck car, ceiling, no breakers/vault), parts = breakers (0–6,
  distinct kinds), pry (alone, faster together, walking off, gives way), pick-up/carry/one at a time/drop key/drop when
  eaten/pick up again, fit (in the car, held, needs the part), fixed, the button (needs fixed, in the car; arms it),
  everyone in → ride to 3, the dead on floor 2 → Veritys on 3, time-out (fixed: overtime; not: ends), bots doing it.
- U updated for the 3-floor plan; V over the wire through floor 2 (pry, a part, fit, button) to floor 3.
- Sims (handoff/rfv-sims.js gets floor-2 knobs), whole suite, browser check (darkness, breaking ride, part looks).
- README, howToPlay, the HUD guide, start screen, the Floors setting text; the handoff note.
