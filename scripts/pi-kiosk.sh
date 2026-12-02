#!/usr/bin/env bash
# Launch Chassis Lab full-screen on a Raspberry Pi 5 with GPU acceleration.
# Usage: ./scripts/pi-kiosk.sh [url]     (default http://localhost:8080)
set -euo pipefail
URL="${1:-http://localhost:${CHASSIS_PORT:-8080}}"

# Wait for the container's health endpoint (up to ~60 s after boot).
for _ in $(seq 1 30); do
  curl -fsS "${URL%/}/healthz" >/dev/null 2>&1 && break
  sleep 2
done

BROWSER="$(command -v chromium || command -v chromium-browser)"
exec "$BROWSER" \
  --kiosk --noerrdialogs --disable-infobars --no-first-run \
  --ignore-gpu-blocklist --enable-gpu-rasterization --enable-zero-copy \
  --disable-features=Translate \
  --check-for-update-interval=31536000 \
  "$URL"
