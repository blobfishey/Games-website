# Bullis Games launcher (Dock app)

**Bullis Games.app** starts the site with one click from the Dock.

- **The site isn't running:** it opens a Terminal window running `npm run share` (the site plus the internet
  link), waits for it to come up, then opens the local site (`http://localhost:3000`) and the internet link in your
  browser. Stop the site the usual way: **Ctrl+C** in that Terminal window.
- **The site is already running:** it doesn't start a second copy. It just opens the two links. If the site was
  started with plain `npm start` (no internet link), it opens the local site and a notification says the link is off.
  You can turn the link on from the staff panel.

The internet link comes from the running server (`/api/network`), so it's always the current one. It's never a
guess, even when the link changes on every start.

## Put it in the Dock

1. In Finder, open the project's `launcher` folder.
2. Drag **Bullis Games.app** onto the Dock (to the left of the divider). Keep the app in this folder; the Dock icon is
   just a shortcut to it.
3. The first time you click it, macOS asks if **Bullis Games** may control **Terminal**. Click **OK** (that's how it
   opens the Terminal window). If you clicked Don't Allow, turn it back on in System Settings → Privacy & Security →
   Automation → Bullis Games → Terminal.

If macOS says it can't open the app because it's from an unidentified developer, right-click it → **Open** once.

## If something goes wrong

- A notification explains most problems (the site didn't start, the link didn't start, another app is on port 3000).
- The Terminal window shows the site's own messages, including why the internet link didn't start.
- The launcher writes a log of what it did to `~/Library/Logs/BullisGamesLauncher.log` (only its own steps, not the
  site's output).

## Files

| File | What it is |
|---|---|
| `Bullis Games.app` | The Dock app (an AppleScript app that runs `launch.sh`) |
| `launch.sh` | Does the work: checks, starts, waits, opens the links |
| `run.js`, `git.js` | What `npm start` and `npm run share` run (on Windows too): the server, plus push updates (project README) |
| `build.sh` | Rebuilds the app and its icon: `bash launcher/build.sh` (only macOS's own tools) |
| `make-icon.js` | Draws the icon (`icon.png`) |

If you move the whole project folder, the app still works (it looks for `launch.sh` next to itself). If you move only
the app somewhere else, it falls back to the folder it was built in. Run `bash launcher/build.sh` again if that moves.
