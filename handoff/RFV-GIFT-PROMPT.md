# Prompt: the Developer gift (day pass + shirt + hat)

Suggested effort (Opus 5.5): **xhigh**.

---

Read `handoff/RFV-HANDOFF.md`, `handoff/HUB-SPEC.md` (the 3D world and the `stage.sync` relay) and the hard rules in them first. Other sessions may be editing the same files: small exact edits, re-read before rewriting, append a "what changed" note to the RFV handoff. Staff/account/security files carry no code comments.

## What the owner asked for (answers already given, do not re-ask)

A Developer can give a **wrapped gift** to another player **in the 3D lobby**. Opening it gives:
1. **Full access to any upgrade, until midnight by the server's clock**: every Run from Verity gun, Gunsmith part, upgrade-tree node, Verity type and ability, chosen and used freely, like the Dev mode switch. Nothing is bought and nothing is kept: after midnight it all goes back to what they really own.
2. A **shirt with the flag of Israel in the middle of the front** (kept forever, wearable and removable in the wardrobe).
3. A **red cap with the words MAKE AMERICA GREAT AGAIN** on it (kept forever, wearable and removable).

Order of work: **the physical items first** (models), then **the animations** to get them.

## 1. Physical items (first)

- **Gift box**: a 3D wrapped present with paper, ribbon and bow, a lid that is a separate part (it has to fly off), and a small tag.
- **Shirt**: a garment on the player figures. White with two horizontal blue stripes and a blue Star of David centred on the chest (correct proportions and colour; draw it on a canvas texture, no image files).
- **Cap**: a red cap with a brim, white lettering MAKE AMERICA GREAT AGAIN on the front panel, readable from a few metres (canvas texture, split over lines).
- Show both on every place a player figure is drawn: the 3D lobby (`public/hub/people.js`), the Run from Verity hider figure (`engine/figures.js` / the wear system used by the Cuck Crown, `engine/skins.js`, `engine/wear.js`), first person where the body is visible, and the wardrobe (`public/hub/lobby/stations.js`, `adventCalendar.js` WEAR_NAMES). Check the hat does not clip with other hats (one hat at a time, like the crown).

## 2. Giving and opening

- **Who can give:** only a proven Developer (`socket.data.developer === true`), checked on the server. Never trust the client.
- **Who can get:** a signed-in account in the lobby (not guests, not bots, not the giver). One active gift per player; giving again the same day does nothing harmful. The outfit is granted once.
- **How:** in the lobby the Developer walks up to a player and presses E ("Give a gift"), or picks them from a small list if that is cleaner. A box appears in front of the receiver with "Press E to open" (only they can open it). If they leave or never open it, the gift stays waiting (saved in their wallet) until opened, and the day pass starts when **opened** and ends at that day's midnight.
- **The day pass:** store it on the wallet entry (e.g. `e.daypass = { day: 'YYYY-MM-DD' }`), checked by the server against today's local date. Hook it into `Wallet.gearOn` (today it is `staff && devMode`; the day pass must work for non-staff). Do **not** hand out staff powers, staff-only weapons that are not part of "upgrades" (check what `staffOnly` items are and keep them locked, say so in the handoff), money, or anything that is recorded as owned. Winter-only rules still apply. Missions, payouts and the no-farming rules must not be farmable with it (check how Dev mode affects them and keep the gift from earning extra). When it expires, equipped loadouts that are no longer owned fall back to defaults, on the server.
- Make sure the day pass and the outfit survive a server restart and merge across linked servers (`server/core/CloudMerge.js`).

## 3. Animations (after the items)

Big gift box reveal: the box drops and bounces, the ribbon unties, the lid bursts off with confetti and a sound, a glow comes out, the cap flies up and drops onto their head, the shirt appears with a quick spin of the figure, and a banner says they have everything until midnight. **Everyone nearby in the lobby sees it** (use the shared sync layer in `public/hub/sync.js` / `hub:fx`, documented in HUB-SPEC). Respect the reduced-motion preference with a shorter version. No new libraries, no image or audio files (generate in code as the game already does).

## 4. Tests (isolated server, throwaway port, temp data, never the owner's keys or real wallets)

Only test what you changed: non-Developer and guest cannot give; receiver cannot open someone else's gift; day pass unlocks a sample gun, part, node and Verity type over the wire and is gone after the date changes; nothing is added to `owned`; staff-only items stay locked; outfit persists and can be taken off; the animation plays for the receiver and for a second viewer with no console errors; screenshots of the shirt and cap on the figure from front and side. Report what was not tested (phones, sound by ear, two servers).

## 5. Rules

No `git commit` or `git push`, no Push update or Lock. Stop only servers you started, by port/PID. The working tree already holds uncommitted changes (the Cuck Crown rename): do not revert them.
