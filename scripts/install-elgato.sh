#!/bin/sh
# Build the plugin bundle and install it into the Elgato Stream Deck app's
# plugins directory. Stream Deck 7.1+ runs it on its bundled Node.js.
set -eu

repo="$(cd "$(dirname "$0")/.." && pwd)"
uuid="local.herdrdeck.sdPlugin"

[ "$(uname -s)" = "Darwin" ] || { echo "this script covers the Elgato app on macOS" >&2; exit 1; }

(cd "$repo" && npm install --no-audit --no-fund --silent && npm run --silent build && node scripts/make-profile.mjs >/dev/null)

target="$HOME/Library/Application Support/com.elgato.StreamDeck/Plugins/$uuid"
mkdir -p "$target"
cp -R "$repo/plugin/manifest.json" "$repo/plugin/icons" "$repo/plugin/bin" "$repo/plugin/ui" "$repo/plugin/profiles" "$target/"

echo "installed to $target"
# A running copy keeps the old code; Stream Deck relaunches a plugin that exits.
if pkill -f "$uuid/bin/plugin.mjs" 2>/dev/null; then
	echo "restarted the running plugin"
else
	echo "restart the Stream Deck app to pick it up"
fi
