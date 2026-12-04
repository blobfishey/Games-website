# Prompt 18 plan: objects, and the framework for the new maps

Written before the work. Where this and the handoff's "What changed: prompt 18" note differ, the note is what was built.

## 1. The map framework (first, with no visible change)

- `engine/maps/index.js`: the one registry (`MAPS`, `mapOf(id)`, `MAP_ORDER`). Prompts 19–22 add a line here and a file.
- `engine/maps/<id>.js`, one per map (level0, level1, level2, level3, level5, warehouse), default-exporting:
  - `info`: what levels.js had (names, text, him, lore, loreHim, announce, flicker, rules, floorOnly).
  - `layout`: either the braided-maze recipe (braid, holes, stubs, maxRun, rooms(), light(), dampAt, tintAt, …: what
    maze.js `LAYOUTS` had) or `build(map, X)`, a map that lays out its own shape on the cell/edge grid (Level 0's
    loops-and-halls code moves here as one). Optional `starts(map)`, `breakerOk(map, c, r)` (where breakers may go:
    rooms too), `liftOk` / `vaultOk`.
  - `props(K)`: its decorations (what props.js `BUILDERS` had), a factory handed props.js's helpers (`K`), so map
    files never import the browser-only modules (the server imports maze.js, which imports the registry).
  - `objects`: its object kinds (ids from `engine/objects.js` `KINDS`, or its own) and how many.
  - `fx`: special effects (`build(F)` → `{ update(dt, now), dispose() }`, with helpers for instanced, chunked,
    light-free animation), run by levelfx.js. None of the existing levels needs one; the API is there and tested.
  - optional `theme`, `textures`, `sound` hooks for new maps (themes.js / textures.js / audio.js look there first);
    the existing levels keep theirs where they are.
- maze.js keeps the grid and the shared steps (generate → layout → placeObjectives → buildRects → objects) and
  exports the layout helpers the map files use. levels.js builds `LEVELS` / `LEVEL_ORDER` from the registry.
- Check: a hash of every generated map (walls, kinds, pillars, light, rooms, objectives, rects) for 5,400 maps
  (6 maps × 3 sizes × 4 lift modes × 3 darknesses × 25 seeds) from a frozen copy before, and after: identical.
- Fallbacks so elevator/vault spots still work on maps with few corridors: a last tier after the existing ones
  (never reached on today's maps, so they're unchanged).

## 2. Objects

Shared `engine/objects.js` (kinds, natural placement, the path check, footprints, the sealed rule, placing rules,
ray hits); models `engine/objmodels.js` (merged geometry per kind, whole and cracked); server mixin
`server/games/runfromverity/objects.js`; browser mixin `objectsfx.js`.

Decisions (the owner's to change):
1. **Solid to hiders**: each object's footprint is the box round it (rotated, then squared to the axes). The server's
   move check refuses a step into one (as leniently as for walls); the browser slides along them. One you're already
   inside doesn't hold you (you can walk out).
2. **Solid to him only when sealing** (the rule): on a 0.25 m grid of where a hider's middle can be (walls, pillars,
   blocks, the shut exit door and every object in the way), flood-fill the open places into regions. An object that
   touches two or more regions is part of a barricade: it cuts somewhere a hider could stand off from somewhere else.
   Those are solid to him, and he has to break them (his attack). Everything else he walks over. Worked out again on
   each change (about a millisecond); the server sends which are sealing.
3. **Carrying**: one at a time, in their arms (everyone sees it), ×0.85 speed (the heavy ones ×0.75). Hands full: no
   shooting (a click throws it), reloading, TNT, blocks, parts, breakers, switches, doors, prying, fitting or
   reviving. Put it down first.
4. **Placing**: V again puts it down where you aim (a ghost, green or red). Not in walls, pillars, blocks or other
   objects, not on anyone, not on a breaker or a switch (or right in front of one), not in the elevator or its
   doorway, not in or at the vault's door, not on a part or anything lying on the floor.
5. **Throwing**: T (or a click while carrying): an arc like TNT, a little slower. It lands and stays. The first throw
   cracks it (it looks cracked or dented); a second throw breaks it where it lands. One that hits him makes him
   stumble: half speed for 0.45 s (nothing else), and it drops at his feet (or breaks, if it was its second).
6. **Shots**: every kind has health in gun damage (a cone 40, a box 60, … a drum 320); bullets that hit one stop
   there, so it shields you from a shot and him from yours.
7. **His attack**: his click (the grab/swipe), his swat, Obesity's landing, the Lord walking, TNT, the orbital strike,
   the nuke and walls coming down all break objects in reach. A bot Verity breaks the sealing ones on his path.
8. **Breaking**: pieces fly, bounce and fade; a sound by material (wood, metal, plastic, glass, cardboard); Fun mode
   a pop and confetti. **Broken ones don't come back** (each floor has its own fresh set).
9. **Natural spawns**: from the seed (every browser builds the same set; only changes go over the wire), against
   walls and in corners, a few out in halls; never in the start room, his spawn cell, a breaker's or switch's cell,
   the elevator and the cell in front of it, the vault and the cell in front of it. Then the path check
   (`checkObjects`): nothing sealing; every start, breaker, switch, the elevator, the vault and every cell reachable
   by a hider; if not, the offending objects go. Items, parts and his comeback spots keep off objects.
10. **Floors**: each floor has its own. Nothing carried rides up (it's dropped in the car on the old floor).
11. **Bots**: hider bots plan on the cell grid with sealed edges closed (from the same grid), waypoints moved off
    objects, and slide round them; they barricade a doorway behind them now and then when he's close (cheap version:
    drop what they carry, or pick up a nearby object and put it in the doorway). Bot Verity paths through sealing
    objects at a cost and smashes them.
12. **Keys**: V pick up / put down, T throw (hiders; rebindable; touch buttons). Help, howToPlay, README.
13. **Missions**: break 25 objects (shots or throws), hit him with thrown objects, make him smash through barricades
    you built (each object once), and for him: smash objects. Counted from the server's own events only.

## 3. Tests, checks
- New in-process part **OB** (`ONLY=OB`): blocked hiders, him over them, a sealed passage stopping him, his attack
  breaking one, pick up / place (refused spots) / throw, the second throw, shots, drop on death, floors, the sealed
  rule, bots. Plus socket checks over the wire.
- `checkObjects` over 300 seeds × every level × every floor kind × sizes.
- The whole suite, the sims (before from the frozen copy), frame time on a large map before/after.
- Browser: carrying, placing, throwing, breaking, a barricade (screenshots).
- `handoff/RFV-MAPS.md`: the checklist for prompts 19–22.
