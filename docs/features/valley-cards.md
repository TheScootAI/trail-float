# Valley meadow cards (2026-12-01)

The owner showed the Valley plant catalog (https://valley.kogus.dev/catalog/: 28 British meadow
species, two generated individuals each, made with the generator "Kusabana") and said "sure" to baking
them into cheap cards so the meadows get more varied, realistic flowers and grasses at the same or
lower GPU cost. After the prototype: "The new plants look great", "and do what you want with the plants".

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: more varied, realistic meadow flowers at the same or lower GPU cost; after the prototype "The new plants look great" and "and do what you want with the plants".
- **The licence**: no written grant found; using them is the owner's call (in this doc).
- **The 20 to 30% share**: reason not recorded beyond the screenshots' verdict in this doc.

## Licence: no written grant found; the owner's call

- No licence, copyright or credit text on the catalog page, the home page or in the site's script
  bundle; `/license`, `/LICENSE`, `/LICENSE.txt`, `/LICENSE.md`, `/credits/`, `/about/`, `/humans.txt`
  all 404. The catalog's only outside links (29) are botanical references (infoflora.ch per species,
  gobotany.nativeplanttrust.org for knapweed, brc.ac.uk for the Ellenberg values): no GitHub or other
  repository link. No `@license`, `Copyright` or `SPDX` comment in the script bundle. The apex domain
  `kogus.dev` could not be checked (this container's proxy refuses it).
- The GLBs' `asset` block is only `{ version: '2.0', generator: 'kusabana' }`: no `copyright`, no extras.
- `robots.txt` is Cloudflare's content-signals preamble with no signal set (neither grants nor restricts).
- The only hint is the catalog's note (Japanese): "草花は各参照種の形態をもとに、Kusabanaで種ごとに2個体を
  生成しています。全草像と花・穂の拡大像は、配布する立体から描画したものです。" = "Each species' two
  individuals were generated with Kusabana from the reference species' morphology. The whole-plant and
  close-up images are rendered from the 3D models we distribute." Saying the models are "distributed"
  (配布する) is **not a licence**.
- So no written licence was found. The owner knows the author, is in touch with him (and waiting on
  his trees) and decided to use the plants: "and do what you want with the plants". The README's
  credits say exactly that. The raw GLBs were never committed (download them again to rebake).

## Method

`tools/bake_valley_cards.mjs <dir of <name>-1.glb> public/assets [--tiles DIR]` (download with
`curl https://valley.kogus.dev/flora/<name>-1.glb`, into a scratch folder, never the repo):

- Headless Chromium + three.js from `node_modules` (a tiny local server, GLTFLoader). Only the full
  mesh is drawn (MSFT_lod's "LOD 1" is not in the scene). The material is replaced by a Lambert on the
  "Pigment" texture under mostly ambient light: albedo with soft form shading, since the card is lit
  again in the game.
- A tile is a **clump** of 2 to 7 copies of the plant (turned, on a flattened sunflower spiral,
  shrinking a little outward): one true-to-life stem vanished at chase distance.
- Orthographic side view, 4x supersampled, downsampled into a 256 x 128 tile (most clumps are wider
  than tall), plant fitted by its bounds with 3 clear texels round it.
- Alpha boosted 2.2x (thin stems survive the cut-out and the mips), colour bled 6 texels into the clear
  area (no dark fringes from filtering).
- **Flower heads grown and saturated** (`growHeads`): any texel that is not leaf green and is saturated
  or white is made `HEAD_SAT` 1.35 times as saturated and grown into a disc of `HEAD_GROW` 3 texels. True to
  life a head is 1 to 3 cm, 2 or 3 texels, less than a pixel at 10 m: without this the meadow read as
  plain green.
- **The old daisies as a tile** (`window.daisy`, kind `daisy`): the procedural daisy card redrawn wider
  than tall with bolder heads (13 stems, petals 13 to 21 px at 128 px tall), white, tinted per instance
  in the game with the old palette. It is what reads best from the chase camera, so it stays in the mix.
- Output: `public/assets/valley_cards.webp` (1024 x 1024, 4 x 8 tiles, 29 used, **117 KB**; the grass
  card is 61 KB) and `valley_cards.json` (per tile: name, kind flower | grass | daisy, the plant's uv rect,
  its size in metres). All 28 species (individual 1) and the daisies.



## In the game

- `src/world/meadowcards.js` (no three.js; `tests/meadowcards.test.mjs`): the switch (`VALLEY_CARDS`,
  `?cards=old`), the manifest check, the sizes (`CARD_SCALE` 1.1 for flowers, `GRASS_SCALE` 0.8 for
  grasses, the daisy card `DAISY_W` 0.75 to 1.1 m wide and half as tall), and the pick: a cell has three
  drift species (from its own seeded stream, `hash2i(cx, cz, 6161)`); each card is the daisies 30% of
  the time in a meadow or great lake place (20% elsewhere), else one of the drift species 70% of the time;
  of the scanned plants, 80% are flowers in a meadow, 40% elsewhere.
- `groundcover.js`: the **existing flower layer** (same `InstancedMesh`, 2-plane cross card, same
  material and shader patches: shrink, wind, push, foliage light, one shadow tap, ranking) gets a
  per-instance `aTile` and a `uTiles[32]` uniform; the vertex shader maps the card's uv into the tile's
  rect. Before the atlas arrives every card is tile 0 = (0, 0, 1, 1), the procedural daisy texture.
  **No new draw call, no new layer, no recompile on the swap** (the map changes on the same material).
  `put(key, tint, tile)` keeps the tile list in step with the matrices (a burnt spot drops both).
- Placement: the same spots and the same draws from the cell's `rng` and `vrng` (yaw, the old scale and
  brightness are still drawn); species, size and the verge move come from the new stream. A share
  (`quality.vergeBias`) is moved into the band beside the tread after its spot is found, as the grass
  and ferns are, when that spot is clear (`clear(x, z)`, the checks `spot` makes). Checked in the page:
  650 cells round z 0 to 600 generated with and without the cards have the same `solids` and the same
  instances in every other layer, and the same number of flower cards.
- A clump is up to 2.7 m wide; a card is shrunk (uniformly) so it never reaches more than 0.1 m over the
  tread's edge, the most the old daisies did (before that rule, 113 of 13,613 cards round z 0 to 600 hung
  over it, by up to 1.3 m; now none).
