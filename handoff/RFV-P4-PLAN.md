# Prompt 4 plan: several Veritys, and Verity types

(Written before the work started, 2026-10-17, so a session that gets cut off can pick it up. The "what changed" note
goes at the bottom of RFV-HANDOFF.md as usual.)

## How many, and who

- `K = max(1, floor((P + 1) / 3))`, P = everyone in the room playing the round (people and room bots), capped at 4
  (only reachable if staff raise the room size). 1–4 → 1, 5–7 → 2, 8–10 → 3.
- Slots are filled: staff picks first (`takePicks`, in order, people only); then the "Who plays Verity" setting:
  `auto`: random people, but at least one person always hides; `rotate`: people in turn (K a round); `host`: the host
  only; `bot`: nobody. Every slot still empty is a **bot Verity** (game-made, as today). Room bots always hide (so a solo
  player keeps their bot teammates, as now).
- Health: each Verity gets `HP + max(0, round(hiders / K) − 3) × WOUND` (the old "a wound more per hider past three",
  per Verity). With the rule above that's base HP in every normal room.

## Server model (index.js, forms.js, events.js, bots.js)

- `this.vs = [v0, v1, …]`; each `v` has `i` (its index, sent to browsers as `vi`), `type`, its own cooldowns, limbs,
  health, brains in him (`held`), victim, form, parcel, disguise. No `this.v` anywhere any more: every method that was
  about "him" takes `v`. `this.bots: Map(i → VerityBot)`; `VerityBot` gets its `v`.
- Team cooldowns (one Verity using it spends it for all): `sabotage` (once a minute between them), `blackout`,
  `boxes` (one shared set of parcels; one with a Verity in it is never replaced).
- `alert`/`reveal`/leads go to every Verity (they're a team). A hider can only be pinned by one at a time.
- Wire format: state `veritys: [snap]`, `myV` (your index, if you're one), plus `verity` (yours, or the first) and
  `verityId`/`verityBot` (the first) kept for old readers. Ticks: `vs: [snap]` (was `v`); `vt` carries `vs` for the
  Veritys while one is hidden (parcel or disguise). Every event about one Verity carries `vi`.
- Nuke: a warhead each. Everyone within `kill` of **any** Verity dies; walls fall within the blast of each (the level
  is mostly flat after). Browsers: the big blast at the first, smaller ones at the rest.
- Results: the Veritys win or lose together (kept brains > safe); each Verity's row has their own brains; pay is
  `20 + own brains × 50 + 40 if they won`; `brains` stat per Verity.

## Types (shared: engine/vtypes.js)

Order and prices: Verity (free) → Lovity $800 → Falsity $1,600 → Cruelty $3,000 (each needs the one before);
Lord Verity: staff only (like the orbital cannon: staff own it, and can hand it out).

- Wallet: shop items can have `slot` (equipped separately: `equip['runfromverity:verity']`) and `requires`.
- Verity players pick in the armory (lobby), or on their start screen while they count (`vtype` action; after that,
  it's for next round). Bot Veritys: new setting "Bot Veritys play as" (🎲 any of the four, default; or one of them).
  Staff action "Change a Verity's type…" (any type, Lord too; bots included).
- Verity: as now. Lovity: each bullet (pellet) that would hit her has a 35% chance to vanish into hearts (no damage,
  no pierce); blasts do 65%. Falsity: special (F): disguise as a living hider for 15 s (not one right by him): hiders'
  browsers get a pseudo-hider `~i` (the copied player's name, colour, gun) and nothing about him; any attack or loud
  ability drops it; a bullet in the disguise drops it (no damage). Cruelty: crawl/lunge ×1.15, pins and eating ×0.75
  time, more fear; the bot never backs off or stalks. Lord: no collision but the outside of the level; walls he walks
  into come down (not the kept ones: he passes through those), blocks and empty parcels too; 50% of every hit
  negated; special (F): 25 harmless decoys (look like him, wander, a bullet pops one); again to send them away.
- Looks: tint (skin, sheen, eyes) + a mark each (Lovity hearts, Falsity's white half-mask, Cruelty's spine spikes and
  red eyes, the Lord's crown and gold eyes); the ball tinted to match. HUD: type on the boss bar / his badge, type
  icons in the list; sounds: hearts popping, the disguise shimmer, Cruelty's snarl, the Lord's toll and walls
  crumbling.

## Browsers

- `this.vs` records `{ i, v, vr, m (rig), ball, … }`; one rig/ball/light per Verity (count known at the first state,
  so no light-count changes). Getters `v`/`vr`/`monster` = the one you play, else the focus (last hit, or nearest).
- Decoys: a pool of rigs (nearest ones get them), built only if there's a Lord (or the first time decoys appear).

## Tests and balance

- New in-process part S (several Veritys, the slot rules, picks, team cooldowns, nuke kill rule, results/pay, each
  type's rule, the bot using each type). Update helpers for `vs`. Run every part at the end on the 3100 server.
- Sims: per level (and per type on Level 0), 3 bot hiders vs 1 bot Verity; and a 2-Verity setup. Fix prompt 3's
  imbalance (86–91%) back toward 70% on L0.
