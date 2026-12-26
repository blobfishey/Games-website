# Prompt: secondaries, Accelerator battery, slot machines, the Snowball

Suggested effort (Opus 5.5): **xhigh**. Five parts; do them in this order and report after each one in the handoff.

---

Read `handoff/RFV-HANDOFF.md` first (the hard rules, the guns / tree / Gunsmith / wallet sections, "What changed: the Accelerator" and "Accelerator levels"), `handoff/HUB-SPEC.md` (3D lobby and the `hub:fx` sync layer) and `handoff/PRIVATE-NOTES.md` only if you touch staff/accounts (the slot machine's dev payout does; read "Developer"). Other sessions are editing the same files (a gift feature is mid-build in figures/wear/skins/Wallet, and the tree has uncommitted changes): small exact edits, re-read before rewriting, never revert changes you did not make, append your "what changed" note to the RFV handoff. Staff/account/security files carry no code comments. Tests: isolated server, throwaway port, temp data files, never the owner's keys or real wallets; only test what you changed.

## Part 1. Secondary weapons (pistols and the like)

Add a **secondary slot** next to the primary gun for hiders: a small sidearm you carry as well as your main gun, swapped with a key (add it to the keybinds; every key must be bindable) and on touch with a button.

- **Guns:** at least a pistol, a revolver-class sidearm, a machine pistol and a compact shotgun-class or taser-class one (generic names, no brands). Smaller damage than primaries, faster to draw. Reuse the existing gun system (`engine/guns.js`, firing/damage/limb/head rules, `gunWith()`, attachments where sensible; a secondary uses fewer slots) instead of a second system. Each one gets a 3D model (first person and third person, built in code like the others) and sounds.
- **Limited ammo:** a secondary starts the round with a **fixed number of rounds in total** (e.g. 2 spare magazines), no pickups unless the round already has ammo pickups, and no refills. The count shows on the HUD next to the primary.
- **Upgrade Development (the tree):** a new "Secondaries" branch in `engine/tree.js` / `upgrades.js`: unlock each secondary (prices consistent with the tree, from $250 up), and upgrade nodes: more starting ammo, bigger magazine, faster reload, quicker draw, less recoil. Prices and effects balanced against the primaries; the server enforces ownership and the stat changes (the usual `wallet.owns`, per-player effects in `index.js`), and the Dev mode / day-pass "unlock everything" path (`wallet.gearOn`) must cover them like every other node.
- **Loadout:** a Secondary chip in the lobby/start-screen loadout, picked in the tree like guns, saved in the wallet loadout, validated on the server. Falsity, Colossus, Lovity and the other Verity types must all treat secondary hits like gun hits (limbs, head, the `hurt()` rules).

## Part 2. Grenades as a secondary

Grenades are a secondary choice too (frag, smoke, flash-style is already an ability: do not duplicate the flashbang; check `engine/gear.js`). A small count per round (e.g. 2), thrown on a key with a visible arc preview, a fuse, a blast radius and falloff, wall/door blocking like the flamethrower's checks, and a Verity-side effect set consistent with the existing damage rules (body damage only as for a gun, never kills through the protections `hurt()` already enforces). Third-person throw animation, model, bounce physics on the server (authoritative) and a clear sound. Tree nodes for count and fuse/radius. Synced to spectators.

## Part 3. The Accelerator uses a battery

The Accelerator currently has no ammo (`accel.js`, `engine/guns.js`, `accelfx.js`). Give it a **battery** that drains while winding up and while the beam is on, **at a high rate** at Level 0 (a full round of normal play should usually leave you short; about two full bursts from a full charge at Level 0), and drains **less at every Energy core level** (Level 5 about a third of Level 0's rate). The battery does not refill during the round except through whatever recharge you already have for other gear; at 0 the beam cuts out with a "battery dead" cue and cannot wind up. Server-authoritative (the browser only shows it), a HUD battery bar next to the primary, saved per round (a new round starts full), shown in the Gunsmith's energy core descriptions and in the armory card stats. Update the stats text (`accelToDown`, descriptions), the handoff and README. Do not change the existing beam damage, wind-up or fairness rules.

## Part 4. Slot machines in the lobbies

Place **slot machines** in the 3D lobby (and in the Run from Verity hub wing/lobby room if it has space; check `public/hub/lobby/` and `public/hub/rfv/`) as proper 3D machines with a lever or button, reels, lights and sound. Players pull the lever with E and **bet in-game money** from their wallet (bets like $10 / $50 / $250, set in the machine UI). The server is authoritative: it rolls the result, takes the bet, pays the win, with a fixed, documented house edge (return to player about 90%), a per-player bet and spin rate limit, and no way for the client to choose a result. Use the shared sync layer so nearby players see the reels spin and the result.

- **The house:** money the machines take in (bets minus wins paid) accumulates in a **house balance** stored in server data. **Only a proven Developer** (`socket.data.developer === true`) can collect it: they walk to a machine, press E on the cash box (a separate prompt/point on the machine), and an animation plays (the coin tray opens, bills and coins pour out into a bag, a counter runs up) before the balance is added to the Developer's wallet. Never let the client name an amount; the server pays out exactly the stored balance once and zeroes it atomically. If the house is owed (wins exceed income) the balance can go negative to zero floor (the house never pays players from a Developer's wallet).
- Shown on the machine: the house balance is **not** shown to normal players; only a Developer sees "Collect $N".
- Guests and staff-without-account cannot bet (an account is needed; same as other money features). No farming: bets must go through the same wallet paths and rules as other spending (look at how Advent/Cuckillion/wallet pay).
- Persist and merge the house balance across linked servers (`CloudMerge`) the way other shared totals are, or document why it is per-server.

## Part 5. The Snowball (last advent day)

Today (Dec 25) is door 12, the **last day of the advent calendar** (`server/core/Advent.js`, `public/js/views/adventCalendar.js`). Make door 12's gift an **ability called the Snowball**, added to the hiders' abilities (`engine/gear.js`, same slot system as `flashbang`/`decoy`): **15 snowballs in total, kept across rounds until they are used up** (a per-account count saved in the wallet; the ability slot shows the number left). Throw with the ability key; a snowball flies in an arc (server-authoritative, hits Verity on the body or head), with a snowy splat sound.

- On a hit: a **massive white blob** covers the Verity's screen (a large soft white splat over most of the view) for **5 seconds**, and for those 5 seconds he **can barely see around him**: heavy white vignette, fog of white at the edges, reduced view distance, and no clear view of other players' names/outlines through it. It must still follow the damage rules: no damage, only the blind effect; Falsity in disguise, Colossus, Lovity, down/gone/held/nuked/rage/stone Veritys behave as the existing status effects do (see how the flashbang and the other debuffs are handled); one snowball per Verity per 5 s does not stack (a second hit refreshes to 5 s).
- Hiders see the splat on Verity in third person (a white blob on his face), with a small sound.
- Doors: day 12's present gives the Snowball ability (and its 15 snowballs) to everyone who opens it, once; it is **not** a purchasable tree node but is selectable in the loadout like the other earned abilities; check how the existing advent upgrades/wear gifts are recorded and keep the same pattern (including `shown()` text and the calendar's door art/description). Opening this door by staff in a test must not hand it out on the real data.
- Winter/season rules: usable while the advent door is theirs (year 2026), not after the season unless the rules for other advent gifts say otherwise; follow the existing pattern and say what you chose.

## Rules for every part

- The server decides everything (ammo, battery, results, damage, effects); the browser only shows it.
- Everything must work for the touch layout and with remapped keys (`keys.js`).
- No `git commit` or `git push`, no Push update or Lock. Stop only servers you started, by port/PID.
- Final report per part: what was built, files, what was tested (pass counts) and what was not (sound by ear, phones, two servers, a full real round).
