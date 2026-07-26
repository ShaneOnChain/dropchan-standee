#!/usr/bin/env bash
# Swap in any dropchan token by number: ./scripts/fetch-token.sh 42
# Downloads the token's on-chain SVG from IPFS into src/token.svg,
# updates the placard number, and rebuilds.
set -e
cd "$(dirname "$0")/.."

N="$1"
if [[ -z "$N" ]]; then echo "usage: ./scripts/fetch-token.sh <token number>"; exit 1; fi

# The whole collection shares one IPFS image directory: <cid>/<n>.svg
CID="bafybeigesgb5dft45uuazbz56k6cr7aps6bgbedkjbbopfmseb5rcj7cyy"
URL="https://ipfs.io/ipfs/$CID/$N.svg"

echo "fetching dropchan #$N ..."
curl -sf --max-time 30 "$URL" -o src/token.svg || { echo "fetch failed: $URL"; exit 1; }
grep -q "<svg" src/token.svg || { echo "got a non-SVG response — token may not exist"; exit 1; }

# update the placard number
perl -pi -e "s|<span class=\"num\">#\d+</span>|<span class=\"num\">#$N</span>|" src/page.html

./build.sh
echo "done — open dist/test.html (dropchan #$N)"
