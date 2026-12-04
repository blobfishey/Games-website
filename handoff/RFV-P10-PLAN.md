# Prompt 10 plan: three floors and the elevator (floors 1 and 3; floor 2 is prompt 11)

(Written before the work started, 2026-10-25, so a session that gets cut off can pick it up. The "what changed" note
goes at the bottom of RFV-HANDOFF.md as usual.)

**Done** (2026-10-25). What was built is in RFV-HANDOFF.md's prompt 10 note, and where they differ that wins: the
server functions are `setupFloor` / `floorOpts` / `floorTimes` (not `enterFloor`), floor 3's hide is 20 s, the ones he
ate come up the stairs 45 s late, the riders' guns are topped up, floor 1's clock running out brings the elevator
anyway (a minute's overtime), and both floors have their own squeeze and time share (`engine/floors.js`).

## The shape of a run

- New setting **Floors** (`floors`): `three` (default): floor 1 → the elevator → floor 3; `one`: the classic round, as
  it is now (breakers, the exit door, and the vault if the `vault` setting is on). Every existing test keeps playing
  the classic round (`floors: 'one'` in the test rooms); new parts test the floors.
- `engine/floors.js` (shared): what each floor is (`FLOORS`: its goal, its share of the room's minutes, hide time) and
  the run's plan (`planFor(settings)`): `['lift', 'vault']` now. **Floor-2 hook**: prompt 11 adds a `parts` floor to
  `FLOORS` and puts it in the middle of the plan (`['lift', 'parts', 'vault']`), plus its server goal hooks.
- The chosen level (Level 0, 1, 2, 3 or 5) is the look and the rules of every floor of the run (one texture library,
  one theme, one audio level). The client's floor swap also copes with a floor in a different level (prompt 11's
  warehouse will need that).

## Floor 1: the elevator

- The map's exit is an **elevator car**: a dead-end cell (one made if there's none), far from where they start. Its
  doorway is a wall edge of its own kind (`KIND.lift`) while the doors are shut (like the vault's door: nothing walks,
  sees or paths through), open with a narrower frame when they're open (`M.openLift` / `M.shutLift`). `map.exit` is
  the cell in front of the car with `lift: true` (so the cables, the bots, the HUD arrow and the map keep working: "out"
  is into the car); `map.lift` is the car itself on every floor that has one. Its walls are kept walls (no blast,
  jump or Lord brings them down).
- The breakers power it (as they opened the exit): its doors open. In the car isn't safe: he can walk in, reach in and
  grab, and swat.
- **It leaves when every hider still in play is inside**: everyone alive (connected, or a bot) in the car, nobody
  pinned or being eaten, and none of him in the car (a downed one, or Falsity in disguise, too). Then the doors close
  (2.5 s: someone stepping out, being grabbed, or him stepping in, and they open again), and it goes. Alive players
  whose connection dropped ride along.
- The ride (6 s): doors shut, a hum and a shake, the floor indicator counting; then the doors open on floor 3.
- Anyone dead when it leaves **becomes a Verity** (people play him from then on; bots become bot Veritys), using the
  several-Veritys system: a new `v` each, `typeFor` their equipped type (bots: the bot type setting).

## Floor 3: the nuke

- They arrive in the car (it's dead now). The vault, its switches (one per hider who rode up) and the button, exactly
  as now (prompt 2's rules: 10 s on the door, half of them on the button for 5 s). No breakers, no exit. The vault and
  the nuke are only ever here in a three-floor run.
- The nuke going off **wins** it for the hiders (as now: he's gone, he can't win). Everyone dead on floor 3: the
  Veritys win (as now). Time running out: whoever's alive survived (as now).

## Across floors (decisions)

- Each floor has its own clock: floor 1 the room's minutes; floor 3 a share of it (tuned with the sims). Floor 3 has a
  short hide (15 s or the setting, whichever's less) before they hunt. Time up on any floor ends the run there.
- Veritys: all of them start floor 3 fresh, far from the car (full health, limbs, cooldowns as at a round start, held
  while they count). Health scaling is worked out again for floor 3 (hiders who rode up ÷ Veritys).
- Brains and revives don't cross floors: the brains he had belong to people who are Veritys now.
- What hiders carry (gun, ammo, blocks, water, TNT, cash) rides up with them; blocks put down, items left on the
  floor, broken walls, parcels, ghosts, decoys don't.
- Results: one result for the run. Hiders who rode up and lived (or were alive at the nuke) are safe; converted players
  win or lose with the Veritys, and are paid for what they did both ways. Money: +40 for riding the elevator.
- Late joiners and spectators: they watch (the current floor), and play from the next round.

## Server (index.js, bots.js)

- Constructor → round setup (who's who, settings, the event) + `enterFloor(k)`: the map (seed per floor), breakers or
  vault, items, the event's world, everyone's place, bots made fresh for the map.
- Lift: `this.lift = { open, closing: { at, until } | null, rideUntil }`; `liftCheck(now)` each tick; `depart(now)`;
  phase `ride` (nothing moves; the next floor is already built and sent, so browsers build it during the ride); then
  `arrive(now)` (doors open, the floor's hide).
- State: `floor` (n), `floors` (the plan), `lift`; the seed/mapOpts are the floor's. Events: `lift` (open, closing,
  cancel, ride, arrive), `floor` (who became Verity).
- Bots: hider bots go into the car once it's open and wait there (fighting from inside rather than running out), and
  on floor 3 go for the switches, open the door, press the button (on their own too) and keep away from him after.
  The bot Verity guards the car once it's open, and the vault on floor 3.

## Browser (client.js and mixins)

- Same role: the level is swapped in place during the ride (the old level's meshes go; the new map and level are built
  with the same lighting uniforms, so his body and everything else lit by the cells follows), the car is the same on
  both floors, and you're carried to the same spot in the new car (`M.liftCarry`). Events that arrive while it's
  swapping wait for it. New Veritys get their bodies built during the ride.
- Role changed (dead → Verity): the game remounts itself with the new state (a loading screen: "You're one of him
  now"), then his start screen.
- The car (world.js `makeLift`): steel walls, sliding doors, a floor indicator, a call panel; one light (the same one
  the exit had, so the light count doesn't change). Sounds: chime, doors, hum.
- HUD: the floor, the objective (breakers → the elevator → everyone in; floor 3: the vault), an arrow to the elevator,
  why the doors won't shut, the guide text and start screen per floor.

## Tests and balance

- Part U (in-process): the plan, floor 1's map (lift, no vault), breakers power it, it needs everyone alive in (and none
  of him), the closing can be stopped, the ride, dead → Verity (people and bots), floor 3 (vault for the riders, no
  breakers, nuke wins, all dead → Veritys win, time), results and pay, one-floor mode is the classic round, bots ride
  and nuke. Part V (sockets): a real three-floor round over the wire.
- Sims: 3 bot hiders vs a bot Verity, medium, per level, three floors; report noneSafe, verityWins, how often they
  reach floor 3 and nuke it, and how long floors take. Tune floor 3's share of time (and anything else needed) toward
  L0 ≈ 70% with the other levels within ~10 points.
