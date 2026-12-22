#!/bin/zsh -l
# Double-click to open Jobtrack. Close this window to stop it.
cd "${0:A:h}" || exit 1
url="http://127.0.0.1:4317"
# Set JOBTRACK_BROWSER in .env.local to bring that browser forward instead of opening a new tab.
[[ -f .env.local ]] && source ./.env.local
show() { if [[ -n "$JOBTRACK_BROWSER" ]]; then open -a "$JOBTRACK_BROWSER"; else open "$url"; fi }
if curl -s -o /dev/null "$url"; then
  show
  exit 0
fi
if [[ ! -d node_modules ]]; then npm install || exit 1; fi
if [[ ! -f .next/BUILD_ID || -n "$(find app components lib proxy.ts package.json next.config.ts -newer .next/BUILD_ID -print -quit)" ]]; then
  echo "Getting Jobtrack ready. This takes a minute the first time."
  npm run build || exit 1
fi
(until curl -s -o /dev/null "$url"; do sleep 0.3; done; show) &
echo "Jobtrack is running. Close this window to stop it."
npm start
