# Prompts for the next Run from Verity changes

Run these as **separate sessions, in this order**. Each one starts the same way: read `handoff/RFV-HANDOFF.md`. Each session leaves a short "what changed" note at the bottom of the handoff file, so the next session knows.

Suggested effort (Opus 5.5):
- Prompt 1: **medium**. Small, contained fixes.
- Prompt 2: **high**. The nuke rework touches the server, client, audio and visuals.
- Prompt 3: **high**. Shots, wires, breaker sabotage, keybinds and staff picking Verity.
- Prompt 4: **xhigh**. Multiple Veritys plus five Verity types is the biggest, riskiest change to the core game.
- Prompt 5: **medium**.

---

## Prompt 1: quick fixes

Read `handoff/RFV-HANDOFF.md` first and follow its hard rules.

In Run from Verity, make these changes:
1. When the laser is on, hide the crosshair (`.rv-cross`). It comes back when the laser is off.
2. Fix the major lag when a nuke vault switch is flipped. **Measure** it first (see "Known issue" in the handoff), find the actual cause, fix it, and confirm the hitch is gone.
3. Remove the nuke counter from the top of the screen (the "☢️ k/n" part of the objective line). The lamps over the vault door stay.

Keep checks light: one targeted test run, plus one browser check of the crosshair and of the switch flip.

---

## Prompt 2: the nuke rework

Read `handoff/RFV-HANDOFF.md` first and follow its hard rules.

Rework the nuke vault in Run from Verity:
1. **The vault no longer opens by itself** when every switch is on. Once all switches are on, someone has to **hold E on the vault door for 10 seconds**. That plays an opening animation: the wheel on the door spins, then the door swings open. Walking off or being grabbed cancels it. With fewer switches on, E on the door says how many are still needed.
2. **The button takes 5 seconds**, and it needs **half the players (rounded up) pressing it at once**. "Players" means everyone in the round, Veritys excluded, **bots included** (the owner confirmed). Bot hiders must be able to help press it, so add that to `HiderBot`: once a human is holding the button and more pressers are needed, nearby bots come and hold it too. Example: with 4 players, one starts holding E and is told they need one more person. When the second one starts holding, the 5-second press animation begins. If anyone lets go so there are too few, it stops. Show progress to everyone pressing it.
3. **A much bigger explosion.** The blast wipes out 60–75% of the map (walls come down across that area, except the ones `keepWalls` protects, and the outside wall). **Only people within 20% of that range are killed.** This replaces the current "half nearest him" rule (the owner confirmed: use the new rule); he still dies, and with several Veritys (prompt 4) all of them die. Work out "range" as a radius from him that covers about 60–75% of the level's area, and kill hiders within 20% of that radius. Update the README, `howToPlay`, the HUD guide and the countdown text to match.
4. **A full explosion animation**: a white flash that fades, a fireball and fire (flames and embers where the walls were, smoke), a shockwave, heavy camera shake, a longer and bigger sound. Everyone sees it, wherever they are. Keep it school-safe and performant: no light-count changes at runtime that force shader recompiles.

Update `scripts/runfromverity-test.js` with a new part covering the 10 s door hold, the button needing half the players, and the new kill radius. Then run that part plus parts O and H.

---

## Prompt 3: guns, wires, breakers, keys, staff

Read `handoff/RFV-HANDOFF.md` first and follow its hard rules.

Make these changes in Run from Verity:
1. **Piercing shots**: a bullet keeps going through a limb (or the body) and can hit another part behind it on the same line, e.g. a leg and then the head. Decide sensible rules: either the damage carries on at full or reduced strength, or it stops at the head. Shotgun pellets each pierce too. Keep `M.clearLine` consistency (parts poking through walls still can't be hit). Update the hit markers and the test for headshots.
2. **Guide wires**: the cables to the breakers should mainly follow the corridors, but go **through walls about 2–3 times per wire** (shortcuts). Keep them reading clearly, e.g. show where they enter and leave a wall.
3. **Verity can break a breaker** that's on (he walks up to it and uses an ability), **once a minute**. A broken breaker is off again (lights and exit progress go back), shows sparks or damage, and a hider has to **hold E to fix it** (a fixed breaker is on again).
   - **Remove three of his abilities completely**: the ones on **Q** (jump scare), **F** (mimic a voice) and **1** (watcher eye). The owner confirmed this. Remove them everywhere: server `ABILITY`, `ability()`, the bot's use of them, keys in seeker.js, HUD slots (`ABILITIES` in hud.js), `howToPlay`, the guide text, the README, events that reference them (e.g. the haunting/eyes code paths, `MIMIC`), and any tests that use them.
   - The new **Break a breaker** ability goes on **Q**. The bot Verity uses it too, sensibly (on breakers that are on, especially when the exit is close to opening).
   - Check the bot balance sims afterwards. Losing three abilities and gaining this one changes his strength.
4. **Rebindable keys**: a key-binding screen (in the start screen prefs) for hiders and for Verity. Saved in localStorage. All key handlers, on-screen key hints and the guide text use the bindings. Include a reset button.
5. **Staff can choose who is Verity** for the next round, from the staff panel or the room. This needs to work with prompt 4's multiple Veritys later, so allow picking several. (Prompt 4's rule: 1–4 players in the round, 1 Verity; 5–7, 2; 8–10, 3.)

Add test coverage where it's server logic (piercing, breaking and fixing breakers). Run the affected parts.

---

## Prompt 4: more Veritys, and Verity types

Read `handoff/RFV-HANDOFF.md` first and follow its hard rules. This is the biggest change: plan it first, and keep everything that works now working.

1. **Multiple Veritys.** The owner's rule: **1 Verity per 3 players, rounded down, but with 5 players there are already 2**. So: 1–4 players in the round (Veritys and hiders, bots included), 1 Verity; 5–7, 2; 8–10, 3. That's `max(1, floor((players + 1) / 3))`; the owner's example (5 → 2) is what counts. If staff picked the Veritys (prompt 3), use their picks. Bot Veritys fill in when there aren't enough humans for the role. Today everything assumes one Verity (`this.v`, `verSnap`, `VerityBot`, the client's `this.v`/`this.vr`/`this.monster`, revives and brains, the swat, the nuke, results and money, the staff tools). Refactor to a list of Veritys carefully. Health scaling, the nuke and the results all have to make sense with several. Re-run the bot sims for balance.
2. **Verity types**, chosen by the player who is Verity, and unlocked with money in this order and at ascending prices: **Verity** (default, free, as now), **Lovity**, **Falsity**, **Cruelty**. Plus **Lord Verity**, staff only. Use the existing wallet and armory system for unlocking (see core/Wallet.js and the gun shop).
   - **Falsity**: can disguise as a hider for 15 s. They look like a player and show that player's current name.
   - **Cruelty**: extra fast and hostile; kills take 0.75× the time (grab and eat).
   - **Lovity**: 35% of damage just doesn't happen. Those bullets vanish into little hearts in the air.
   - **Lord Verity** (staff only): walks through walls, destroying everything in its path. 50% of damage is negated. A button summons **25 other Veritys** all over the level that wander at random (no AI, harmless decoys) to confuse everyone. Pressing it again removes them.
   - Give each type a distinct look (tint, markings), a HUD indicator, sounds where it fits, armory cards, and guide text.
3. Bots: the bot Verity can play any type; give it sensible use of each type's ability.

Write tests for the server logic (several Veritys, each type's rule) and run the whole test suite at the end. Re-run the balance sims.

---

## Prompt 5: the "Absolute" staff feature

Read `handoff/RFV-HANDOFF.md` first and follow its hard rules.

Build an **"Absolute" staff feature** for the whole site (not just Run from Verity). The owner's answers:
- It's a **toggle** in the staff tools, turned on from inside a room (lobby or game).
- While it's on, **everyone already on the site, and anyone who opens it later**, is pulled into that staff member's room. If they haven't got a name yet, they're asked for a username first. If the room is mid-game, they join as soon as they can (spectate or wait in the lobby, whatever the room supports).
- While it's on, they can't leave that room (leaving, other rooms and the landing page all bring them back).
- **Toggling it off** frees everyone: they can leave again. There's **no time limit**.
- Staff themselves are not locked in.
- If that room closes, or the staff member who turned it on leaves the site, decide something safe (e.g. turn it off), and say what you chose.

Look at the room manager and socket handlers (`server/core/`) and the site client in `public/`. Log turning it on and off in the staff log. Make sure nobody can get stuck: room full (raise or ignore the cap for this room), reconnects, a room that ends. Test it with the isolated server and two or three socket clients.

---

## Prompt 6: lag and polish

Read `handoff/RFV-HANDOFF.md` first, including any "what changed" notes the earlier sessions added at the bottom, and follow its hard rules. Prompts 1–5 are done; the code has changed a lot since the handoff was first written, so check the current code rather than trusting the file map blindly.

Fix these in Run from Verity (and the site, for 4 and 5):
1. **Significant lag, worse with more players.** Measure before changing anything. Profile the client (frame time, draw calls, shader compiles, GC: `performance` marks around the main loop's update calls, `renderer.info`) and the server (time per `tick()`, the size and rate of `tick`/state messages per player). Test with several clients: bots, or socket clients joined to one room. Likely suspects now that there can be several Veritys and many players: per-frame allocations (new `Vector3`s/arrays in `updateMonster`, `swats`, `updateRemotes`), one monster rig per Verity updating every frame even when far away, full `sync()`/`getState` sent to everyone too often, `hiderSnap`/`verSnap` sent every tick while nothing changes, O(players²) loops in the server tick, lights and shadows per figure, and anything that recompiles shaders at runtime. Fix the real causes. Report before and after numbers (frame ms and server tick ms at e.g. 2, 6 and 10 players).
2. **The vault in the wall has a glitched texture.** Look at it in the browser (shut and open, on a few levels), find the cause (likely z-fighting where the vault's bulkhead/ring/sign meets the level's wall faces, or the wall still drawn over the doorway), and fix it.
3. **Shorten the message at the top after the nuke is launched** to something like "☢️ NUKE INCOMING!!! Stay away from Verity!", with no extra information. Do the same for the countdown overlay's sub-line if it repeats the long text. Keep a fitting short version for whoever is playing Verity.
4. **Confetti sometimes stays on the screen forever** (site UI, probably the end-of-round/results celebration in `public/`). Find where it's started and make sure it always cleans up: timers, animation frames and the DOM/canvas, including when the results are skipped, a new round starts, or the page/room changes.
5. **Staff renaming isn't permanent.** When staff rename a player, the new name is lost later (reconnect, refresh, new round or server restart; find out which). Make it stick wherever names are stored (profiles, wallets/accounts, stats), and make sure the player's own client doesn't overwrite it with its saved name. Decide whether the player can change it back themselves, and say what you chose.

Run the affected test parts, and check items 2–4 in the browser. Add a short "what changed" note at the bottom of the handoff file.

---

# Second batch (prompts 7–11)

Order: **7 → 8 → 9 → 10 → 11**. Prompt 8 (the launcher) doesn't touch the game, so it can run any time, even alongside the others. Run 10 and 11 last, in that order: they're the big ones, and they need 7's breaker fix in place.

Suggested effort (Opus 5.5):
- Prompt 7: **medium**. Three bug fixes.
- Prompt 8: **low**. A small Mac launcher.
- Prompt 9: **high**. Accounts and passwords touch security and real players' money.
- Prompt 10: **xhigh**. The elevator and floors framework, plus floors 1 and 3.
- Prompt 11: **xhigh**. Floor 2: the warehouse and the elevator parts.

---

## Prompt 7: names, wall clipping, sliding breakers

Read `handoff/RFV-HANDOFF.md` first, including the "what changed" notes at the bottom, and follow its hard rules. The code has changed a lot, so check the current code rather than trusting the file map.

1. **Name changes in Absolute mode.** While the staff "Absolute" toggle is on (prompt 5), players can't change their names. They should be able to, everywhere they normally can, while staying locked in the room. A staff-set name (prompt 6's "renames stick" rule) still wins if that's how it works now; say what you chose.
2. **Clipping into walls when going from the ball to Verity.** When Verity turns from the ball back into his full form, he sometimes ends up stuck in a wall (his body is bigger than the ball). Find where the change happens (server and client, and the bot). Make sure he's always placed in open space: push him out to the nearest clear spot, using the same collision as normal movement and his type's `bulk`. Write a test that turns him back next to walls and corners many times and checks he can always move.
3. **Breakers with a sliding mechanism often crash people's games.** Reproduce it first in the browser (check the console for the error) and find the cause. Fix it, then check that every breaker type works on a few levels, with several players and while Verity breaks/fixes them (prompt 3).

Keep checks targeted: the affected test parts plus one browser check of the sliding breaker.

---

## Prompt 8: a launcher app in the Dock

Read `handoff/RFV-HANDOFF.md` first and follow its hard rules. This is for the site as a whole, not the game.

Make a small macOS app the owner can keep in their Dock. Clicking it:
- starts the site the same way `npm run share` does (the normal site plus the internet link through the tunnel in `server/core/Tunnel.js`), in a Terminal window so they can see the banner and stop it with Ctrl+C;
- once it's up, opens both the local site and the public tunnel link in the browser (read the tunnel URL from the server's output or wherever the server reports it, rather than guessing);
- if the site is already running, doesn't start a second copy; it just opens the two links.

Build it with tools that ship with macOS (e.g. an AppleScript or Automator `.app`, or a shell script wrapped in an `.app` bundle) and give it an icon. Put it in the project (e.g. `launcher/`) with a short README on dragging it into the Dock.

**Don't run it yourself.** It starts a real public tunnel, and the hard rules say not to. Test the parts you can without starting the tunnel or touching the owner's server on port 3000: e.g. with a test port and a fake tunnel command. Then tell the owner how to try it.

---

## Prompt 9: accounts with a username and password

Read `handoff/RFV-HANDOFF.md` first and follow its hard rules. Look at `server/core/Auth.js` (sessions, Google sign-in, staff), `Wallet.js` (money, armory, `forced` types), `Stats.js`, and how the site client stores the player's name and id today.

Add an account system to the whole site:
- **Create an account** with a **username** (this is their name) and a **password**. **Sign in** and **sign out**. Signing in keeps you signed in on that browser (reuse the existing session cookie/token system).
- **Creating an account keeps what the person has right now.** The money, unlocks and stats of whoever is playing in that browser carry over into the new account. Signing in on another device brings them there.
- Usernames are unique (case-insensitive) and pass the same name filter as now. Passwords are stored only as a salted slow hash (Node's `crypto.scrypt`), never in plain text or logs. Rate-limit failed sign-ins. No email, no password reset by email: staff can reset a player's password from the staff tools (logged in the staff log).
- Playing without an account still works as it does now.
- Make it fit with what's there: Google sign-in, staff renames (a rename changes the account's username), the Absolute mode, bans (a ban follows the account).
- Store accounts in `data/`. Tests must use a temp file (like `BULLIS_WALLET_FILE`), never the real `data/wallets.json` or real accounts.

Write a test (isolated server, socket/HTTP clients): create, sign in, wrong password, rate limit, money and stats carried over, sign in elsewhere, duplicate names, staff reset. Check the sign-up and sign-in screens in the browser.

---

## Prompt 10: three floors and the elevator (part 1: the framework, floors 1 and 3)

Read `handoff/RFV-HANDOFF.md` first, including all the "what changed" notes, and follow its hard rules. This is the biggest change so far. **Plan first** and keep everything that works now working. Prompt 11 adds floor 2, so build the framework so that a floor can be dropped in.

A round of Run from Verity now has **three floors**:
- **Floor 1** plays like a normal round, but the **exit is an elevator**. The breakers power it, as they open the exit now. Being in the elevator isn't safe: Verity can still get people in it. Once **every alive hider** is inside, the doors close and everyone rides to the next floor (a short ride: doors shut, a hum and shake, doors open).
- **Anyone dead when the elevator leaves becomes a Verity** on the next floors. They play Verity (bots as bot Veritys), using the existing several-Veritys system from prompt 4.
- **Floor 2** is prompt 11. Until then, the elevator goes straight from floor 1 to floor 3, behind a clear hook for prompt 11.
- **Floor 3** is where the **nuke vault** is. It's the **only** place the vault and nuke can appear, so remove them from floors 1 and 2. The vault switches ("levers": one per hider, as now) open it, the button is pressed as now (prompt 2's rules), and **setting off the nuke wins the game** for the hiders. Decide what happens if the hiders all die on floor 3 (Verity wins, as now).

