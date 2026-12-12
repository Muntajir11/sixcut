#!/usr/bin/env bash
# Builds the Sixcut download for macOS or Linux, with Node.js and FFmpeg inside.
#   build/unix.sh mac    -> dist/Sixcut-<version>-mac-arm64.zip   (Sixcut.app, Apple silicon)
#   build/unix.sh linux  -> dist/Sixcut-<version>-linux-x64.tar.gz
# Run on the platform it builds for; .github/workflows/release.yml does this on GitHub.
set -euo pipefail
target="$1"
root="$(cd "$(dirname "$0")/.." && pwd)"
version="$(node -p "require('$root/package.json').version")"
dist="$root/dist"
rm -rf "$dist" && mkdir -p "$dist"

if [ "$target" = mac ]; then
  app="$dist/Sixcut.app/Contents/Resources/app"
  mkdir -p "$app" "$dist/Sixcut.app/Contents/MacOS"
else
  app="$dist/Sixcut"
  mkdir -p "$app"
fi

# Only what is listed here is shipped. Never the data folder, .env or the private folder.
for item in server.mjs package.json LICENSE README.md src public docs node_modules oauth-client.json; do
  [ -e "$root/$item" ] && cp -R "$root/$item" "$app/"
done
cp "$(command -v node)" "$app/sixcut-engine"

tmp="$(mktemp -d)"
if [ "$target" = mac ]; then
  for tool in ffmpeg ffprobe; do
    curl -fsSL -o "$tmp/$tool.zip" "https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/snapshot/$tool.zip"
    unzip -q -o "$tmp/$tool.zip" -d "$tmp"
    cp "$tmp/$tool" "$app/$tool"
  done
  source_note="macOS build by Martin Riedl: https://ffmpeg.martin-riedl.de"
else
  curl -fsSL -o "$tmp/ffmpeg.tar.xz" "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz"
  tar -xJf "$tmp/ffmpeg.tar.xz" -C "$tmp"
  cp "$tmp"/ffmpeg-*/bin/ffmpeg "$tmp"/ffmpeg-*/bin/ffprobe "$app/"
  source_note="Linux build by BtbN: https://github.com/BtbN/FFmpeg-Builds"
fi
chmod +x "$app/sixcut-engine" "$app/ffmpeg" "$app/ffprobe"
"$app/ffmpeg" -hide_banner -version | head -1
"$app/ffmpeg" -hide_banner -filters | grep -q ' whisper ' && echo "Captions: available (FFmpeg has Whisper)" || echo "Captions: NOT available in this FFmpeg build"

cat > "$app/THIRD-PARTY.txt" <<NOTE
Sixcut includes these programs, unchanged:

FFmpeg (ffmpeg, ffprobe), licensed under the GNU General Public License version 3.
Source code: https://ffmpeg.org/download.html . $source_note

Node.js $(node --version) (sixcut-engine), MIT licence. Source code: https://nodejs.org
NOTE

# The launcher: start the engine if it is not running, then show Sixcut in its own window.
launcher() { cat <<'LAUNCH'
#!/bin/sh
here="$(cd "$(dirname "$0")" && pwd)"
APP_DIR_LINE
url="http://localhost:4780"
if ! curl -s -o /dev/null "$url/api/state"; then
  mkdir -p "$SIXCUT_DATA"
  cd "$app"
  SIXCUT_DATA="$SIXCUT_DATA" FFMPEG_PATH="$app/ffmpeg" FFPROBE_PATH="$app/ffprobe" SIXCUT_NO_OPEN=1 \
    nohup "$app/sixcut-engine" server.mjs >"$SIXCUT_DATA/sixcut.log" 2>&1 &
  i=0; while [ $i -lt 60 ] && ! curl -s -o /dev/null "$url/api/state"; do sleep 0.25; i=$((i+1)); done
fi
OPEN_LINES
LAUNCH
}

if [ "$target" = mac ]; then
  launcher | sed -e 's|APP_DIR_LINE|app="$here/../Resources/app"; SIXCUT_DATA="$HOME/Library/Application Support/Sixcut"|' \
    -e 's|OPEN_LINES|for b in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"; do if [ -x "$b" ]; then "$b" --app="$url" --user-data-dir="$SIXCUT_DATA/window" --no-first-run --no-default-browser-check >/dev/null 2>\&1 \& exit 0; fi; done; open "$url"|' \
    > "$dist/Sixcut.app/Contents/MacOS/Sixcut"
  chmod +x "$dist/Sixcut.app/Contents/MacOS/Sixcut"
  cat > "$dist/Sixcut.app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Sixcut</string>
  <key>CFBundleIdentifier</key><string>app.sixcut.desktop</string>
  <key>CFBundleExecutable</key><string>Sixcut</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSUIElement</key><true/>
</dict></plist>
PLIST
  # Not signed with an Apple Developer ID. An ad-hoc signature lets it run on Apple silicon
  # once the user has allowed it in System Settings.
  codesign --force --deep --sign - "$dist/Sixcut.app"
  out="$dist/Sixcut-$version-mac-arm64.zip"
  ditto -c -k --keepParent "$dist/Sixcut.app" "$out"
else
  launcher | sed -e 's|APP_DIR_LINE|app="$here"; SIXCUT_DATA="${XDG_DATA_HOME:-$HOME/.local/share}/Sixcut"|' \
    -e 's|OPEN_LINES|for b in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge; do if command -v "$b" >/dev/null 2>\&1; then "$b" --app="$url" --user-data-dir="$SIXCUT_DATA/window" --no-first-run --no-default-browser-check >/dev/null 2>\&1 \& exit 0; fi; done; xdg-open "$url"|' \
    > "$app/sixcut"
  chmod +x "$app/sixcut"
  out="$dist/Sixcut-$version-linux-x64.tar.gz"
  tar -czf "$out" -C "$dist" Sixcut
fi

# Prove the bundle starts and answers before it is published.
if [ "$target" = mac ]; then run="$dist/Sixcut.app/Contents/Resources/app"; else run="$app"; fi
( cd "$run" && SIXCUT_DATA="$tmp/data" SIXCUT_NO_OPEN=1 PORT=4799 FFMPEG_PATH="$run/ffmpeg" FFPROBE_PATH="$run/ffprobe" ./sixcut-engine server.mjs >"$tmp/run.log" 2>&1 & echo $! > "$tmp/pid" )
ok=0; for i in $(seq 1 40); do if curl -s -o /dev/null http://localhost:4799/api/state; then ok=1; break; fi; sleep 0.25; done
kill "$(cat "$tmp/pid")" 2>/dev/null || true
if [ "$ok" != 1 ]; then echo "The bundled app did not start:"; cat "$tmp/run.log"; exit 1; fi
echo "Smoke test passed: the bundled engine started and answered."
ls -lh "$out"
echo "asset=$out" >> "${GITHUB_OUTPUT:-/dev/null}"
