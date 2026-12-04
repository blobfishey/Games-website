#!/bin/bash
# Builds launcher/Bullis Games.app (an AppleScript app that runs launch.sh), with its icon.
# Uses only tools that come with macOS: osacompile, osascript, sips, iconutil, codesign.
#   bash launcher/build.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
APP="$HERE/Bullis Games.app"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# The app looks for launch.sh next to itself first (so the project can move), then at this absolute path (so the
# app can be moved out of the project, e.g. to Applications).
cat >"$WORK/app.applescript" <<APPLESCRIPT
on run
	set here to POSIX path of (path to me)
	set candidates to {here & "../launch.sh", "$HERE/launch.sh"}
	repeat with s in candidates
		try
			do shell script "test -f " & quoted form of (s as text)
			do shell script "mkdir -p ~/Library/Logs; /bin/bash " & quoted form of (s as text) & " >> ~/Library/Logs/BullisGamesLauncher.log 2>&1 &"
			return
		end try
	end repeat
	display alert "Bullis Games launcher" message "Couldn't find launch.sh. Keep the app in the project's launcher folder (or rebuild it with: bash launcher/build.sh)."
end run
APPLESCRIPT

rm -rf "$APP"
/usr/bin/osacompile -o "$APP" "$WORK/app.applescript"

# icon
/usr/bin/osascript -l JavaScript "$HERE/make-icon.js" "$WORK/icon.png" >/dev/null
mkdir "$WORK/icon.iconset"
for s in 16 32 128 256 512; do
  /usr/bin/sips -z $s $s "$WORK/icon.png" --out "$WORK/icon.iconset/icon_${s}x${s}.png" >/dev/null
  /usr/bin/sips -z $((s * 2)) $((s * 2)) "$WORK/icon.png" --out "$WORK/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
/usr/bin/iconutil -c icns "$WORK/icon.iconset" -o "$APP/Contents/Resources/applet.icns"
cp "$WORK/icon.png" "$HERE/icon.png"
rm -f "$APP/Contents/Resources/Assets.car" # (newer osacompile ships its icon here too; drop it so ours shows)
/usr/libexec/PlistBuddy -c "Delete :CFBundleIconName" "$APP/Contents/Info.plist" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier games.bullis.launcher" "$APP/Contents/Info.plist" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string games.bullis.launcher" "$APP/Contents/Info.plist"

# changing the bundle breaks osacompile's signature: sign it again (ad hoc, this Mac only)
/usr/bin/codesign --force --deep --sign - "$APP" >/dev/null 2>&1
touch "$APP"
echo "Built $APP"
