# Prompt: Accelerator upgrade levels (modelled on the Tower Defense Simulator tower)

Suggested effort (Opus 5.5): **xhigh**. It touches the Gunsmith, the wallet, the server beam and the effects.

---

Read `handoff/RFV-HANDOFF.md` first (especially "What changed: the Accelerator (winter exclusive gun, 2026-12-17)") and follow its hard rules. Other sessions may be editing the same files, so make small, exact edits, and add your "what changed" note to the bottom of the handoff. Read `handoff/PRIVATE-NOTES.md` only if you touch staff, accounts or the lock (you shouldn't need to). Never use the owner's staff key; tests use an isolated server on a throwaway port with temp data files.

## What to build

Today the Accelerator (`GUNS.accel`, $10,000 flat, winter only) has one upgrade: the **Supercharger** part ($4,000, Gunsmith, Energy core slot) that cuts the wind-up from 4 s to 2 s. In Tower Defense Simulator the real Accelerator tower has a **5-level upgrade path**, and the later levels are very expensive. Give our Accelerator the same shape: **a chain of upgrade levels you buy in order in the Gunsmith**, each with a price and an effect close to the real tower's, scaled to our numbers.

### 1. Research first (do not guess numbers)

Fetch the real tower's upgrade table and record what you find, with sources and which numbers you matched or approximated, in the handoff (like the Accelerator section already does):
- `https://tds.wiki/w/Accelerator` (official wiki, has Level 0-3 stats and the Level 4 Supercharger), `https://tds.wiki/w/Accelerator/History`, `https://tds.fandom.com/wiki/Accelerator` (may sit behind a bot check: do not bypass it; use the mirrors and the official wiki instead).
- Known so far, and the sources **disagree**, so verify: Level 1 about $1,000; Level 4 "Supercharger" about $24,500 (tds.wiki) to $27,500 (fandom), which also changes range, tick rate, damage and the Overcharge; later level 5 about $25,000+ in older guides; base stats about 12 damage, 0.25 s tick, 19 range, charge-up 5 s falling to 1.5 s, cooldown 2.5 s falling to 1 s. These are Oct-2026-era and change per version: pick one version, name it in the handoff, and stay with it.

### 2. Map the levels onto our gun

Our beam is a wind-up, a burst and a cooldown (`accel.windMs`, `burstMs`, `tickMs`, `coolMs`, aim assist `assist`/`hold`/`steer`/`reach`, total damage 110% of a Verity's health). Map each real level's effect onto the matching stat. Suggested shape (adjust to what the research shows; keep the ORDER and the stat each level touches):

| Level | Real tower effect | Our stat it changes |
|---|---|---|
| 1 | a cheap range/tick bump | `reach`, a slightly faster `tickMs` (more, smaller ticks; the same total damage) |
| 2 | faster charge-up | `windMs` 4.0 s toward 3.0 s |
| 3 | damage / Overcharge up | `accel.total` (110% of health) toward about 130%, or a longer `burstMs` |
| 4 | **Supercharger**: the big one | the existing Supercharger: wind-up to 2.0 s, plus the range/tick change |
| 5 | final level, the most expensive | wind-up toward 1.5 s, cooldown toward 4 s, `reach`, `assist`; the beam gets the "top level" look (purple trim, per the existing research notes) |

**Prices.** Use the real tower's prices as the basis (our $10,000 gun price already matches the tower's scale), keep each level clearly more expensive than the last, and make Level 4 and 5 the "very expensive" ones as in the real game. Sanity-check against our economy (tree prices start at $250; the handoff says what rounds pay) and tell the owner, in the handoff, what a full path costs in total and roughly how many rounds that is. Do not invent a discount: the handoff says no discount code exists.

**Fairness rules that must still hold** (all in the handoff section): body only (no head, no limbs), one kill per burst per Verity at most, no one-shot of Cruelty, nothing hurts a downed/gone/held/nuked/raging/stone Verity, Falsity in disguise is never locked on, winter only enforced on the server. A fully upgraded Accelerator must still be beatable by a Verity who moves and breaks line of sight; check the numbers against that (the wind-up is the Verity's warning time, so never go below about 1.5 s).

### 3. Where it lives

- **Gunsmith, Energy core slot** (`engine/attachments.js`, `ACCEL_ROWS`; `gunsmith.js`; `engine/attachmodels.js`): replace the single Supercharger with the chain "Standard core > Core Lv 1 > Lv 2 > Lv 3 > Supercharger (Lv 4) > Lv 5". Each level shows its price and what it does, shows "needs Lv N-1 first" until you own the one below, and equips the highest you own. **Whoever already bought the Supercharger keeps it as Level 4, with no refund and no double charge, and owning it counts as owning Levels 1-3 too** (so nothing they paid for is lost and nothing is charged twice). Write that decision in the handoff.
- Buying goes through the **server** like every other part (price, money, "needs first", winter only, part fits that gun). Equipped levels are saved per gun in `attachments` and the server applies the stats, so the browser can't cheat them.
- Server (`server/games/runfromverity/accel.js`): read the level's numbers wherever it uses `accel.windMs`, `tickMs`, `reach` and so on today (probably through `gunWith()`); the per-tick damage must stay `total x health / ticks` so the burst total is exactly what the table says whatever the tick rate. Keep the 6-ticks-of-catch-up rule.
- Browser: `accelfx.js` (beam look per level: thicker/brighter as it climbs, the purple trim at Level 5), the figure model's canisters (`figures.js`/`attachmodels.js`: one more canister or glow per couple of levels, looked at from first and third person), the HUD wind-up bar if it assumes 4 s, the hub range (`public/hub/rfv/wing/range.js`), the armory card and the Help text.
- Update `README.md` and the room's How to play where they list the Supercharger.

### 4. Tests (isolated server, throwaway port, temp wallet files, minimal)

Only test what you changed: exact prices refuse at price-1 and buy at price; Level N refused before Level N-1; out of season refused; an old Supercharger owner has Level 4 equipped and nothing else charged; a round with Level 1, 3 and 5: wind-up/cooldown/tick/total match the table (burst total identical in kind: 110% to your new total of the health, never more than the cap you chose); body-only hits; a Falsity disguise and a downed Verity take nothing. Look at the beam and the gun at Level 0, 4 and 5 in the browser (first person and a second player's view).

### 5. Hand off

Add a section "What changed: Accelerator levels" to the bottom of `handoff/RFV-HANDOFF.md`: the research (sources, version, what was matched or approximated), the full price/effect table, the Supercharger-owner decision, files touched, and what was NOT tested.
