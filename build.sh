#!/usr/bin/env bash
# dropchan-standee: bundle + assemble self-contained artifact.html / test.html
# Requires Node 18+ only.
set -e
cd "$(dirname "$0")"
[ -d node_modules ] || npm i --no-audit --no-fund
mkdir -p dist
npx esbuild src/main.js --bundle --minify --format=iife --loader:.svg=text --outfile=dist/bundle.js --log-level=warning
node -e '
const fs = require("fs");
const page = fs.readFileSync("src/page.html", "utf8");
const bundle = fs.readFileSync("dist/bundle.js", "utf8");
const content = page.replace("/*BUNDLE*/", () => bundle); // function form: no $-pattern substitution
fs.writeFileSync("dist/artifact.html", content);          // content-only, for publishing pipelines
fs.writeFileSync("dist/test.html",
  "<!doctype html><html><head><meta charset=\"utf-8\">" +
  "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"></head><body>" +
  content + "</body></html>");                             // wrapped, open this one locally
'
echo "built dist/artifact.html + dist/test.html"
