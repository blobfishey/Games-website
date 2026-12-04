# Run from Verity: the flamethrower (plan, 2026-12-04)

Written before the work. Where this and the handoff's "What changed" note differ, the note is what was built.

## The numbers (engine/guns.js `GUNS.flamer`, mode `'flame'`)

- **A stream, not shots.** Hold the trigger: the browser sends `flame {on:1}` (and `{on:0}` on letting go, blur, lock
  loss, death…). The server works out the hits every `flame.tickMs` 100 ms (by elapsed time, in `tick()`), along where
  the hider's looking (`h.r`, the 20 Hz move packet), the stream's axis following the aim at up to `flame.steer`
  9 rad/s (it lags a swing a little, the same in the browser).
- **Reach** 7.5 m (`reach`), stopping at the first wall, block, shut door (`solid()`), floor, ceiling or object on its
  axis. **Cone**: radius `cone[0] + cone[1] × t` = 0.12 m at the nozzle, 0.95 m at 7.5 m. Every bit of him inside the
  cone counts only if the line from the nozzle to it is clear too (walls, blocks, objects): it never goes round a
  corner or through anything.
- **Heat** along it: 1 within `flame.near` 2 m, falling straight to `flame.end` 0.35 at the far end. Ignition: the first
  `flame.ignite` 200 ms ramp 0.4 → 1. Letting go: `flame.tail` 300 ms of a fading tail (×0.6 → 0, no fuel).
- **Damage a tick** (`dmg` 28, full heat, on his head) × heat, **by where it matters most**: of the parts of him in it,
  the best one counts (head ×1, torso ×0.5, a limb ×0.15: `G.HIT`), not the sum. Every limb in it also takes
  `flame.limb` 0.6 × the tick on its own health (`LIMB.hp` 100: about 0.6 s up close to go limp).
  - Up close: head 280/s, torso 140/s. (Rifle held on him: head 252/s, torso 126/s. One shotgun blast, every pellet
    in: 192 head / 96 torso, in an instant: the flame never puts that much in at once.)
  - **Seconds of full-on fire to put him down (small team, 500 health)**: up close 1.8 s with his head in it, 3.6 s on
    his torso; at the far end 5.1 s / 10.2 s.
- **Burning after**: `flame.burn` 0.43 × dmg a second (12/s) for `flame.burnMs` 3 s after the last tick that touched
  him, every 0.5 s; no flinch; he can't heal while burning (and every tick resets his heal timer anyway).
- **Fuel**: a round of fuel = one tick (0.1 s). `perRound` 14 (what a tick takes off him on average as it lands),
  `ammo` 3 (the minigun 2.2), `mag` 130 (a 13 s tank), `fullStart` (you come in with the tank full: not the usual
  share), `reloadMs` 3400 (the tank swap). Medium: 129 ticks (12.9 s, a full tank, nothing spare); easy 21.4 s; hard
  8.6 s; scarce 6.4 s; plenty 34.3 s; an ammo box 6.4 s (plenty's 10.7 s).
- **Loud** 46 m (a roar: a gunshot alert every 1.5 s while it's going); the Silencer doesn't quiet it.
- **Light**: the server counts the cells round a burning stream as lit (≥ 0.75) for fear and for his eyes (bots see
  you better); the browsers have one real flickering light (made at load, kept at 0) on the nearest stream.
- **Moving**: ×0.92 carrying it; no running while it's going; no aiming (`ads: null`, `sight: 'none'`).

## Rules (each with a test)
- Falsity in disguise ×1.25, the disguise ends; the Lord half; Cruelty's no-one-shot (a tick is never one); too hurt
  under a third; hits count while he pins and eats; put down mid-meal and they're free; the Blood Moon; Gun Roulette
  and drops hand it out.
- **Lovity**: her hearts work on fire as on bullets: each tick that reaches her has her dodge chance (35%) of turning
  into hearts instead (about ×0.65 of the damage over a second), and a dodged tick doesn't set her burning.
- **Stats**: a spray (each press) is a shot; flame ticks on him count one hit a second at most per him; never
  headshots; damage and limbs as usual (pay); burn ticks add damage (pay) and nothing else.
- Objects in it take the tick's damage like a bullet (they break); parcels burst (his: he's out, hurt); his ghosts,
  the Lord's copies and his copy break. Blocks stop it and aren't hurt. Other hiders: nothing.

## Wire
- Action `flame {on}`; event `flame {id, on}`; hider snap `fl` (1 burning, 3 blue); hit events `gun: 'flamer'` (the
  browser throttles its marker and sound), `burn: 1` on burn ticks; `burning {vi, until, parts}`; `flameHearts`.

## Tree, Gunsmith
- Tree: item after the minigun ($3,200), a link to the Gunsmith, bigger tank (+25 fuel, $1,400), longer reach (+10%,
  $1,800), hotter flame (+10%, $2,500), quicker tank swap (−15%, $1,200), ★ blue flame (+12% damage and blue, $8,000,
  needs the hotter flame and the quick-release tank).
- Gunsmith: Nozzle (standard; jet tip: reach ×1.25, cone ×0.55, $900; fan tip: reach ×0.72, cone ×1.55, heat ×0.9,
  $700), Tank (standard; big +40 fuel, swap ×1.18, speed ×0.97, $1,100; light −35, swap ×0.8, speed ×1.02, $500),
  Grip (front handle; shoulder brace: swing ×0.75, cone ×0.9, shake ×0.6, speed ×0.98, $600; pistol grip: swing ×1.35,
  cone ×1.1, shake ×1.3, speed ×1.02, $450), Finish.
