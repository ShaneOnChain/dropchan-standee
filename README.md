# dropchan standee

Turn any [dropchan](https://xrp.cafe/collection/dropchan) NFT into a 3D layered acrylic standee in your browser.

![dropchan #297 as a layered acrylic standee](docs/main.png)

dropchan ships its art on-chain as **layered SVG** — hair, eyes, mouth, cloth, each a named group. Almost every PFP collection flattens to a PNG; dropchan shipped a rig. This project extrudes each layer into a physical acrylic sheet, spaces them in depth, and stands the result on a lamp-lit shelf. She spins. She blinks. Hit **exploded view** and the sheets fan apart.

| Exploded | Blinking |
|---|---|
| ![exploded view](docs/exploded.png) | ![mid-blink](docs/blink.png) |

## Why this exists

The [dropchan rich list](https://9913b505.xrplclaw.com/site/dropchan/) was built and deployed by an AI agent on [XRPLClaw](https://xrplclaw.com) from a single prompt, for about $1.50. This standee is the follow-on: a demo of how far you can take a collection's on-chain art once an agent can read the ledger and ship code for you. Clone it, point it at your token, build something weirder.

## Quickstart

```bash
git clone https://github.com/ShaneOnChain/dropchan-standee
cd dropchan-standee
./build.sh          # Node 18+ only — installs deps, bundles everything into one HTML file
open dist/test.html # or: npm start → http://localhost:8297/test.html
```

No server required — the build is a single self-contained HTML file (three.js inlined, SVG inlined). It also runs from `file://`.

## Use your own dropchan

Type a token number into the **view #** box on the page, or link straight to one:

```
?token=1145
```

The SVG is fetched from IPFS at runtime (three gateway fallbacks). If a token's art
doesn't survive extrusion (a few rares won't), the current standee stays put and you
get a small error instead.

To change the *baked-in default* (the token that renders before any fetch, and the
only one available offline):

```bash
./scripts/fetch-token.sh 42   # fetches #42's SVG from IPFS, rebuilds
```

Default token is #7502.

## Controls and URL params

- Drag to spin, scroll to zoom. Hover a sheet chip to pop that layer forward.
- `?token=<n>` load any token &middot; `?basev=glass|frost|onyx|deep|bright` base material &middot; `?bloomv=ramp|strong|off` glow
- `?explode=1` start exploded · `?spin=0` disable autorotate · `?az=<deg>&d=<dist>` camera angle/distance · `?fade=0` skip the intro fade (use this for headless screenshots — they otherwise capture mid-fade) · `?gl=1` show the GL renderer

## How it works

1. Parse the token's SVG and split it at the top-level groups (`hair_bottom`, `body`, `cloth_main`, `eye`, `nose`, `mouth`, `hair_top`, `cloth_top` — the `bg` layer becomes room theming instead of a sheet).
2. Extrude every path with three.js `SVGLoader` + `ExtrudeGeometry`; tiny per-path z-offsets preserve paint order inside a sheet.
3. Space the sheets along z like a real layered acrylic standee, drop them into a clear base on a walnut shelf, light with one warm key + indigo rim pulled from the art's own background color.
4. The blink is a scale squash on the `eye` group's pivot. The exploded view just multiplies the sheet gap.

## Known limitations

- A handful of rare tokens in the collection use different art structures and may parse oddly or not at all. Unhandled for now — PRs welcome.
- Fun fact: dropchan mints have the `lsfMutable` flag set, so the issuer can rewrite a token's art on-chain via `NFTokenModify`. If your standee changes outfits one day, that's why. (A build that listens for it and transforms live is the obvious next step.)

## Credits

- Artwork: the dropchan collection creators — this is a fan project; the sample SVG is included as a demo asset only (see LICENSE).
- Built with AI. Want an agent that can read the XRPL and ship things like this for you? [xrplclaw.com](https://xrplclaw.com).

Code is MIT.
