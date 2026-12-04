#!/bin/bash
# Bullis Games launcher: what the Dock app runs.
#
#  - The site isn't running: starts it like `npm run share` (the site + the internet link) in a Terminal window,
#    waits for it, then opens the local site and the internet link in the browser.
#  - It's already running: doesn't start a second copy, just opens the two links.
#
# The internet link comes from the server itself (GET /api/network), so it's the real one, never a guess.
#
# Settings (for testing; the app uses the defaults):
#   BULLIS_LAUNCH_PORT      port to check/use (default 3000)
#   BULLIS_LAUNCH_CMD       command that starts the site (default "npm run share"), run in the project folder
#   BULLIS_LAUNCH_TERMINAL  1 = run that command in a Terminal window (default); 0 = in the background, output to
#                           BULLIS_LAUNCH_SERVER_LOG (for tests only: you can't Ctrl+C it)
#   BULLIS_LAUNCH_OPEN      command that opens a link (default "open")
#   BULLIS_LAUNCH_NOTIFY    0 = no notifications (default 1)
#   BULLIS_LAUNCH_WAIT      seconds to wait for the site to come up (default 90)
#   BULLIS_LAUNCH_TUNNEL_WAIT  seconds to wait for the internet link (default 45)

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${BULLIS_LAUNCH_PORT:-3000}"
CMD="${BULLIS_LAUNCH_CMD:-npm run share}"
IN_TERMINAL="${BULLIS_LAUNCH_TERMINAL:-1}"
OPEN="${BULLIS_LAUNCH_OPEN:-open}"
NOTIFY="${BULLIS_LAUNCH_NOTIFY:-1}"
WAIT="${BULLIS_LAUNCH_WAIT:-90}"
TUNNEL_WAIT="${BULLIS_LAUNCH_TUNNEL_WAIT:-45}"
LOCAL="http://localhost:$PORT"
LOCK="${TMPDIR:-/tmp}/bullis-launcher-$PORT.lock"

log() { echo "[$(date '+%H:%M:%S')] $*"; }

notify() {
  log "notify: $1"
  [ "$NOTIFY" = "1" ] || return 0
  /usr/bin/osascript -e 'on run argv' -e 'display notification (item 1 of argv) with title "Bullis Games"' -e 'end run' "$1" >/dev/null 2>&1
}

# Is the Bullis Games server answering on this port?
up() { /usr/bin/curl -fsS --max-time 2 "$LOCAL/api/health" 2>/dev/null | grep -q '"ok":true'; }

# Is anything at all listening on this port (e.g. the server, still starting)?
listening() { /usr/sbin/lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; }

# One field of /api/network ("" when it's null or missing)
network() { /usr/bin/curl -fsS --max-time 2 "$LOCAL/api/network" 2>/dev/null; }
field() { printf '%s' "$1" | /usr/bin/sed -n "s/.*\"$2\":\"\([^\"]*\)\".*/\1/p"; }

start_site() {
  local q; printf -v q '%q' "$ROOT"
  local line="cd $q && $CMD"
  if [ "$IN_TERMINAL" = "1" ]; then
    log "starting in Terminal: $CMD"
    /usr/bin/osascript - "$line" <<'APPLESCRIPT'
on run argv
  set cmd to item 1 of argv
  set wasRunning to application "Terminal" is running
  tell application "Terminal"
    if wasRunning then
      do script cmd
    else
      -- Terminal opens a window of its own when it starts: use that one rather than a second
      launch
      repeat 50 times
        if (count of windows) > 0 then exit repeat
        delay 0.1
      end repeat
      if (count of windows) > 0 then
        do script cmd in window 1
      else
        do script cmd
      end if
    end if
    activate
  end tell
end run
APPLESCRIPT
  else
    log "starting in the background: $CMD"
    (cd "$ROOT" && nohup /bin/bash -c "$CMD" >>"${BULLIS_LAUNCH_SERVER_LOG:-/dev/null}" 2>&1 &)
  fi
}

# --- is it running already? ---
started=0
if up; then
  log "already running on port $PORT"
elif listening || { [ -d "$LOCK" ] && [ -n "$(/usr/bin/find "$LOCK" -maxdepth 0 -mmin -2 2>/dev/null)" ]; }; then
  # Something's on the port but not answering yet, or another click just started it: wait for that one.
  log "starting already (port in use or another click just started it); waiting"
else
  rm -rf "$LOCK"; mkdir "$LOCK" 2>/dev/null
  start_site || { rm -rf "$LOCK"; notify "Couldn't open Terminal to start the site."; exit 1; }
  started=1
fi

# --- wait for the site ---
for ((i = 0; i < WAIT * 2; i++)); do up && break; sleep 0.5; done
if ! up; then
  rm -rf "$LOCK"
  if [ "$started" = "1" ]; then notify "The site didn't start. Check the Terminal window for the error."
  else notify "Something else is using port $PORT and isn't answering like the site, so the launcher left it alone."; fi
  exit 1
fi
rm -rf "$LOCK"
log "site is up at $LOCAL"

# --- wait for the internet link while it's starting ---
url=""; state=""
for ((i = 0; i < TUNNEL_WAIT * 2; i++)); do
  net="$(network)"
  state="$(field "$net" tunnelState)"
  url="$(field "$net" publicOrigin)"
  [ "$state" = "starting" ] || break
  sleep 0.5
done
log "internet link: state=${state:-unknown} url=${url:-none}"

"$OPEN" "$LOCAL"
if [ -n "$url" ]; then
  "$OPEN" "$url"
elif [ -z "$state" ]; then
  notify "Opened the site. To get the internet link too, restart the site once (Ctrl+C, then npm run share) so it has the launcher's update."
elif [ "$state" = "off" ]; then
  notify "Opened the site. Its internet link is off: start it from the staff panel, or restart with npm run share."
elif [ "$state" = "starting" ]; then
  notify "Opened the site. The internet link is still starting: it'll show in the Terminal window and the Invite dialog."
else
  notify "Opened the site, but the internet link didn't start. The Terminal window says why."
fi
[ "$started" = "1" ] && log "started the site" || true
exit 0
