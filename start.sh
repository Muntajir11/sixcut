#!/bin/sh
# Sixcut launcher for macOS and Linux.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Sixcut needs Node.js 22 or newer: https://nodejs.org"; exit 1; }
command -v ffmpeg >/dev/null || { echo "Sixcut needs FFmpeg 8 or newer (macOS: brew install ffmpeg)"; exit 1; }
exec node server.mjs
