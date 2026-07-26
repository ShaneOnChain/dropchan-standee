#!/usr/bin/env bash
# dropchan-standee: bundle + assemble self-contained artifact.html / test.html
set -e
cd "$(dirname "$0")"
[ -d node_modules ] || npm i --no-audit --no-fund
npx esbuild src/main.js --bundle --minify --format=iife --loader:.svg=text --outfile=dist/bundle.js --log-level=warning
mkdir -p dist
python3 - <<'PY'
page = open('src/page.html').read()
content = page.replace('/*BUNDLE*/', open('dist/bundle.js').read())
open('dist/artifact.html', 'w').write(content)  # content-only, for Artifact publishing
open('dist/test.html', 'w').write(
    '<!doctype html><html><head><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width, initial-scale=1"></head><body>'
    + content + '</body></html>')                # wrapped, for local open/screenshots
PY
echo "built dist/artifact.html + dist/test.html"