Decisions to make and write down (pick the sensible option, and list your choices for the owner):
- How the five existing levels fit. A suggestion: the chosen level sets the look and rules of floors 1 and 3.
- What happens to Veritys, health scaling, revives and brains, results and money across floors.
- What late joiners and spectators see.
- How long a full run takes, and whether that's OK. Tune the time limits per floor.

Every client must load each floor's map (shared seeded generation in `maze.js`), with the server authoritative. Bots need to use the elevator (wait inside, follow others in) and the nuke on floor 3. Update howToPlay, the HUD guide, the README and the start-screen text.

Write tests for the server logic (elevator needs everyone alive, dead become Veritys, nuke only on floor 3 and winning there) and run the whole test suite. Re-run the balance sims and report win rates. Add a "what changed" note to the handoff, including the floor-2 hook for prompt 11.

---

## Prompt 11: floor 2, the warehouse and the elevator parts

Read `handoff/RFV-HANDOFF.md` first, especially prompt 10's "what changed" note and its floor-2 hook, and follow its hard rules.

Add **floor 2** between floors 1 and 3:
- **Arriving:** the elevator plays a **"breaking" animation** on the way down: a jolt, sparks, flickering lights, it gets stuck. Its doors are jammed: the hiders have to **pry them open** (hold E, faster with more people helping) to get out.
- **The map is a dark warehouse**: still walls, but more open, with higher ceilings, shelving and crates. It should look and feel different from the other levels while staying school-safe. Watch performance (prompt 6 made the game fast; keep it that way), e.g. no extra real-time lights per crate.
- **The objective: elevator parts.** Make **at least 10 kinds of part** (e.g. a fuse, a gear, a cable spool, a pulley, a motor, a control board, a brake pad, a battery, a lever, a counterweight), each with its own look. Each round uses only some of them, **as many as the level's breaker count**. They're hidden around the warehouse. A hider picks one up and carries it (carrying shows on them, maybe slower, and they drop it when they die), brings it back to the elevator and **fits it** (hold E). Show the parts still needed at the elevator and on the HUD.
- **Once all parts are fitted**, someone presses the **elevator button**, the doors close and everyone alive rides to floor 3. The "anyone dead becomes a Verity" rule applies here too.
- Verity (and the bot Verity) should make sense here: e.g. guard the elevator, chase carriers. Hider bots fetch and fit parts and pry the doors.

Tests: pry-open, the parts chosen to match the breaker count, pick-up/carry/drop/fit, the button, dead to Verity. Run the whole suite, re-run the balance sims, check floor 2 in the browser (darkness, the breaking animation, part looks), and add a "what changed" note to the handoff.

---

## Prompt 12: Fun mode (nothing scary)

Suggested effort (Opus 5.5): **high**. One session; it's wide (looks, sounds, text) but doesn't change the game's rules.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, and follow its hard rules. The code has changed a lot since the file map was written, so check the current code.

One of the owner's coworkers is scared of Run from Verity. Add a **Fun mode** where nothing is scary: everything is bright and cheerful, Verity looks like a friendly being, and there are no scary sounds, jump scares or anything else frightening. **The game plays exactly the same** (the same rules, speeds, timings, abilities, bots and money). Only how it looks, sounds and reads changes.

