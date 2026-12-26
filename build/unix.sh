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
# These FFmpeg builds have no Whisper inside, so whisper.cpp is built and shipped next to them.
# No CPU-specific instructions and no OpenMP, so the program runs on other people's machines.
git clone -q --depth 1 --branch v1.9.6 https://github.com/ggml-org/whisper.cpp "$tmp/whisper"
extra=""; [ "$target" = mac ] && extra="-DGGML_METAL_EMBED_LIBRARY=ON"
cmake -S "$tmp/whisper" -B "$tmp/whisper/build" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
  -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF $extra >/dev/null
cmake --build "$tmp/whisper/build" -j 4 --target whisper-cli >/dev/null
cp "$tmp/whisper/build/bin/whisper-cli" "$app/whisper-cli"
chmod +x "$app/sixcut-engine" "$app/ffmpeg" "$app/ffprobe" "$app/whisper-cli"
"$app/ffmpeg" -hide_banner -version | head -1
"$app/ffmpeg" -hide_banner -filters | grep -q " subtitles " || { echo "This FFmpeg cannot burn in captions (no subtitles filter)."; exit 1; }

cat > "$app/THIRD-PARTY.txt" <<NOTE
Sixcut includes these programs, unchanged:

FFmpeg (ffmpeg, ffprobe), licensed under the GNU General Public License version 3.
Source code: https://ffmpeg.org/download.html . $source_note

Node.js $(node --version) (sixcut-engine), MIT licence. Source code: https://nodejs.org

whisper.cpp v1.9.6 (whisper-cli), MIT licence. Source code: https://github.com/ggml-org/whisper.cpp
NOTE

# The launcher: start the engine if it is not running, then show Sixcut in its own window.
launcher() { cat <<'LAUNCH'
#!/bin/sh
here="$(cd "$(dirname "$0")" && pwd)"
APP_DIR_LINE
url="http://localhost:4780"
# Asked with the bundled engine itself, so nothing else (curl) has to be installed.
alive() { "$app/sixcut-engine" -e "fetch('$url/api/ping').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"; }
if ! alive; then
  mkdir -p "$SIXCUT_DATA"
  cd "$app"
  # The engine keeps its own log file in the data folder.
  SIXCUT_DATA="$SIXCUT_DATA" FFMPEG_PATH="$app/ffmpeg" FFPROBE_PATH="$app/ffprobe" WHISPER_CLI="$app/whisper-cli" SIXCUT_NO_OPEN=1 \
    nohup "$app/sixcut-engine" server.mjs >/dev/null 2>&1 &
  i=0; while [ $i -lt 60 ] && ! alive; do sleep 0.25; i=$((i+1)); done
fi
# The key the engine wrote for this user; the window needs it once.
url="$url/?k=$(cat "$SIXCUT_DATA/session" 2>/dev/null)"
OPEN_LINES
LAUNCH
}

if [ "$target" = mac ]; then
  launcher | sed -e 's|APP_DIR_LINE|app="$here/../Resources/app"; SIXCUT_DATA="$HOME/Library/Application Support/Sixcut"|' \
    -e 's|OPEN_LINES|for b in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"; do if [ -x "$b" ]; then "$b" --app="$url" >/dev/null 2>\&1 \& exit 0; fi; done; open "$url"|' \
    > "$dist/Sixcut.app/Contents/MacOS/Sixcut"
  chmod +x "$dist/Sixcut.app/Contents/MacOS/Sixcut"
  cat > "$dist/Sixcut.app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Sixcut</string>
  <key>CFBundleIdentifier</key><string>app.sixcut.desktop</string>
  <key>CFBundleExecutable</key><string>Sixcut</string>
  <key>CFBundleIconFile</key><string>Sixcut</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSUIElement</key><true/>
</dict></plist>
PLIST
  # App icon: the brand mark, built into an .icns with the tools every Mac has.
  iconset="$tmp/Sixcut.iconset"; mkdir -p "$iconset"
  for size in 16 32 128 256 512; do
    sips -z $size $size "$root/brand/icon-1024.png" --out "$iconset/icon_${size}x${size}.png" >/dev/null
    sips -z $((size * 2)) $((size * 2)) "$root/brand/icon-1024.png" --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
  done
  iconutil -c icns "$iconset" -o "$dist/Sixcut.app/Contents/Resources/Sixcut.icns"
  # Not signed with an Apple Developer ID. An ad-hoc signature lets it run on Apple silicon
  # once the user has allowed it in System Settings.
  codesign --force --deep --sign - "$dist/Sixcut.app"
  out="$dist/Sixcut-$version-mac-arm64.zip"
  ditto -c -k --keepParent "$dist/Sixcut.app" "$out"
else
  cp "$root/brand/icon-1024.png" "$app/sixcut.png"
  launcher | sed -e 's|APP_DIR_LINE|app="$here"; SIXCUT_DATA="${XDG_DATA_HOME:-$HOME/.local/share}/Sixcut"|' \
    -e 's|OPEN_LINES|for b in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge; do if command -v "$b" >/dev/null 2>\&1; then "$b" --app="$url" >/dev/null 2>\&1 \& exit 0; fi; done; xdg-open "$url"|' \
    > "$app/sixcut"
  chmod +x "$app/sixcut"
  out="$dist/Sixcut-$version-linux-x64.tar.gz"
  tar -czf "$out" -C "$dist" Sixcut
fi

# Prove the bundle starts and answers before it is published.
if [ "$target" = mac ]; then run="$dist/Sixcut.app/Contents/Resources/app"; else run="$app"; fi
( cd "$run" && SIXCUT_DATA="$tmp/data" SIXCUT_NO_OPEN=1 PORT=4799 FFMPEG_PATH="$run/ffmpeg" FFPROBE_PATH="$run/ffprobe" ./sixcut-engine server.mjs >"$tmp/run.log" 2>&1 & echo $! > "$tmp/pid" )
ok=0; for i in $(seq 1 40); do if curl -sf -o /dev/null http://localhost:4799/api/ping; then ok=1; break; fi; sleep 0.25; done
kill "$(cat "$tmp/pid")" 2>/dev/null || true
if [ "$ok" != 1 ]; then echo "The bundled app did not start:"; cat "$tmp/run.log"; exit 1; fi
echo "Smoke test passed: the bundled engine started and answered."

# Prove captions work: synthesize a spoken sentence and transcribe it with what was bundled.
line="Welcome back. This week I plan my video content in one hour."
if [ "$target" = mac ]; then say -o "$tmp/speech.aiff" "$line"; speech="$tmp/speech.aiff"
else espeak-ng -w "$tmp/speech.wav" "$line"; speech="$tmp/speech.wav"; fi
WHISPER_CLI="$run/whisper-cli" FFMPEG_PATH="$run/ffmpeg" FFPROBE_PATH="$run/ffprobe" "$run/sixcut-engine" "$root/build/caption-check.mjs" "$speech"
ls -lh "$out"
echo "asset=$out" >> "${GITHUB_OUTPUT:-/dev/null}"