- `?cards=old`: nothing is downloaded, the cards are exactly the old daisies (against the build before
  this: 0.03 mean difference in the close-up, 1.5 in the chase view, both noise).
- Loading: after the props, never waited for (not in the blocking set); `?frames` waits for it
  (`cardsDone` in `main.js`).
- A burn's signs of hope use the daisy tile too: `docs/features/burnt-forest.md`.

## Numbers (High, 844 x 390)

`tools/gpucost.cjs --views 496,3700 --time day`, the cards against `?cards=old`:

| | old cards | Valley cards |
| --- | --- | --- |
| draw calls, colour pass | 152 / 163 | 152 / 163 |
| triangles, frame | 1.279M / 1.390M | 1.259M / 1.387M (noise) |
| flower instances | 1739 / 393 | 1763 / 393 (noise: the run differs) |
| card fragments written (pass the alpha test) | 178k / 104k | 181k / 104k (+1.6%, +0.8%) |

Card **quads shaded** (what gpucost does not count: every texel of a quad is shaded, kept or discarded),
measured in the page from the start's chase camera: the screen area of every visible grass and flower
card's triangles, clipped to the screen, from `window.__tf` (at device ratio 1):

| z | grass cards | flowers, old | flowers, Valley | all cards |
| --- | --- | --- | --- | --- |
| 496 | 1.90M px | 93k | 270k | +8.9% |
| 540 | 2.45M px | 103k | 273k | +6.6% |
| 3700 | 0.66M px | 22k | 50k | +4.2% |
| 6820 | 1.46M px | 80k | 186k | +6.9% |

So the flower cards shade about 2.5 times the area they did, which is **+4 to +9% of all card
fragments shaded** (the first estimate, +17%, was before the grasses were scaled down to 0.8, the
flowers to 1.1 and the daisies brought back). Smaller made the plants vanish (the first round, at the
old cards' area, read as plain grass). Texture reads per fragment are unchanged (one map, one shadow
tap); the atlas is 1024 x 1024 RGBA with mips, about 5.6 MB of GPU memory against 0.35 MB for the
canvas it replaces. Download: 117 KB plus 5 KB of JSON, after the props. Culling (`tools/cullcheck.cjs
high 540`): missingOnScreen 0, the flower layer under half full. Frame rate on the phone: not
measurable here (no GPU).

## Verdict (screenshots)

Old (`?cards=old`) against new, same build, 844 x 390 High, day and sunset: meadow z 496 and 540, the
great lake at 3700, the meadow at 6820, and two low close-ups at z 515 (`c6_*.png` in the session's
scratchpad; old top, new bottom). The trail reads as before in all of them.

- Chase camera, meadows: **better**. More colour near the tread than the old cards (white daisy drifts
  still, plus yellow buttercup and birdsfoot, pink clover, blue harebell and speedwell, purple scabious)
  and a natural mix further out; at sunset the yellow drifts at z 6820 read strongly.
- Low among the plants: **clearly better**: real plants of different heights and shapes, coloured heads.
- Rounds that did not work, for the record: true-size single plants (invisible), clumps at the old
  cards' area with no grown heads (the meadow read as plain grass), grown heads with no daisies (more
  variety, but less colour near the trail than the old cards).

## How to remove

`VALLEY_CARDS = false` in `src/world/meadowcards.js` (or `?cards=old` for one page): nothing is
downloaded and the flower cards are exactly the old daisies (the burn's signs of hope then use the old
procedural daisy). The two files still ship in `dist/` and the service worker's list while they are in
`public/assets/`; deleting `valley_cards.webp` and `.json` alone is a clean removal (the loader warns and
keeps the daisies; `tests/meadowcards.test.mjs` skips). To take out the code as well: `meadowcards.js`,
its test, `tools/bake_valley_cards.mjs`, the `cardsDone` lines in `main.js`, the `tiles` option of
`cardMaterial` / `Layer`, `addMeadowCards` and the Valley branch of the flower loop in `groundcover.js`,
the README lines, the CLAUDE.md entry and Layout lines.

Must not break (moved from CLAUDE.md): one layer and draw call (`aTile`); species from the cell's own stream, never `rng`; no card over the tread; `?cards=old`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Valley meadow cards":

```text
Flower cards: 28 Valley species, 20 to 30% the old daisies (the owner: "The new plants look great"; "and do what you want with the plants"). `tools/bake_valley_cards.mjs`, `meadowcards.js`, `groundcover.js`; `tests/meadowcards.test.mjs`.
Details: `docs/features/valley-cards.md`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Valley meadow cards
Flower cards: 28 Valley species, 20 to 30% the old daisies (the owner: "The new plants look great"; "and do what you want with the plants"). `tools/bake_valley_cards.mjs`, `meadowcards.js`, `groundcover.js`; `meadowcards.test`.
Details: `valley-cards.md`.
