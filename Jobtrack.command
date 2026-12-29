#!/bin/zsh -l
# Double-click to open Jobtrack in a browser. Close this window to stop it.
# The Mac app (mac/Jobtrack.swift) runs this too. It sets JOBTRACK_APP to this folder and opens its own window.
cd "${JOBTRACK_APP:-${0:A:h}}" || exit 1
port="${JOBTRACK_PORT:-4317}"
url="http://127.0.0.1:$port"
# Set JOBTRACK_BROWSER in .env.local to bring that browser forward instead of opening a new tab.
[[ -f .env.local ]] && source ./.env.local
show() {
  [[ -n "$JOBTRACK_APP" ]] && return
  if [[ -n "$JOBTRACK_BROWSER" ]]; then open -a "$JOBTRACK_BROWSER"; else open "$url"; fi
}
if curl -s -o /dev/null "$url"; then
  show
  exit 0
fi
if [[ -n "$JOBTRACK_APP" ]]; then
  # The app holds the other end of this input. It closes when the app does, even in a crash, and that stops everything here.
  exec 3<&0 </dev/null
  (cat <&3 >/dev/null; kill 0) &
fi
if [[ ! -d node_modules ]]; then npm install || exit 1; fi
if [[ ! -f .next/BUILD_ID || -n "$(find app components lib proxy.ts package.json next.config.ts -newer .next/BUILD_ID -print -quit)" ]]; then
  echo "Getting Jobtrack ready. This takes a minute the first time."
  npm run build || exit 1
fi
if [[ -z "$JOBTRACK_APP" ]]; then
  (until curl -s -o /dev/null "$url"; do sleep 0.3; done; show) &
  echo "Jobtrack is running. Close this window to stop it."
fi
npm start -- -p "$port"
