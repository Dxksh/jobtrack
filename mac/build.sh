#!/bin/zsh
# Builds the Mac app and puts it in ~/Applications, or in the folder given. Needs Xcode or its command line tools.
# The app runs Jobtrack from this folder, so build it again if the folder moves or Jobtrack.command changes.
set -e
mac="${0:A:h}"
to="${1:-$HOME/Applications}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
app="$work/Jobtrack.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$to"
xcrun swiftc -O "$mac/Jobtrack.swift" -o "$app/Contents/MacOS/Jobtrack"
cp "$mac/Jobtrack.icns" "$mac/../Jobtrack.command" "$app/Contents/Resources/"
cp "$mac/Info.plist" "$app/Contents/"
plutil -insert JobtrackFolder -string "${mac:h}" "$app/Contents/Info.plist"
codesign --force --sign - "$app"
rm -rf "$to/Jobtrack.app"
mv "$app" "$to/"
echo "Jobtrack is in $to."