**How it's turned on:**
- A **personal toggle** anyone can switch on for themselves (the start screen's prefs and the pause/settings menu, saved in localStorage). It only changes what *they* see and hear, so the coworker can play in a normal room with everyone else.
- A **room setting** ("Mode: Normal / Fun") that turns it on for everyone in the room.
- If either is on, that player gets Fun mode. Show a small 🌈 badge so they know it's on.

**What Fun mode changes** (go through the whole game: client.js, hud.js, hider.js, seeker.js, typefx.js, `public/games/verity/engine/monster.js`, engine/world.js, themes.js, textures.js, audio.js, and every *fx.js file. Anything not on this list that's scary counts too):
1. **Bright everywhere.** Every level and floor (including the dark warehouse on floor 2, the deeper levels and Terror Hotel) is fully lit, with warm, cheerful colours: pastel walls, no grime, stains or blood-red tints, no fog or darkness, no flicker. Blackouts, Lights Out, The Mist and Blood Moon still happen as game events, but show as something harmless (e.g. lights dim a little, a soft rainbow tint, sparkles) and never go dark. Watch performance: use material/colour and fog/exposure changes, not extra lights at runtime that force shader recompiles.
2. **Verity is friendly**, in every type (Verity, Lovity, Falsity, Cruelty, Obesity, Lord Verity) and as his ball:
   - a soft, rounded, pastel look (bright yellow for Verity, keeping each type's own colour);
   - big round eyes and a smile instead of the open jaw;
   - no ribs, teeth or gaunt limbs (rounder, shorter-looking limbs);
   - a gentle bob or wave instead of the creepy crawl poses.
   The same body sizes and hit areas, so shooting him works the same. The decoys and Falsity's disguise follow the same rule.
3. **No jump scares.** The pin close-up (his face in yours), the staff "Jump scare…" action, haunting, ghost shrieks, the jack-in-the-box, rage flashes, screen shake, red vignettes, the fear/terror effects, and the death cards' scary art all become harmless:
   - a pin is a friendly "Caught you!" with a hug or high-five animation;
   - the staff scare does nothing on a Fun-mode screen (or shows confetti);
   - the "Jump scares" room setting is ignored there.
4. **No scary sounds** (engine/audio.js): replace the hum, groans, whispers, creaks, howls, screams/yells, crunches, the heartbeat/breathing, the siren wail and stings with cheerful sounds: a bright music bed, boings, pops, chimes, giggles, a happy jingle when he's near instead of a threat cue. Keep gunshots soft (e.g. pew/foam darts) and explosions as fireworks/poppers.
5. **Friendly words.** All the text on Fun-mode screens: the HUD, announcements, the feed, death cards, results, the guide, howToPlay, event and floor text. For example:
   - "eat your brains" → "tag you";
   - "brains" → "stars" (shown as glowing stars instead of brains);
   - "he's coming" → "he wants to play";
   - "put him down" → "tired him out";
   - "NUKE INCOMING" → "Party popper incoming!".
   Do this on the client from the server's event data (or with a flag the server sends), not by changing what non-Fun players see.
6. **Effects** (blood/gore never existed, but check): no dark smoke, embers or charring. The nuke blast is a giant firework/confetti burst. TNT and the orbital strike are bright and puffy. Sparks are glittery.
7. **Verity's own screen:** if a Fun-mode player plays Verity, his view is friendly too.

Keep it school-safe, and keep normal mode exactly as it is now. Check every level, floor and Verity type in the browser with Fun mode on (screenshots: see the handoff's hidden-pane workflow), and check a normal-mode player in the same room still sees and hears the normal game. Run the test parts that cover anything you touched on the server. Update the README (a short "Fun mode" section) and add a "What changed" note to the handoff.

---

# Abilities for the hiders (prompts 13 and 14)

Run them **in order, as two sessions**. 13 builds the system and the owner's nine abilities, and 14 adds five or six more and does the balance pass.

Suggested effort (Opus 5.5):
- Prompt 13: **xhigh**. A new system across the server, the client, the shop, bots and staff tools, plus nine abilities that each touch something different.
- Prompt 14: **high**. More abilities on top of a system that already exists, plus bots and the balance sims.

---

## Prompt 13: the ability system, and the first nine

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, and follow its hard rules. The code has changed a lot, so check the current code rather than trusting the file map.

Add **abilities for the hiders** in Run from Verity:
- Each player has **one equipped at a time**, and unlocks them **with money** in the armory. Use the existing wallet and armory system (core/Wallet.js, armory.js: the guns, and the Verity types in their own `verity` slot). Give abilities their own slot (e.g. `ability`), so they're equipped alongside your gun.
- **A price ladder:** weaker ones are cheap, the strongest are expensive. Look at the gun and Verity-type prices so the ladder fits with them. Staff own every ability, as they do every gun and type.
- **The design goal (from the owner):** don't make the game strictly easier or harder. The aim is just **"more"**: a bigger game with more ways to play. Give strong abilities a cost: a cooldown, charges, once per floor, a downside (noise, speed, light), or a counter Verity can use. Then the bot balance ("nobody safe" win rates in the handoff) should stay about where it is.
- **Naming:** in the UI they're "abilities". In the code use a different name (e.g. `GEAR` / `gear.js`), because `ABILITY` is already Verity's abilities on the server. Put the data in one shared file (e.g. `public/games/runfromverity/engine/gear.js`, like guns.js and vtypes.js) with each one's numbers and comments, read by the server and the browsers.
- **Keys:** abilities use keys from the keys.js system, so they're rebindable and shown on the ⌨️ Keys screen. Add one "Use your ability" key (pick a free one, e.g. `KeyH`), plus the specific keys the owner named (N for night vision). Touch: one ability button.
- **Server-authoritative**, like everything else: cooldowns, charges and effects are decided on the server. The browser only shows them.

**The first nine (the owner's).** Build each one fully. Where the owner didn't say, pick something sensible and list your choices.
1. **Night vision goggles.** N toggles them. You see in the dark (a green, grainy, bright view; lights and his glow bloom). They use the flashlight's batteries **twice as fast** as the flashlight (the battery lives in the browser: hider.js; check how it drains and what refills it). Off when the batteries run out.
2. **Riot shield.** Raise and lower it with the ability key. While it's up, **Verity has to get you twice to kill you**: the first time he tries (a grab), the **shield breaks**, he's **pushed backwards and stunned for 1.5 s**, and you get away. Decide what it costs while it's up (e.g. slower, or no shooting), how it works with his swat, Obesity's jump and the TNT/nuke kills, and when it comes back (e.g. on the next floor, or never that round). Show it on you (a rig/figure prop), and its break.
3. **Quick reload.** A special key **reloads you instantly** (from your reserve, as a reload does), with a cooldown. Show the cooldown on the HUD.
4. **Flashbang.** Thrown (like TNT; a few per round). When it goes off, an **extremely bright flash**: anyone with it **in view** (line of sight, and roughly facing it) has their screen go **fully white**. Players' vision is gone for **5 seconds**; Verity's for **8.5 seconds**; then it fades back. The bot Verity is blinded too (it loses its targets and stumbles about for 8.5 s), and hider bots for 5 s. Make it **one white fade, not flickering or strobing** (photosensitivity), with a ringing sound. Keep it school-safe. If Fun mode exists (prompt 12), make it a soft, friendly flash there.
5. **Hacker computer.** A laptop you open (hold the ability key; you're stuck at it, so it's a risk). It shows **a cool hacking screen: a diagram of the level** (the map with its wires running to the breakers, nodes, scrolling code, a small hacking mini-game; build it like tasks.js's job screens). When you finish you choose: **turn on all the lights** (e.g. undo a blackout or Lights Out for a while, or light the level up for everyone) or **switch on one of the breakers** (you pick which on the diagram). Decide how often it can be used (e.g. once per floor), what it does on floor 2 (no breakers: lights only, or something fitting) and on floor 3 (it doesn't open the nuke vault's switches: those stay a team job). He gets told something's been hacked, or not; decide.
6. **Bullet excess.** Ammo pickups give you **50% more** than normal.
7. **"Verity 2": the parcels.** You can **climb into and out of Verity's parcels** whenever you like (forms.js), just as he does. While you're in one, he can't see you (the server doesn't send your position to Veritys, as it hides his while he's in one). **He has to open the box himself to find you** (decide what happens then: e.g. you tumble out stunned, or he grabs you). A parcel with someone in it can't take another. Teach the bot Verity to check parcels now and then, and hider bots with this ability to hide in them.
8. **Invisibility.** You go **invisible for 10 s**, **once per floor** (the owner said "once per level": in a three-floor run that's each floor). Veritys (people and bots) can't see you (a faint shimmer at most). Decide what still gives you away (footsteps, shooting, bumping into him) and whether shooting or using things ends it.
9. **Silencer.** Your shots **don't tell Verity you're shooting**: no gunshot sound for any Verity's screen, no "heard" noise for the bot Verity (bots.js listens for gunshots), no alerts or arrows pointing to where it came from. Hiders still hear it (quietly). A hit still hurts him and he still feels it (flinch, health bar), but it doesn't say where from.

**Everything else to cover:**
- The armory cards (icon, price, what it does, its downside), the start screen (which ability you've equipped), the HUD (an ability slot with cooldown/charges, like Verity's slots), the guide (hud.js), `howToPlay`, the README.
- Staff tools: give and take away abilities in the staff panel's Game tools (staff.js / `onStaffCommand`'s grant and revoke). Add a room staff action to give someone an ability for just this round, like "Give a gun…".
- How they fit with several Veritys, the three floors (what carries up a floor), revives, the Events (e.g. Gun Roulette, Lights Out, Doppelgänger), Lovity/Falsity/Cruelty/Lord Verity/Obesity, and the Absolute mode.
- **Hider bots** equip a random ability they can use, and use it sensibly. **The bot Verity** copes with each one (blinded, the shield's stun, someone in a parcel, invisible hiders, silent shots).
- Watch performance: no extra real-time lights for night vision or the flashbang (use a post effect or exposure); pool the effects.

**Tests:** add a part to `scripts/runfromverity-test.js` (isolated server on port 3100, temp wallet file: see the handoff's hard rules) for each ability's server rules: buying in price order, equipping one at a time, the shield's two hits and stun, quick reload, the flashbang's blind times and line of sight, hacking a breaker and the lights, bullet excess, hiding in a parcel and being found, invisibility's 10 s once per floor, the silencer not reaching Verity. Run it with the parts it touches (guns, parcels, swat). Check the night vision, the flashbang, the hacker screen and the shield in the browser with screenshots (the handoff's hidden-pane workflow). Add a "What changed" note to the handoff, with your choices for everything the owner didn't decide.

---

## Prompt 14: more abilities, and the balance pass

Read `handoff/RFV-HANDOFF.md` first, especially prompt 13's "What changed" note, and follow its hard rules.

Prompt 13 added the hiders' ability system and nine abilities. **Add five or six more, for 14 or 15 in all**, in the same system (gear.js, the armory, the HUD, keys, bots, staff tools, tests). Follow the owner's goal: **not easier or harder, just "more"**. Each new one opens a different way to play and has a cost or a counter, and they should fill gaps in the ladder (cheap and expensive). Design your own; some starting ideas (use, change or skip them):
- **Motion tracker:** pings any Verity within 20 m on your map every 15 s, but beeps out loud when it does.
- **Decoy noisemaker:** throw it and it makes running and gunshot sounds that draw him (and the bot Verity) away.
- **Adrenaline shot:** once per floor, a few seconds of fast running with no stamina, then you're slow and out of breath.
- **Lockpick / quick hands:** breakers, doors, prying and fitting parts go faster, but your flashlight is off while you work.
- **Barricade kit:** your blocks are sturdier (he takes longer to tear through them), but you start with fewer.
- **Med kit:** bring a teammate back faster, or once per floor get yourself up from a swat instantly.
- **Glow sticks:** drop lights that stay on, to mark a path or light a room, which he can see too.

Then a **balance pass over all of them**. Run the bot sims (`handoff/rfv-sims.js`) with hider bots using each ability and with a random mix, and compare the "nobody safe" win rates with the handoff's numbers. Adjust the numbers (cooldowns, charges, durations, prices) so no ability makes rounds clearly easier or harder, and none is a must-have. Check the price ladder makes sense across all 14–15. Report the sim numbers before and after.

Update the armory cards, the guide, `howToPlay` and the README for the new ones. Add test coverage for their server rules, run the whole test suite, and add a "What changed" note to the handoff.

---

# The upgrade tree (prompts 15 and 16)

Run these **after prompts 13 and 14** (the hiders' abilities), since the tree has a branch for abilities. Two sessions, in order: 15 builds the tree, its look, moving everyone's unlocks over safely, and the first upgrades; 16 fills it out to 80–100 and does the balance pass.

Suggested effort (Opus 5.5):
- Prompt 15: **xhigh**. A new screen with heavy animation, a new kind of shop data, and moving real players' unlocks over (it must not lose anyone's stuff).
- Prompt 16: **high**. More upgrades on a system that already exists, plus their effects in the game and the balance sims.

---

## Prompt 15: the upgrade tree

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, and follow its hard rules, **especially the ones about `data/wallets.json` (real players' money and unlocks)**. Check the current code: the armory (armory.js), core/Wallet.js, guns.js, vtypes.js, and the abilities from prompts 13–14 (gear.js).

Build **"Upgrade Development"**: a skill tree for everything you can buy in Run from Verity.

**Where and what:**
- A new screen you open by clicking its own button on the main Run from Verity page (the start screen and the lobby, next to the armory).
- **One tree for everything you can buy:** guns, Verity types and the abilities, plus **upgrades** to each, all unlocked and upgraded with money. It replaces buying from the armory. The armory stays as the place to **equip** what you own, so keep it working with the tree.
- **The layout:** you start in the **middle**. **Three branches** come out of it: **🔫 Guns**, **🫥 Veritys**, **✨ Abilities**. Each splits again and again, out **in every direction** (radially, not a top-down tree), with **a lot of branches**, so the first look is a bit overwhelming. Lines join each upgrade to the ones it needs, lit once they're unlocked. You can only buy an upgrade once the one before it is unlocked.
- **Moving around it:** drag to pan, scroll or pinch to zoom, and a **cool moving feel**: as your cursor moves, the tree scales and zooms toward it smoothly (a gentle magnifying/parallax effect around the cursor, nodes near it growing), with easing, idle drift and glowing paths. It has to stay smooth with 100 nodes on a school Chromebook: canvas or one SVG with transforms, no per-frame layout. It also works with touch.
- **Locked upgrades show only their name** (and price, if you can buy it next), no description. Unlocked or buyable ones show the full description, the numbers before and after, and a buy button.
- Give it a strong look: dark background, the branch colours, icons on each node, a little burst when you buy one. Make it fit the game's style (style.css). Use the emoji font rules in the handoff ("Noto Color Emoji" at the end of font lists).

**The upgrades (this session: the tree and at least 50 of them; prompt 16 takes it to 80–100):**
- **Prices start cheap: the first ones around $25**, rising further out. **Make everything cheaper than it is now**, because there's much more to buy: lower the current gun, type and ability prices to fit the new curve, and write the old and new prices down.
- **Guns branch:** each gun as a node, and upgrades for them: **sights** (red dot, holo, scopes), **lasers** (a better laser, a coloured one), bigger magazines, faster reloads, less recoil and spread, a quieter shot, and anything else that fits guns.js. Decide whether upgrades are per gun or for all guns, and say which.
- **Veritys branch:** each type as a node, and upgrades to **playing as Verity**:
  - **seeing through walls for longer** ("Sense them", key 2 as Verity: longer and further);
  - a **faster ball** (his ball is 1.755× his crawl now: small steps on top of that);
  - shorter cooldowns, a longer lunge, faster breaker smashing, more parcels, and so on.
- **Abilities branch:** each ability from prompts 13–14 as a node, and upgrades (more charges, shorter cooldowns, longer effects).
- **Balance:** upgrades should be small steps. Lots of 5–10% improvements, not a few huge ones, so a fully upgraded player is better, but not unbeatable. Upgrades apply in normal rounds. Bots don't get upgrades (or decide and say).
- **The data:** put every node in one shared file (e.g. `public/games/runfromverity/engine/tree.js`): id, branch, parent(s), name, icon, description, price, and the effect (a stat and an amount), read by the server and the browser. **The server applies every effect** and checks every purchase: never trust the browser.

**Keeping everyone's stuff (this matters most):**
- **Lots of people have unlocked things already. Nobody loses anything.** Everything someone owns now (guns, Verity types, abilities, what they've equipped) maps onto its node in the tree, along with every node on the path to it, free. Their money stays as it is.
- **If anything someone bought goes away or changes** so they'd lose out, compensate them: refund what they paid at the old price, or give them the equivalent node. Because prices are dropping, decide whether players who paid the old, higher prices get the difference back (the fair choice), and say what you chose.
- **Make the migration safe:**
  - it runs once, with a version number on the wallet data;
  - it first copies `data/wallets.json` to a dated backup file next to it;
  - it never runs twice;
  - it keeps `forced` (`/alwaysobesity`, Never Verity) and everything else on each account.
- **Test it only on fake wallet files** (`BULLIS_WALLET_FILE` pointing at a temp file you make, with accounts that own a mix of things, including staff-only items). **Never read, open or run it against the real `data/wallets.json`.** Tell the owner what will happen when their server next starts, and that the backup will be there.

**Also:** staff own every node (as they do every gun and type now). The staff panel's Game tools can give or take away nodes, and give money. The guide, `howToPlay` and the README explain the tree.

**Tests:**
- a part in `scripts/runfromverity-test.js` (the isolated server on port 3100, a temp wallet file) covering: buying in order only, not without the parent, not without the money, effects applied on the server, the migration (owned items mapped, paths granted, the refund rule, the backup made, running only once), and staff;
- a browser check of the tree with screenshots: the zoom-to-cursor feel, locked names only, buying.

Add a "What changed" note to the handoff, with the price table (old → new) and your choices.

---

## Prompt 16: fill out the tree, and balance it

Read `handoff/RFV-HANDOFF.md` first, especially prompt 15's "What changed" note, and follow its hard rules.

Prompt 15 built the upgrade tree with about 50 upgrades. **Take it to 80–100** so it really fills the area, across all three branches (guns, Veritys, abilities), with more side branches going off in every direction. Keep to its rules:
- prices start around $25 and rise further out;
- upgrades are small steps;
- locked ones show only their name;
- the server applies every effect;
- everything lives in the shared tree file.

Make each new upgrade do something you can feel in a round, and give each branch a few rare, expensive ones at its tips.

Then **balance it.** Run the bot sims (`handoff/rfv-sims.js`) with the bots given a fully upgraded loadout on each side, and compare with the normal "nobody safe" win rates in the handoff. A fully upgraded Verity against fully upgraded hiders should land near the normal numbers. Neither side fully upgraded should run away with it against the other at its normal strength. Adjust the amounts and prices, and report the numbers before and after. Check the tree still runs smoothly with all the nodes in the browser (and on a slow device: throttle the CPU).

Update the guide, `howToPlay` and the README. Add test coverage for the new effects, run the whole test suite, and add a "What changed" note to the handoff.

---

## Prompt 17: missions

Suggested effort (Opus 5.5): **high**. One session. It's mostly tracking and UI, but there are a lot of missions, and every one needs a hook into the game's events.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, and follow its hard rules, **especially the ones about `data/wallets.json` (real players' money)**. Other sessions may be editing the same files: make small, exact edits, and append to the handoff rather than rewriting it. Check the current code: core/Wallet.js, core/Stats.js, the upgrade tree and its prices (the tree's prices now start at $250), and the end-of-round payout.

Add **missions** to Run from Verity: goals that pay **a lot of money** when you finish them.

**The missions:**
- **50–100 of them**, in one shared data file (e.g. `public/games/runfromverity/engine/missions.js`): id, name, icon, the goal (what's counted, how many, and over what: one round, one floor, or across rounds), the reward, and a difficulty tier.
- **A mix across everything in the game**:
  - for hiders and for Verity (e.g. "Take down Verity 3 times", "Eat 10 brains", "Escape without firing a shot", "Bring back 5 teammates", "Win a run as Cruelty");
  - breakers, the elevator and parts, the nuke, guns and headshots, abilities, parcels, events, levels;
  - surviving, and streaks.
  - Some are done in one round, and some add up over many.
- **Rewards:** big compared with what a round pays (about $15–$150 now), so one mission feels worth chasing. Scale them with difficulty: easy ones about one cheap tree upgrade ($250+), hard ones several. Write the reward table down. Make sure a player can't farm them (see below).

**Only 3 at a time:**
- Each player has **3 active missions**; the rest are hidden.
- When you finish one, it pays out with a celebration (a toast, the money counting up, a sound) at a sensible moment: straight away, or at the end of the round. The next one takes its place.
- Draw new ones at random, weighted so you get a mix of sides and difficulties, and don't repeat recent ones.
- Decide whether players can **reroll** a mission they don't like (e.g. once a day, free, or for a small price), and say what you chose.
- Missions are kept per account in the wallet data (active, progress, completed), so they survive refreshes, reconnects and server restarts.

**Where you see them:**
- **In a round, while holding Tab.** Tab already shows "Who's left (hold)", so add the 3 missions to that panel, with progress bars (e.g. "Take down Verity: 1/3"). The keys.js binding for `list` stays the same.
- **On the main room screen** (the lobby / start screen): a missions card with the 3, their progress and rewards.
- A small toast in a round when a mission's progress goes up.

**Rules:**
- **The server counts everything** from the game's real events. Never trust the browser.
- **No farming:**
  - practice rounds, rounds staff tampered with (`markTampered`), and rounds on your own with only bots count less or not at all (decide, and say what you chose);
  - a staff-picked Verity still counts.
- Staff can see and reset a player's missions, or complete one, in the staff panel's Game tools (logged in the staff log).
- Bots don't have missions.
- Update the guide, `howToPlay` and the README.

**Migration:** existing accounts get 3 missions the first time they're seen. Nobody's money or unlocks change. The wallet data's version goes up with a dated backup first, as earlier migrations did. Test only with `BULLIS_WALLET_FILE` pointing at a temp file. Never read or open the real `data/wallets.json`.

**Tests:**
- a part in `scripts/runfromverity-test.js` (the isolated server on port 3100, a temp wallet file) covering:
  - progress from real game events for a sample of missions on each side;
  - payout once only, and the next mission drawn;
  - only 3 active, kept across reconnects;
  - the no-farming rules, and the staff tools.
- a browser check, with screenshots, of the Tab panel and the lobby card.

Add a "What changed" note to the handoff, with the reward table and your choices.

---

# New and better maps (prompts 18–23)

Every floor-1 map except **The Lobby** gets a full rebuild: new layouts, features and decorations, so each one looks like a real place, not a maze. A new **objects** system adds things all over the maps that you can pick up, throw, place and shoot. There are also **five new maps**: a **military complex**, a **containment facility**, **the Poolrooms**, **an abandoned mall** and **a night subway**. Each one gets its own objects and its own special effects.

Order and grouping:
- **18 first, on its own.** Every other prompt depends on it. It builds the objects system and the framework for map files, and writes the map checklist the other prompts follow.
- **Then 19, 20, 21 and 22**, one at a time. Once 18 has put each map in its own file, you can run two at once. The shared registries (levels.js, the level picker, fun.js, the sims) take small exact edits, so two sessions don't trip over each other.
- **23 last**: the balance and performance pass across all nine maps.

Suggested effort (Opus 5.5):
- Prompt 18: **xhigh**. A new system that touches movement, collision, the server's checks, guns, his attack, bots, networking and keybinds.
- Prompt 19: **xhigh**. Rebuilds Habitable Zone and Pipe Dreams (the sewers).
- Prompt 20: **xhigh**. Rebuilds Electrical Station and Terror Hotel (the looping hallway).
- Prompt 21: **xhigh**. New maps: the military complex and the containment facility.
- Prompt 22: **xhigh**. New maps: the Poolrooms, the mall and the subway.
- Prompt 23: **high**. Balance, performance and polish for all nine maps.

---

## Prompt 18: objects, and the framework for the new maps

Suggested effort (Opus 5.5): **xhigh**. One session. **Plan first**, and keep everything that works now working.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, and follow its hard rules. Other sessions may be editing the same files: make small, exact edits, and append to the handoff rather than rewriting it. Check the current code before planning: `engine/maze.js` (the grid, `LAYOUTS`, the pathfinding with its `avoid` cost), `engine/props.js` (decorations: none of them are solid today), `engine/world.js`, `engine/wallclip.js`, `engine/levels.js`, `engine/floors.js`, `engine/guns.js`, `levelfx.js`, the server's movement check and Verity's attacks in `server/games/runfromverity/index.js`, the bots, `keys.js` and `fun.js`.

Prompts 19–22 rebuild four maps and add five new ones. This session builds what they all need. Don't rebuild any map here.

### 1. Objects

Objects spawn all over every map: boxes, chairs, cones, bins, crates and so on. Each map gets its own set later. For now, give each existing level a starter set of 4–6 kinds so the system can be tested.

**The rules (the owner's):**
- **Hiders can't walk over or through objects.** They're solid to hiders, just like walls. The server and the browser must agree on this (the server's movement check, `wallclip.js`), so nobody rubber-bands.
- **Verity walks over objects easily.** Objects don't slow him or stop him, **unless they fully block a path.** When objects together seal a corridor or doorway, he has to **break through with his attack**. One way to do this: work out for each passage whether objects close it to a hider-sized body, and if they do, those objects become solid to him too. Pick a rule that's cheap to check and easy to understand, and write it down.
- **Pick up:** a hider picks up an object in front of them (one at a time) and carries it. Carrying shows on them. Decide whether carrying slows you, or stops you shooting or using breakers, and say what you chose.
- **Place:** put it down where you're aiming. Show a ghost of it, and only allow valid spots: not inside walls, not on a player, not on a breaker, the elevator doors, the vault or a part. This is how hiders **block paths on purpose**, and that's allowed.
- **Throw:** throw it in an arc. It lands and stays. **An object thrown for the second time breaks when it lands.** Show the first throw on the object (a crack, a dent) so players can tell. Decide whether a thrown object does anything when it hits him (e.g. a short stumble). Keep it small and say what you chose.
- **Shoot:** bullets break objects. Bigger ones take more shots (give each kind some health). Shots that hit an object don't go through it to him.
- **His attack breaks objects** in front of him (the swat, and any other attack the code has). Bot Veritys must break through barricades in their way.
- **Breaking:** a short break animation (it splits into pieces that fall, bounce and fade), a sound to match each kind (wood, metal, plastic, glass), and the object is gone. Decide whether broken objects come back later somewhere out of sight, and say what you chose.

**There must always be a way through:**
- When objects spawn naturally, **check that every place that matters can still be reached by a hider**, with objects counted as walls: every spawn, every breaker, the elevator, the vault and its switches, floor 2's parts, and every cell you can normally reach. If one can't, move or remove objects until it can.
- Natural objects never fully close a doorway or corridor on their own. Keep them off breakers, the elevator, the vault, where players spawn and where he spawns.
- **Players** may block paths. Nothing stops a hider barricading a door.
- Write this check as one function the map prompts reuse, and add a test that runs it over many seeds on every level (see Tests).

**Networking and the server:**
- The server owns the objects (position, rotation, held / flying / resting / broken, how many times thrown). Natural spawns come from the round's seed, so each browser builds the same set, and only changes are sent over the network.
- Each floor of a three-floor run has its own objects. The nuke's blast and walls coming down (`rebuild()`) take out the objects in their area.
- Don't let a held object get stuck on a dead or disconnected player: they drop it.

**Bots:**
- Hider bots path around objects. Use the pathfinding's `avoid` cost, or mark sealed passages as closed. Make sure they never get stuck against one.
- Hider bots may use objects (e.g. barricade a door behind them when he's close) if it's cheap to add.
- Bot Veritys walk over objects and break through barricades on their path.

**Keys, touch and help:** add rebindable `keys.js` actions (pick up / put down, throw; reuse existing keys only where they don't clash, e.g. E is the breakers) and touch buttons. Keep the start screen minimal (the Keybinds list only grows); explain objects in Help, `howToPlay` and the README.

**Fun mode** (`fun.js`): objects look bright and toy-like, and break with a soft pop and confetti, not a crash.

**Performance:** there will be hundreds of objects. Use instanced or merged meshes per kind, chunked like `props.js`, with no real-time lights per object. Measure frame time before and after on a big map.

If missions exist (`engine/missions.js`), add a few object missions (e.g. break 25 objects, barricade a door he then breaks through), following its no-farming rules.

### 2. The map framework

- **One file per map** for its layout, decorations, objects and special effects (e.g. `engine/maps/<id>.js`), registered in one place, so prompts 19–22 can each work in their own files. Move the existing levels into it with no visible change (The Lobby stays exactly as it is).
- Map layouts **don't have to be mazes** any more. Keep the cell/edge grid the rest of the game relies on (walls, pathfinding, his sight, breakers, the elevator, the vault, `keepWalls`, walls coming down, `comebackSpots`), and let a map build its own shape on it: long corridors, rooms off them, big halls, loops.
- Give each map a place to put **special effects**: animated things (flowing water, gas puffs, sweeping lights, spinning turbines), each built with the same performance rules.
- Breakers can be placed **in rooms** (a map says where they may go). Elevator and vault spots must still work on floor 1 and floor 3.

### 3. The map checklist

Write `handoff/RFV-MAPS.md`: the checklist every map prompt follows. Include:
- the files a map needs;
- what it must provide (spawns, breaker spots, the elevator, the vault, comeback spots, the light budget, fog, ambience, text: `text`, `loreHim`, `announce`, `howToPlay`);
- its object kinds (aim for **8–12 per map**, each with a look, a size, health and a break sound);
- its special effects;
- how to run the path check, the balance sims and a frame-time measure;
- Fun mode;
- the rules (school-safe, he/him for Verity, no gore).

### Tests

- A new part in `scripts/runfromverity-test.js`, on the isolated server on port 3100:
  - hiders blocked by objects;
  - Verity walking over them, and blocked only by a sealed passage;
  - his attack breaking one;
  - pick up / place (invalid spots refused) / throw;
  - the second throw breaking it;
  - shots breaking it;
  - dropping on death.
- The path check over **at least 300 seeds per level**, every floor: nothing that matters is ever cut off by natural objects.
- Run the whole suite and the balance sims (`handoff/rfv-sims.js`), and report any win-rate change.
- A browser check with screenshots: carrying, placing, throwing, breaking and a barricade.

Add a "What changed" note to the handoff: the rules you chose, the framework, and where the checklist is.

---

## Prompt 19: rebuild Habitable Zone and Pipe Dreams (the sewers)

Suggested effort (Opus 5.5): **xhigh**. One session.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, especially prompt 18's, and follow its hard rules. Then read `handoff/RFV-MAPS.md` and follow its checklist for each map. Other sessions may be working on other maps at the same time: stay in these two maps' files, and make small, exact edits to the shared registries.

**Rebuild both maps completely:** new layouts, features and decorations. Each should feel like a real place, much more detailed than now, and not like a maze. Keep each one's name, colour and the spirit of its Backrooms description in `levels.js`, but rewrite the text to match.

**Habitable Zone:** an endless industrial complex.
- **Layout:** warehouse halls of racking aisles, loading bays with roller doors and dock bumpers, a car-park level with ramps and painted bays, offices and a break room, service corridors linking them.
- **Decorations:** forklifts and pallet jacks, pallets, stacked crates and drums, safety signs, yellow lines, high-bay lights, pipes dripping from the ceiling, puddles, fog.
- **Special effects:** conveyor belts that run with boxes on them, **the Flickering** (whole stretches of light die at once, as now), drips and puddle ripples, a roller door that rattles now and then.
- **Objects:** cardboard boxes, plastic crates, traffic cones, office chairs, oil drums, toolboxes, buckets, pallets (big), and so on.

**Pipe Dreams, rebuilt as the sewers:**
- **Layout:** brick tunnels with **channels of flowing sewage** down the middle and walkways along each side, crossings and grated bridges, pump rooms, junction chambers, maintenance rooms, ladders up to grates (decoration) with light coming through.
- **Special effects:**
  - **gas coming out of the walls**: vents that puff a hazy green-yellow gas with a hiss, now and then;
  - **flowing sewage**: animated murky water that moves along the channels and pours from outfall pipes into them, with foam and floating bits (keep it school-safe: murky water, not gross);
  - steam, drips and echoing.
- Decide whether the channels can be waded (slower, louder) or only crossed at bridges. Decide whether the gas does anything (e.g. a short cough that makes noise he can hear). Keep both small, and say what you chose.
- **Objects:** buckets, crates, traffic cones, warning signs, sandbags, pipe sections, toolboxes, lanterns, and so on.

For both: breakers go in rooms (an office, a pump room) or sensible spots on walls. Make sure the elevator (floor 1) and the vault (floor 3) fit naturally. Do Fun mode looks for both.

**Checks:**
- the path check over 300+ seeds for both maps, every floor;
- the whole test suite;
- the balance sims for both (keep each within the targets in the handoff, and tune `rules` if not);
- frame time before and after;
- a browser check with screenshots of each map's main areas and its special effects, and in Fun mode.

Add a "What changed" note to the handoff with what you chose and the sim results.

---

## Prompt 20: rebuild Electrical Station and Terror Hotel

Suggested effort (Opus 5.5): **xhigh**. One session.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, especially prompt 18's, and follow its hard rules. Then read `handoff/RFV-MAPS.md` and follow its checklist for each map. Other sessions may be working on other maps at the same time: stay in these two maps' files, and make small, exact edits to the shared registries.

**Rebuild both maps completely:** new layouts, features and decorations, realistic and detailed. Keep each one's name and colour, and rewrite its text.

**Terror Hotel** (the owner's description):
- **No longer a maze.** It's **one long hallway that wraps around in a loop**, with **rooms coming off it** on both sides behind numbered doors. You can run the loop forever.
- **Every room is decorated:**
  - each has a bed, nightstands, lamps, a wardrobe, a desk and chair, curtains, a rug and luggage;
  - some have a bathroom nook;
  - mix the room types: standard rooms, suites, a linen closet, a staff room.
- **Breakers spawn in the rooms.**
- Off the loop: the **Beverly Room** (the ballroom with its chandelier), the elevator lobby, and the stairs (decoration).
- If balance needs it, you may add one or two staff passages across the middle, but the main shape is the loop.
- Keep what it has now: brass lamps with dark between them, doors that open on their own, jazz from somewhere.
- **Special effects:** the chandelier swaying, lamps flickering, doors creaking open, a room-service trolley rolling slowly on its own down the loop (harmless).
- **Objects:** luggage, room-service trolleys, chairs, lamps, vases, ice buckets, suitcases, pillows, a laundry cart, and so on.

**Electrical Station:** a real power station.
- **Layout:** a turbine hall, a control room full of consoles and dials, switchgear rooms, transformer bays behind caged fences, cable tunnels, a battery room, maintenance corridors.
- **Special effects:**
  - turbines that spin;
  - arcs crackling between insulators;
  - transformers humming (sound gets louder near them);
  - panel lights blinking;
  - sparks (as now);
  - the rush of liquid in the pipes;
  - faint whispers (keep it subtle and school-safe).
- **Objects:** cable drums, toolboxes, cones, hard hats on stands, spare fuses in crates, ladders, fire extinguishers, office chairs, and so on.

For both: the elevator (floor 1) and the vault (floor 3) fit naturally. Do Fun mode looks for both.

**Checks:**
- the path check over 300+ seeds, every floor;
- the whole test suite;
- the balance sims for both (the loop changes the chase a lot, so tune the hotel's `rules` until it's within the targets);
- frame time;
- a browser check with screenshots (the loop, a few decorated rooms, the Beverly Room, the turbine hall, the control room, and Fun mode).

Add a "What changed" note to the handoff.

---

## Prompt 21: new maps, the military complex and the containment facility

Suggested effort (Opus 5.5): **xhigh**. One session.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, especially prompt 18's, and follow its hard rules. Then read `handoff/RFV-MAPS.md` and follow its checklist. Other sessions may be working on other maps at the same time: stay in these maps' files, and make small, exact edits to the shared registries.

Add two new levels. Give each an id, a number or label, a name, an icon, a colour, `text`, `loreHim`, `announce` and `rules`, and add them to the host's Level setting and to the random pick. Make sure they work as floor 1 and floor 3 of a run.

**The military complex:** an underground base.
- **Layout:** barracks with rows of bunks and footlockers, a mess hall, an armoury cage, a briefing room with a map table, a comms room full of radios and screens, a motor pool with trucks and jeeps, a hangar or courtyard, and corridors with blast doors and sandbagged checkpoints.
- **Special effects:**
  - red alarm beacons that spin now and then;
  - searchlights sweeping the hangar;
  - radio chatter (wordless or made-up, quiet);
  - flags and camo netting moving in the vents' air;
  - a blast door that cycles.
- **Objects:** ammo crates, jerrycans, sandbags, footlockers, radio sets, cots, helmets on racks, supply crates, and so on.
- Keep it school-safe: equipment and gear, nothing gory.

**The containment facility:** a secret research site where strange things are kept, in the style of SCP-type stories.
- **Keep it original:**
  - use your own name for the site and your own designations;
  - don't use the SCP Foundation's logo, names or text, or any of its real numbered entries (that material is under a share-alike licence, and copying it would also bring in things that aren't school-safe).
- **Layout:** clean white corridors with coloured guide stripes, containment cells behind thick glass with observation windows, airlocks and decontamination chambers, research labs, a server room, security checkpoints with turnstiles, a control room.
- **Special effects:**
  - lockdown lights that turn yellow and then red now and then, with a PA chime and a short announcement as on-screen text;
  - decon mist puffing in the airlocks;
  - cell doors that cycle;
  - **harmless, eerie (not scary) anomalies in the cells**: a cube floating and turning, a humming glowing orb, a plant that moves when nobody looks, a mug that refills itself.
- **Objects:** lab stools, sample crates, clipboards on stands, chemical drums (labelled, school-safe), wheeled carts, monitors, biohazard bins, cones, and so on.

For both: breakers in rooms, the elevator and the vault fit naturally, and Fun mode looks.

**Checks:**
- the path check over 300+ seeds, every floor;
- the whole test suite;
- the balance sims (within the handoff's targets);
- frame time;
- a browser check with screenshots of each map's areas and special effects, and Fun mode.

Add a "What changed" note to the handoff.

---

## Prompt 22: new maps, the Poolrooms, the mall and the subway

Suggested effort (Opus 5.5): **xhigh**. One session.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, especially prompts 18 and 21's, and follow its hard rules. Then read `handoff/RFV-MAPS.md` and follow its checklist. Other sessions may be working on other maps at the same time: stay in these maps' files, and make small, exact edits to the shared registries.

Add three new levels, set up the same way as prompt 21's (id, number or label, name, icon, colour, text, rules, the Level setting, floors 1 and 3).

**The Poolrooms:** endless white-tiled rooms, half-flooded.
- **Layout:** pools of different depths, tiled corridors, archways, steps down into the water, pillars, a slide, pool doors, tiled alcoves.
- **Special effects:**
  - water that ripples;
  - light patterns rippling on the ceiling and walls;
  - echoing drips and splashes;
  - a soft hum.
- Wading in the shallow parts is slower and louder, for him too. Deep parts can't be walked into.
- It's brighter than the other levels, so balance it with `rules` and layout (more corners, pillars).
- **Objects:** pool floats and rings, kickboards, deck chairs, buckets, towels on a rack, cones, a lifeguard chair (big), and so on.

**The abandoned mall:**
- **Layout:** a central atrium with a fountain, shop fronts with their shutters half down (some shops open and walkable, with shelves and counters), a food court with tables, kiosks, stopped escalators (decoration), toilets, storerooms and service corridors behind the shops.
- **Special effects:**
  - the fountain still running;
  - shop signs flickering;
  - faint music from a speaker somewhere;
  - a coin-ride machine that lights up on its own now and then.
- **Objects:** shopping carts (big, good for barricades), benches, bins, mannequins (friendly-looking, not scary), boxes, food-court chairs, plant pots, signs, and so on.

**The night subway:**
- **Layout:** a ticket hall with turnstiles and machines, platforms, stairs, a maintenance corridor, staff rooms, and tunnels with tracks between the platforms.
- **Special effects:**
  - **a train roaring past** in a fenced-off tunnel now and then: lights sweeping, wind, rumble, the screen shaking a little;
  - flickering strip lights;
  - departure boards with made-up station names;
  - drips.
- The train is harmless and can't be reached.
- **Objects:** benches, bins, cones, newspaper bundles, luggage, a ticket machine (big), toolboxes, and so on.

For all three: breakers in rooms or sensible wall spots, the elevator and the vault fit naturally, and Fun mode looks.

**Checks:**
- the path check over 300+ seeds, every floor;
- the whole test suite;
- the balance sims (within the handoff's targets);
- frame time;
- a browser check with screenshots of each map and Fun mode.

Add a "What changed" note to the handoff.

---

## Prompt 23: balance, performance and polish for all nine maps

Suggested effort (Opus 5.5): **high**. One session, after 18–22.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom (especially 18–22), and follow its hard rules. Read `handoff/RFV-MAPS.md`.

The game now has nine floor-1 maps: The Lobby, the four rebuilt ones and the five new ones. Make them work well together:
1. **Balance:**
   - run the balance sims on every map, as a one-floor round and as a three-floor run, with one Verity and with two;
   - bring every map within the handoff's targets by tuning `rules`, object density and layout knobs;
   - report a table of the results.
2. **Objects:**
   - check that object density feels right on each map (enough to use, never cluttered);
   - check that bots handle barricades on every map: hider bots never get stuck, and bot Veritys break through;
   - run the path check again over **1000 seeds per map**, every floor.
3. **Performance:**
   - measure frame time and load time on every map, on a low-end setting;
   - fix the worst ones (merging, instancing, chunking, fewer animated effects far away);
   - report before and after numbers.
4. **The level picker and the random pick:** make sure all nine show well in the host's Level setting. Decide whether the random pick should weight the maps (e.g. so new ones come up often at first), and say what you chose.
5. **Text:** check each map's `text`, `loreHim`, `announce`, Help, `howToPlay` and README.
6. **Missions and upgrades:** check that missions or upgrades that name levels still work, and add the new levels where they should appear.
7. **Screenshots:** a gallery of every map (two or three shots each, plus one in Fun mode) for the owner.

Run the whole test suite. Add a "What changed" note to the handoff with the balance table, the performance numbers and anything still left to do.

---

## Prompt 24: the combat rework (hit locations, low health, Falsity, speeds)

Suggested effort (Opus 5.5): **xhigh**. One session. It changes how the whole fight works. Can run alongside the map prompts: stay in the combat code, make small exact edits, and append to the handoff.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, and follow its hard rules. Check the current code first: `engine/guns.js` (HP, WOUND, `LIMB`, `PIERCE`, `limbSpeed`; today only headshots take health, the body shrugs bullets off, and limbs only go limp), the hit parts and shot handling in `server/games/runfromverity/index.js` (around `woundOf`, the `'disguise'` part, `undisguise`), `engine/vtypes.js` (each type's `speed`), the difficulty table (`crawl`, `lunge`, `lungeMs`) and `hider.js` (`STAMINA_TIME`, the sprint). The owner says combat is "very broken right now": first find and list what's actually broken (play it and read the code), and fix that as part of this.

The owner's changes:
1. **Every part of him takes damage, by location:**
   - **head**: the most (as now);
   - **torso**: a new hit location. Less than the head, more than the limbs;
   - **arms and legs**: a little damage, but mainly they **slow him down**. Keep the limp-limb system the owner likes: limbs going limp, slowing him, growing back.
   - Pick the numbers, e.g. head 1.0, torso about 0.5, limbs about 0.15 of a wound, per gun. Every gun's blurb and the guide must say the right number of shots.
2. **Below 1/3 health, he can't use most of his abilities.** Only **ball form** and **his kill** (grab, lunge into someone, eat) still work. Show it on his ability bar (greyed out, with a reason), and tell him once when it happens. Bots must follow the same rule. Healing back above 1/3 gives them back.
3. **Shooting Falsity while she's disguised hurts him for real.** The same head/torso/limb rules apply, with the limb slowdown, and the damage is **×1.25**, so disguising is riskier. Being shot still ends the disguise.
4. **Speeds:**
   - every Verity type's speed is **×0.9** of what it is now (his crawl, his lunge and his ball);
   - **except Cruelty**, who stays as she is (she was already slowed to ×0.88).
5. **Make the sprinting last longer.** The owner means the hiders' sprint (stamina: `STAMINA_TIME` and the difficulty `stamina` multipliers). Make it last noticeably longer (e.g. ×1.4) and say the new times. If the code makes it unclear that this is the sprint meant, also check his lunge, and report.

6. **No dodging damage while he's killing someone.** Today two things go wrong while he pins or eats someone:
   - **he sometimes ignores damage**: shots during the kill don't hurt him. Find out why (e.g. a state that skips damage, the pose's hit parts, the eat animation moving his parts away from where the server checks) and fix it, so every hit counts as normal;
   - **turning his head dodges shots**: the Verity player can look around during the kill and move his head out of the way. **Freeze him for the whole kill**: no turning, no moving and no aiming his head, and the same on the server, so his hit parts stay put and match what the hiders see. Hand control back when the kill ends or he's made to let go.
   - Add both to the tests: shots during a pin and during the meal take damage at every location, and his view and body can't move during the kill.

Update the HUD hit markers (show head / torso / limb hits clearly), the guns' blurbs, Help, `howToPlay`, the README and Fun mode's words.

**Tests:**
- a part in `scripts/runfromverity-test.js` on the isolated port-3100 server:
  - damage per location for each gun;
  - limbs still slow him;
  - the 1/3 health lock (ball form and kill allowed, the rest refused, and back after healing);
  - disguised Falsity taking ×1.25 location damage;
  - the speed changes, with Cruelty unchanged;
  - the longer sprint;
  - damage taken during a kill, and him frozen through it;
- run the whole suite and the balance sims (`handoff/rfv-sims.js`). Verity will die faster now, so tune his health or the numbers until the win rates are within the handoff's targets, and report the table;
- a browser check with screenshots of hit markers, the greyed-out ability bar, and shooting a disguised Falsity.

Add a "What changed" note to the handoff with the damage table, the broken things you found and fixed, and the sim results.

---

# Helper computers: fast computers carry slow ones (prompts 25–26)

The owner's request: some players have slow computers, so the game takes a long time to load and lags for them. Others load instantly with lots of power to spare. Let the slow computers use the fast ones' power. Add a screen that shows which computers are helping which, and let staff pick particular computers, because one player has a supercomputer.

**What's actually possible in a browser.** A web page can't lend another computer its processor directly. What it *can* do is what cloud gaming does: the fast computer draws the slow player's view and streams it to them as video over the school network (WebRTC). The slow computer then only has to:
- show a video;
- draw the HUD and play the sounds;
- send its keys and mouse.

It never builds the 3D world, so it also **skips most of the loading**. The cost is a little delay (a few tens of milliseconds on a good local network), which is why the slow player can always switch it off and the system falls back by itself.

Suggested effort (Opus 5.5):
- Prompt 25: **high**. Measure, fix the cheap wins, and give each computer a power score.
- Prompt 26: **xhigh**. Streaming between players, the helpers screen and staff controls. Run it after 25.

Both touch `client.js` loading and drawing, which the map prompts (18–23) also touch: make small exact edits and append to the handoff.

---

## Prompt 25: measure slow computers, cheap wins, and power scores

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, and follow its hard rules.

1. **Measure first.** Find out where the time goes on a slow computer:
   - **loading**: downloading, painting textures (`client.js` around the loading screen and `this.theme.loading`), building the map, compiling shaders;
   - **in a round**: frame time per part (rendering, post effects, shadows, game logic).

   Use the browser's CPU throttling (×4 and ×6) to stand in for a slow computer. Write the numbers in the handoff, before and after.
2. **Fix the cheap wins you find.** For example:
   - cache painted textures and downloaded files between rounds and visits;
   - warm up shaders behind the loading screen instead of mid-round;
   - start a slow computer at a lower Auto quality step (`applyQuality`, `AUTO_STEPS`) instead of high, using its score (below);
   - a "Low power" preset below the lowest one there is now.

   Don't change how the game looks on fast computers.
3. **A power score for each computer.** It's measured quietly when the game page loads (a short benchmark plus real frame times and load times from the last round) and sent to the server with the player. Use only coarse numbers:
   - a score;
   - load time;
   - frames per second;
   - processor cores (`navigator.hardwareConcurrency`) and memory (`navigator.deviceMemory`) where the browser gives them.

   **No graphics-card name strings or other fingerprinting.** Keep scores in memory for the session only, not saved to disk.

   The score is a single number with tiers (e.g. slow / OK / fast / very fast). The room keeps each player's latest score. Prompt 26 uses it to pick helpers.
4. Tests: a targeted check that scores reach the server and the starting quality step follows the score. Nothing more (see the minimal-testing rule). Update the README.

---

## Prompt 26: helper computers (streaming), the helpers screen, and staff picking computers

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom (Prompt 25's power scores), and follow its hard rules. Build it as a platform feature (`server/core`, `public/js/core`) that a game opts into, and make Run from Verity the first game to use it.

**How helping works:**
1. **Pairing.** The server pairs each struggling computer (a low score, or a low frame rate or slow load in practice) with a helper that has power to spare. A helper can carry more than one player if its score allows (e.g. a very fast computer carries 2–3). Watch the helper's own frame rate and hand players off before its own game suffers.
2. **Drawing.** On the helper, each helped player's view runs in a hidden frame: the game client in a new "draw for" mode, joined with a one-time token from the server. It gets the helped player's snapshots from the server and draws **only the 3D world**, at a resolution and frame rate set by the network and the helper's power (e.g. 720p at 30–60 fps). It never shows on the helper's screen.
3. **Streaming.** Stream the canvas as video (`canvas.captureStream()` → `RTCPeerConnection`).
   - The handshake goes over the existing Socket.IO connection.
   - **Use only direct local-network connections: no outside STUN or TURN servers** and no other outside services.
   - If two computers can't connect directly, there's no helping for that pair. Say so in the helpers screen.
4. **The helped computer:**
   - shows the video full screen;
   - draws the HUD itself as normal, so text stays sharp;
   - plays sounds itself;
   - **sends its moves to the game server directly, as now**, so the game stays server-authoritative and helping can never change what happens in the game.

   Send mouse-look to the helper on a WebRTC data channel too, so turning feels quick. It skips building the 3D world, so it loads fast.
5. **Falling back.** If the delay gets too high (measure it: input to updated frame, e.g. over 120 ms), the stream stutters or the helper leaves:
   - switch the player back to drawing it themselves, with a short message;
   - load the 3D world in the background while helped if their computer can, so the switch is quick; otherwise say it's loading.

   The helped player can turn helping off in settings at any time.

**Agreement and fairness:**
- **A computer only helps if its player agrees.**
  - Ask once, with a plain-language pop-up such as "Your computer is fast. Let it help slower computers in your lobby? It uses some of your computer's power and network. You can stop any time." Remember the answer.
  - Show a small "helping 2 players" badge while it's helping, with a Stop button.
  - Staff can choose among computers that have agreed. Staff can't switch on someone's computer without that person's yes.
- **No peeking across teams.** The helper's computer receives the helped player's view and secrets (where they are, what they see), so:
  - never pair a hider with a Verity, or the reverse, in the same round;
  - prefer helpers who aren't in the round: spectators, players in the lobby, or a **helper tab**. A helper tab is a page such as `/helper` that someone opens in a second window, which only helps and doesn't play.
  - Staff can mark a computer **trusted**. Only a trusted computer may help across teams. Note in the handoff that a determined person could still read what their computer receives.
- Helping never changes rewards or stats, and is never required.

**The helpers screen (everyone in the lobby can open it):** a "Computers" panel in the room, on a button next to the player list.
- Each computer with:
  - its player's name;
  - its power tier and a bar;
  - frames per second and load time;
  - whether it has agreed to help.
- Lines or arrows from each helper to the players it's carrying, each with:
  - the delay in ms;
  - the stream quality (e.g. 720p 50 fps);
  - its state: connecting / streaming / fell back.
- It updates live. Players only see names and tiers. The exact numbers are for staff.

**Staff controls** (`server/core/Staff.js` roomAction plus `public/js/views/staffKit.js`, the same style as the room's other controls, and logged like other staff actions):
- **Pick a computer**: assign a particular helper to particular players, which overrides automatic pairing. This is the supercomputer case: assign that computer to the slowest players.
- **Prefer this computer**: automatic pairing tries it first.
- **Set its load**: how many players it may carry.
- **Trust** or untrust it (helping across teams).
- **Stop a link**, and turn helping off for a whole room.
- Optionally, assign a trusted helper tab to players in **another room**, for a supercomputer sitting in its own window.

**Tests (targeted, per the minimal-testing rule):** using two or three browser tabs on one computer, with one tab CPU-throttled:
- pairing picks the throttled tab;
- the stream shows and the HUD stays local;
- moves still go to the server;
- fallback works when the helper tab closes;
- the team rule holds;
- staff pick, prefer and stop work (a `staff-test.js` check).

Report the measured delay and the frame rate before and after on the throttled tab. Update the README, Help, the guide and the handoff. Say plainly what couldn't be tested without real slow computers.

---

## Prompt 27: play on an iPad touchscreen

Suggested effort (Opus 5.5): **xhigh**. One session. It touches the whole site's layout and every control in Run from Verity, for both sides. Can run alongside other prompts: make small exact edits and append to the handoff.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, and follow its hard rules.

The owner wants people to be able to play on their **iPad with touch only** (Safari, no keyboard or mouse): find a game, join a room, set up, play whole rounds as a hider or as Verity, and use the menus between rounds.

**First, find out what's broken.** Some touch support exists already, but it's thin:
- `client.js` `setupTouch` (around "touch"): a move stick, drag-to-look and a few buttons;
- `this.touch` (decided by `(pointer: coarse)`);
- `keys.js` `keyHint` (shows button icons instead of keys);
- `touchMove`/`touchRun` in `hider.js` and `seeker.js`.

Verity only has an attack button, and many hider actions have no button at all. Test on an **iPad simulator**:
- Use the iOS Simulator tool (`mcp__Claude_Code_iOS_Simulator__control`): attach an iPad, then open Safari at your test server. The simulator reaches `localhost` on this Mac.
- Use the browser pane's touch emulation (`resize_window` at iPad size) for quick checks.

List everything that can't be done by touch before changing anything. Go through every action in `keys.js` `ACTIONS` for both sides, plus everything that's held rather than tapped. That includes:
- holding E on breakers, switches, the vault door and prying;
- the minigun's spin-up and automatic fire;
- Verity's lunge, ball, Sense and every type's special;
- vents and the "come back" choices;
- Tab's who's-left list and missions;
- the chat and the pause and settings screens.

**1. In a round: full controls for both sides.**
- **Hider:**
  - move stick (with a push-further-to-run option as well as the run toggle);
  - drag-to-look anywhere else on the screen;
  - fire (hold for automatic guns and the minigun);
  - aim, reload, use/hold;
  - blocks (placing, rotating and picking up);
  - the flashlight, the drink and the ability (tap or hold, as it needs);
  - TNT, objects (grab, throw, place);
  - the elevator, its parts and the vault;
  - the who's-left list, chat and pause.
- **Verity (every type):**
  - attack;
  - lunge, ball form, Sense and his other abilities, each with its cooldown shown on the button;
  - each type's special (disguise, jump, decoys, hearts);
  - the vents and the "come back" picks;
  - the too-hurt rule (greyed out, as on the ability bar).
- Only show the buttons that matter right now (as the existing `touchUi.update` does), so the screen isn't covered.
- **Layout:**
  - thumbs on the bottom corners;
  - buttons big enough for fingers (at least 44 px);
  - nothing under the iPad's rounded corners or home bar (`env(safe-area-inset-*)`);
  - works in landscape. In portrait, ask them to turn the iPad.
- **Settings:**
  - look sensitivity, plus an "invert look" option;
  - button size;
  - left-handed (swap sides);
  - put these with the other settings in ❓ Help → Settings, saved per browser;
  - the Keybinds screen shows the touch layout on a touch screen.
- **Two fingers at once must work:** moving while looking while shooting. Test multitouch.
- **Stays fair:** touch controls send the same messages to the server as keys do. No aim assist unless you think it's needed to make it playable. If you add any, make it small, the same for everyone on touch, and say so in the report.

**2. Safari on iPad specifics:**
- no pointer lock (the game must start and stay "playing" without it, as `touchPlaying` does);
- sound must be unlocked by a tap (the start button), and resumed after the iPad sleeps or the tab is switched;
- stop double-tap zoom, pinch zoom, long-press text selection and pop-ups, and the page bouncing or scrolling under the game;
- use the real screen height (`dvh`, not `100vh`) and handle the address bar showing and hiding;
- full screen (`requestFullscreen` / `webkitRequestFullscreen` where the iPad allows it);
- a web app manifest and icons, so "Add to Home Screen" opens it full screen with no browser bars.

**3. An iPad with a keyboard or trackpad attached should still work.** Use keys, mouse or touch, whichever is used last. Detect touch by actual touches, not only `(pointer: coarse)`, because an iPad with a trackpad reports a fine pointer.

**4. Speed and memory.** iPads have less memory for graphics, and Safari reloads a tab that uses too much.
- Check that loading every level and the three floors doesn't crash the tab. Look at texture sizes, how many textures are kept, and anything not disposed between floors and rounds.
- Start a touch device at a sensible Auto quality step (`startStep(touch)` already does something; check it).
- Report frames per second on the simulator. Note that the simulator isn't a real iPad, so real speed will differ.

**5. The rest of the site by touch:**
- the home page, signing in and accounts;
- joining and making rooms, the room lobby, the chat and the results;
- Upgrade Development's tree (drag to pan, pinch to zoom, tap a node);
- the Gunsmith (turn the gun by dragging, tap parts);
- the start screen, Help and the staff panel.

Hover-only things need a tap version. Fix the text and buttons that are too small to read or tap. Check the other games in `public/games/` load and are usable on an iPad. Note what they'd need if not, but RFV is the priority.

**6. Words:** every hint that names a key (`keyHint`, the HUD, Help, the guide, `howToPlay`, Fun mode's words) shows the touch button instead on a touch screen. Add a short "Playing on an iPad" section to Help.

**Tests (targeted, per the minimal-testing rule):**
- on the iPad simulator in landscape:
  - join a room;
  - play a round as a hider (move and look at once, shoot, hold E on a breaker, drop a block, use an ability);
  - play a round as Verity (lunge, ball, Sense, a type special, the vents);
  - open the tree and the Gunsmith;
  - check the sound plays.
- a screenshot of each side's controls;
- check a desktop browser still works exactly as before with keys and mouse.

Say plainly what couldn't be tested without a real iPad (feel, speed, memory). Update the README, Help and the handoff.

---

## Prompt 28: a new gun, the Flamethrower

Suggested effort (Opus 5.5): **xhigh**. One session. It's a new kind of weapon: a stream, not bullets, so it needs its own server mechanics, effects, sounds and model, and it has to plug into every system the other guns use. Other sessions may be editing the combat and gun code at the same time: make small exact edits and append to the handoff.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom (the damage changes of 2026-12-03, the scope and iron-sight fixes, the `off` switch), and follow its hard rules.

Study how the **Rocket Launcher** was added: it's the best model for a gun with its own mechanics. It's spread across:
- `engine/guns.js`;
- `server/games/runfromverity/rpg.js`;
- `engine/figures.js` (`buildGun`, `VIEW`);
- `engine/attachments.js` and `engine/attachmodels.js`;
- `engine/tree.js`;
- `engine/audio.js` and `tntfx.js`;
- `hider.js`, `client.js`, `gunsmith.js`.

Grep for `'rpg'` and `'minigun'` to find every place a gun is named, and make sure the flamethrower is handled in each.

**How it works (pick the exact numbers, and say them in the report):**
1. **It sprays, it doesn't shoot.** Hold the trigger for a stream of fire, a short-range cone. For example:
   - it reaches about 7–8 m and widens as it goes;
   - it's weaker at the far end;
   - it stops at walls, blocks, closed doors and objects, and never goes through them;
   - a short ignition when you press, and a tail-off when you let go.

   Server-authoritative like every gun. The browser sends "spraying on/off" and where it's aimed, not a message per particle. The server works out the hits on a fixed tick (e.g. 10 a second) using the same hit parts as bullets (`shotHits` / `parts`).
2. **Medium damage.** By location as usual (`G.HIT`: head most, torso less, limbs a little and they slow him; limbs can go limp).
   - Aim for: more than the rifle per second up close, less than the shotgun's burst. Say how many seconds of full-on fire put him down on a small team.
   - He also **burns** for a moment after he leaves the flames: a little damage per second for a few seconds, and he can't heal while burning. Show it on him (flames licking off the parts that were hit).
   - Every existing rule applies, and each needs a test:
     - Falsity in disguise takes ×1.25 and the disguise ends;
     - the Lord takes half;
     - Cruelty's no-one-shot rule;
     - the too-hurt-under-a-third rule;
     - hits count while he pins and eats;
     - put down mid-meal and they're free;
     - the Blood Moon and the other Events.
   - Decide what Lovity's hearts do against fire, and say so.
3. **More ammo than the other guns.**
   - A fuel tank instead of a magazine: about 12–15 s of continuous fire per tank, and more total damage in a round's fuel than the other guns get (the `ammo` factor in `guns.js`, with `perRound` so the ammo maths stays right).
   - Reload swaps the tank (slowish). Ammo boxes refill fuel.
   - The HUD shows a fuel gauge, not a round count.
4. **The rest of the game:**
   - **Breakable things:** objects and his parcels catch fire and break like a shot breaks them.
   - **Blocks:** fire stops at them but **doesn't destroy them** (they're the hiders' defence).
   - **Ghosts:** the flames break his ghosts.
   - **The fire is light:** a flickering light where it goes, a real help in the dark, Lights Out and blackouts. Others see the glow.
   - **He hears it:** a roar from fairly far (a `loud` value). The Silencer ability doesn't quiet it; say so in its text.
   - **No damage to other hiders.**
   - **No aiming down sights:** like the minigun, `ads: null` and `sight: 'none'`. Or a very simple sight if you think it plays better. Either way, check it doesn't clip the camera (see the 2026-12-03 iron-sight note and its check).
   - **Moving:** a little slower carrying it (a tank on your back). No running while spraying.

**How it looks and sounds (the owner wants a cool spraying animation):**
- **The model:** a proper flamethrower in your hands and in everyone else's view.
  - a nozzle with a small blue pilot light burning while it's out;
  - a fuel tank;
  - the hands on it;
  - a gentle hiss while idle.
- **The stream:**
  - layered fire: a hot white-yellow core near the nozzle, orange then red further out, curling smoke at the end;
  - sparks and embers;
  - heat shimmer near the nozzle if it's cheap;
  - built from pooled particles or instanced billboards with additive blending;
  - it bends and lags slightly when you swing your aim, so it feels like a liquid stream;
  - it splashes and spreads along a wall or floor where it hits, leaving short-lived scorch marks that fade.
- **In your hands:** while spraying, the gun shakes a little, the nozzle glows hot, and the screen edges warm slightly.
  - the start is a "whoomp" puff of flame;
  - letting go: the stream breaks off and the last of it drifts and burns out.
- **Sound:**
  - ignition;
  - a roaring loop while held;
  - a sputter-out when you let go;
  - a click and hiss when empty;
  - all positional for other players.
- **Speed:**
  - no new shader compiles mid-round: warm them up behind the loading screen, and check `renderer.info.programs` before and after the first spray;
  - fewer particles on the lower quality presets;
  - it stays smooth with 4 hiders spraying at once (measure it).
- **Fun mode:** a rainbow stream of bubbles, glitter and confetti, a party-blower sound, no scorch marks, and friendly words (it "tickles" him). Same rules.

**Plug it into everything else:**
- `GUNS` entry with a `{shots}`-style blurb that reads its real numbers (add a "seconds of fire" version to `shotsText`), `ORDER`, `gunOf`.
- **Upgrade Development:** a tree item after the minigun (price around the minigun's, your call). A few upgrades:
  - a bigger tank;
  - a longer reach;
  - a hotter flame;
  - a quicker tank swap;
  - ★ a blue flame (hotter, and it looks blue).
- **The Gunsmith:** slots that make sense, as real parts with prices and trade-offs, using `FITS`, `attachmodels.js` and the look-through and turn-it-round views:
  - nozzle tips (a narrow long jet vs a wide short spray);
  - tank sizes;
  - grip;
  - finish.
- **Getting it in a round:** the armory card, the staff "give", Gun Roulette and supply drops, the in-round gun swap while hiding, ammo boxes. The `off` switch must work on it like on any gun.
- **Bots:** hider bots use it sensibly (spray only when he's within reach; back off when the tank's low). The bot Verity reacts to being burned (backs off, as when shot to pieces).
- **Missions:** one or two flamethrower missions (`engine/missions.js`, `needs: 'flamethrower'`). Damage, hits and limbs count in the stats, the results and the pay as for any gun.
- **The HUD:** hit markers by location, the kill feed icon, the fuel gauge, and keybind hints (the fire key is held).
- **Touch:** hold the fire button to spray, if the iPad work (Prompt 27) has landed.
- **The words:** Help, the guide, `howToPlay`, the README guns table, and Fun mode's words.

**Tests (targeted, per the minimal-testing rule):**
- **In-process:**
  - damage per second by location and at range;
  - it doesn't go through walls, blocks or doors;
  - the burn afterwards and no healing while burning;
  - fuel use and the tank swap;
  - ammo boxes;
  - the Falsity, Lord, Cruelty and too-hurt rules;
  - spraying during a pin and a meal;
  - objects, parcels and ghosts burning;
  - blocks unharmed;
  - the blurb's numbers;
  - buying it in the tree and fitting a part in the Gunsmith (on a temp wallet file).
- **One socket check:** spray him from the browser side over the wire.
- **A browser check on a test server:** screenshots of the stream from your own view and from another player's, starting, mid-spray, swinging and stopping, in a normal and a dark level, and in Fun mode. Also frame times with 4 sprayers and the shader-compile check.

Update the README, Help and the handoff, and say what you couldn't check.

---

## Prompt 29: ten big new Events

Suggested effort (Opus 5.5): **xhigh**, run as **three sessions**, one per batch. Start each by saying which batch, e.g. "Do batch 1 of Prompt 29". Do the batches in order: batch 1 builds the groundwork the others use.

Read `handoff/RFV-HANDOFF.md` first, including every "What changed" note at the bottom, and follow its hard rules. Then read the current Events: `engine/events.js` (the catalog: name, icon, `text` for hiders, `him` for him) and `server/games/runfromverity/events.js` (what each does).

The owner wants new Events that **change the round much more than the current ones do**: new rules and new ways to win, not just a tweak to speed or light. Pick the exact numbers yourself and say them in your report.

### Rules for every new Event
- **In the list:** added to `EVENTS` and `EVENT_ORDER`, so the host can pick it and "random" can draw it. The countdown reveals it, with clear text for hiders and for him.
- **Player counts:** each Event states the fewest players it needs. Random never draws one that doesn't fit; if the host forces one that doesn't fit, say why and fill with bots or play a normal round.
- **Winning:** say clearly how each side wins. Show the goal at the top of the screen, and show the right result and ranking at the end.
- **Everything still works** or is switched off on purpose (and says so): every level, the three floors (say what carries up, or limit the Event to floor 1), every Verity type, every gun including the flamethrower, every ability, objects, parcels, the vents, the nuke, staff actions, Fun mode.
- **Bots** play it properly on both sides.
- **Fair money:** no farming. Where an Event gives unlimited ammo or extra targets, cap the damage and knockdown pay, and follow the missions' no-farming rules.
- **Words:** Help, the guide, `howToPlay`, the README and Fun mode. Keep it school-safe. Verity is he/him.
- **Performance:** no mid-round shader compiles, and it stays smooth on a slow computer.

### Batch 1: the two the owner asked for, plus one
1. **Double Trouble.** One extra Verity: another **player** is picked from the hiders to be him too (a bot if too few). **Everyone has unlimited ammo** (still reloading). Use the existing multi-Veritys rules (shared cooldowns, a pin each). Needs 3+.
2. **The Glitch.** Pieces of **every level are glitched together into one big map**: a block of Level 0 runs into the sewers, then the poolrooms, the military complex, the mall and so on, a different mix each round.
   - Each piece keeps its own look, sounds, decorations, objects and special features (gas, flowing sewage, doors, alarms), with the level rules applying only inside that piece.
   - The seams glitch: walls flicker, textures tear, a doorway is half one level and half another.
   - A few **glitch rifts** teleport you (or him) to another rift.
   - The breakers are spread across different pieces, and the exit is in one of them.
   - Check there's always a path from every spawn to every breaker and the exit, on many random seeds.
   - This is the biggest one. Measure load time and memory, and only load the textures of the pieces that are used.
3. **Infection.** No one is out: whoever he catches **gets up as a small, weaker Verity** a few seconds later (a weak grab, less health, no special abilities). Hiders win if anyone is still themselves when time runs out, or escapes. He wins when everyone's infected. Needs 3+.

### Batch 2
4. **Don't Blink.** He can only move while **no hider is looking at him**. Unseen, he is very fast and silent. Looked at, he freezes solid and shrugs off bullets. Hiders' eyes get tired: each has to blink every so often (a short black frame, with a warning), and a team has to take turns watching. The server decides who's looking (line of sight, in view, lit enough). Works with a player Verity.
5. **Colossus.** One **giant Verity**, about three times the size, with a huge health bar that grows with the team. He smashes through walls as he walks, and can stomp. Hits to the back of his head count extra. Hiders get unlimited ammo and supply drops, and **win by bringing him down** before the level is flattened. Needs a size that doesn't clip ceilings: give him a stoop, or raise this round's ceiling.
6. **Hunting Season.** Turned upside down: **the hiders hunt him**. He's small, quick and quiet, with three lives and his tricks. He wins by surviving the clock; hiders win by taking all three lives. A sensor pings them roughly where he is every so often.
7. **The Closing Dark.** The level is **swallowed from the outside in**: a wall of void creeps inward in stages (a warning, then that ring is gone, along with anything in it). The breakers and exit move inward with it. The last stage leaves a small arena. He can't be hurt by it, but it pushes him inward too.

### Batch 3
8. **The Turncoat.** One hider is **secretly working for him**. They look like everyone else and can quietly:
   - unpower a breaker (with a delay, so it isn't obvious who);
   - mark a hider for him;
   - jam a friend's gun for a moment.

   They can't hurt anyone themselves. Hiders can **accuse** (hold a key on someone, needing half the team): right, the turncoat is revealed and stunned; wrong, the accusers are marked. Nothing in anyone else's browser data may give away who it is. Needs 4+.
9. **The Other Side.** Two copies of the level on top of each other: the normal one and a rotted mirror version. **Mirrors** around the map swap you between them (use key). He's in one side at a time and has to use mirrors too (or has a shift ability). Some breakers only exist on one side, and a block or object moved on one side shows on the other.
10. **Shrunk.** Hiders are **tiny** (a few inches), in a level that's now huge to them: they can slip through mouse holes and under furniture where he can't follow, but he hears them squeak and one stomp or swipe gets them. Breakers are big levers that need two tiny people. Their guns do little, but he can be tripped (shoot the same leg).

### Tests (targeted, per the minimal-testing rule), for the batch you're doing
- **In-process, for each Event:** its rule, both win conditions, the player-count rule, the results and pay (with a temp wallet), and a bot round that finishes.
- **The Glitch also:** paths from spawns to breakers and exit over at least 200 seeds.
- **The Turncoat also:** check what each browser is sent, so the secret doesn't leak.
- **A browser check on a test server:** screenshots of each Event from a hider's and Verity's view.

Update the README and the handoff, and say what you couldn't check (especially balance with real players).

---

# Winter update

## Prompt 30: winter season (snow, presents, a Christmas hat, music, a festive site), with a staff switch

**Effort: xhigh** (a suggestion for Opus 5.5).

> **The owner's words:** "It will be a winter update, where all levels will now have snow around them, with presents
> that can be found to get money. It also gives 1 branch in the upgrade center, with a christmas hat that can be equipped
> to the player, as a cosmetic. also, this will play christmas music, using whatever audio editor you are using for the
> music currently. Finally, The entire website will now be in festive colors, with red and green and white showing
> everywhere, with christmas decorations everywhere" and: "please make this a toggleable thing, in the staff pannel, so
> it can be toggled off once the season is over"

Read `handoff/RFV-HANDOFF.md` first (hard rules and every "What changed" note). There is a lot of uncommitted work in the
tree (eleven new Events, lag diagnostics, a flamethrower change): build on it, don't revert or rewrite it.

### The switch (build this first; everything below hangs off it)
- A "Winter season" on/off switch in the existing staff panel, **on** when first installed.
- Saved on the server so it survives a restart (file path overridable with `BULLIS_SEASON_FILE`). Staff only, checked on
  the server, and logged like other staff actions.
- The site's look and music change for everyone connected as soon as it flips, with no refresh. A round in progress keeps
  what it started with; the next round follows the switch.
- **Off means the game and site are as they are today**: no snow, presents, music, decorations, winter colours, winter
  branch or hats. Hat purchases are remembered and come back when it's switched on again.
- Shape it so another season could be added later, without building one now.

### Snow in every level
- Snow around every level, on all floors, in every Event (including pieces of The Glitch, and The Other Side, Shrunk,
  Colossus and so on): drifts along walls and in corners, snow on the floor, falling flakes, and whatever else suits each
  level. Indoor levels get it too. Each level should still look like itself.
- Looks only: no new collisions, nothing hiding items, breakers, vents, the exit, mouse holes or other objectives, no
  change to sight lines or to how anyone moves or sounds in the rules.
- Cheap: instanced or merged geometry, no mid-round shader compiles, no new lights. It must respect the lower graphics
  settings the lag diagnostics apply, and slow computers must not get noticeably slower. Measure and report the cost.

### Presents
- Wrapped presents lying around each round, found and opened with the use key, paying money, with a small celebration.
  Decide how many and how much (a nice bonus, well below what playing a round well earns). Hiders only; the server places
  and pays them. Bots don't take them.
- No farming: capped per player per round and per day, nothing for leaving early or restarting rounds. They must not
  collide with the game's existing parcels, which are a different thing, or confuse players between the two.
- Work with touch controls and the Fun-mode wording.

### The hat
- One new branch in the upgrade centre (Upgrade Development) holding a Christmas hat: bought with money (prices there
  start at $250), then equipped or taken off. Cosmetic only.
- Seen on that player's figure by everyone, and anywhere else their figure is shown (previews, the elevator, results). It
  must not change hit shapes or block their own view.
- Anything that copies a hider's look (Falsity's disguise, doppelgangers and the like) copies the hat too, so a missing
  hat never gives the copy away.
- Don't break the tree's refund or missions rules, or count the hat in a way that makes existing completion goals
  impossible when the season is off.

### Christmas music
- There are no audio files or audio editor in this project: sounds are synthesized in code with Web Audio
  (`public/js/core/sound.js` and the games' own audio). Make the music the same way.
- Use public-domain carols (such as Jingle Bells, Deck the Halls, We Wish You a Merry Christmas) in your own
  arrangements, or original tunes. No copyrighted songs.
- A few pieces that loop without a harsh seam, across the whole site. It starts after the first click or key (browser
  rule), follows the existing mute button, has its own volume or off setting for each player, stays quiet under gameplay
  sounds in a round (especially anything that tells you where Verity is), and pauses when the tab is hidden.

### A festive website
- Red, green and white across the whole site: home page, lobby and rooms, every game, menus, panels (staff panel
  included), buttons and the Run from Verity screens.
- Decorations everywhere: for example string lights, snowfall, wreaths, candy canes, holly, ornaments, a snowy edge on
  cards, all drawn with CSS or SVG made for this project.
- Text stays easy to read (good contrast), colours that carry meaning in games stay tellable apart, decorations never
  block clicks or cover game controls, work on phone and iPad sizes, and calm down for "reduced motion".

### Hard rules
- Never read, type, use, print or repeat the owner's staff key (`data/staff-key.txt`; also printed in the `npm start`
  banner). Never read or print `data/anthropic-key.txt`, `data/openai-key.txt` or `data/secret.key`.
- Don't kill or restart the owner's own server (port 3000, sometimes 80). Never `pkill -f "node server/index.js"`; stop
  your own test servers only by port, PID or task id.
- Test only against an isolated server on a free port, with BULLIS_MDNS=0 BULLIS_PORT80=0, a throwaway STAFF_KEY, and
  BULLIS_STATS_FILE, BULLIS_WALLET_FILE, BULLIS_ACCOUNTS_FILE, BULLIS_STAFF_LOG, BULLIS_BANS_FILE, BULLIS_LAG_FILE and
  BULLIS_SEASON_FILE all pointing at temp files. `data/wallets.json` is real players' money. Delete any `data/bans.json`
  tests create.
- No accounts, public tunnels, or anything sent to outside services. School-safe. Verity is he/him.
- Small, exact edits. Append notes to `handoff/RFV-HANDOFF.md` and update the README.
- Test only what you changed: in-process checks (switch on and off, presents and their limits, buying and wearing the
  hat) and a short browser look with screenshots, season on and off. No whole suites or balance sims.
- Don't commit or push with git.

### Report
In plain words: what was added, the numbers you chose, the choices you made where the owner didn't say, what you tested,
and what's unfinished.
