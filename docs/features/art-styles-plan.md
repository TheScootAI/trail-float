# Art styles on the launch page: the plan

The owner (2026-12-03), with a screenshot of the launch screen: "Ok, I just love all the art styles.  On the
first start page that just had the Click to Float button, we can add in the different art styles to select to
load up.  Can we load that screen real quick and then load the rest of the app after with the correct
textures." And: "sorry I meant this page.  I just want 1-6, not 7 and 8."

The six, in his order: **1 Original** (the default, what `main` is today), **2 Watercolour**, **3 Storybook**,
**4 Low-poly papercraft**, **5 Pixar**, **6 Cartoon**. Journey (7) and Ink and wash (8) are NOT wanted.

**Storybook was removed** (the owner, 2026-12-05: "Remove storybook art style."): its tile, `src/storybook/`,
`STORYBOOK` in `timeofday.js`, every `KIT === 'storybook'` branch, its menu skin, `storybook.webp`, its test and
`style-storybook.md` are gone (git history has them). **Watercolour was removed** the same day (the owner:
"Remove water color art style"): its tile and menu skin, `watercolor.webp`, `WATERCOLOR` / `STYLE` / `?wash=` in
`timeofday.js`, every `STYLE ? … : ''` line in the shaders (`env.js`, `terrain.js`, `trees.js`, `forest.js`,
`water.js`, `groundcover.js`) and the paper grade in `post.js` (`WC_*`, `tPaper`, `uWash`), and
`style-watercolor.md`. A saved `tf-style` or `?style=` of either is no style any more: `pickStyle` and the launch
script fall back to Original (`tests/styles.test.mjs`). The four left are two rows of 2 on the launch page, each
tile the size it had (the owner's "two rows of 3" below was for six). `tools/swim.cjs` stays (any style; default
`default,pixar`). The history below is kept as it was.

The owner's words that were only in the two removed write-ups, kept verbatim:
- (watercolour) "I would like for you to make a branch and try a different art style ... another
  branch with an art style that is like water colors(?).  Like this image.  ... Same game, same layout, just
  different style."
- (watercolour) "water color is too trippy, it makes me sick and I don't really like ink and wash. I
  like water color, is just is too wavy."
- (watercolour, quoted in the storybook's write-up) "Ok, so I like our original and all the other ones except
  Journey and Ink and wash. Can you adjust these values a little higher for watercolor? It needs to feel a bit
  more like you are in the painting. Maybe try them around 6"

Status: the **foundation is built** (below, "What is built"); **Watercolour** (2026-12-03,
`docs/features/style-watercolor.md`), **Cartoon** (2026-12-03, `docs/features/style-cartoon.md`), **Storybook**
(2026-12-03, `docs/features/style-storybook.md`), **Pixar** (2026-12-03, `docs/features/style-pixar.md`) and
**Low-poly** (2026-12-03, `docs/features/style-lowpoly.md`) are merged and ready: all six tiles can be picked. Each style is one helper's job, done **one after another** (below, "Merge order").

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Ok, I just love all the art styles.  On the first start page that just had the Click to Float button, we can add in the different art styles to select to load up.  Can we load that screen real quick and then load the rest of the app after with the correct textures." (pick a style on the launch page, load the rest after); "sorry I meant this page.  I just want 1-6, not 7 and 8."
- **Removed**: Storybook and Watercolour (the owner, 2026-12-05: "Remove storybook art style." and "Remove water color art style").
- **Testing now**: "just to be clear, we only need to worry about the default art style for any changes right now. I am still undecided what to do with the other art styles right now so no need to be testing for those." (2026-12-12): Original only; the others still must not break Original's shader text (byte for byte) or the colliders.
- **Why a look only**: the trail and mechanics are the same in every style, so a style can never change a ride.

## Where the styles are today

All on unmerged branches off the same old `main` (`2aa7831`, 2026-12-02; `main` has 50 commits since: taunt,
body collision, look behind, flow sections, the editor, pile-ups, tutorial signs).

| Style | id (`?style=`) | Branch (tip) | Builds on | Own code | Write-up on its branch |
| --- | --- | --- | --- | --- | --- |
| Watercolour | `watercolor` | **merged** (`wc-feel` 7fc8d91) | | knobs in `timeofday.js` (`WATERCOLOR`, `STYLE`, `?wash=`), `tools/swim.cjs` | `docs/features/style-watercolor.md` (on main) |
| Storybook | `storybook` | **merged** (`sb-feel` 6c27361) | watercolour | `src/storybook/` (7 modules, 1745 lines) | `docs/features/style-storybook.md` (on main) |
| Low-poly papercraft | `lowpoly` | **merged** (`worktree-agent-a34e2a0df19387b80` 076082f) | | `src/world/paper.js` (was `src/style.js`), `src/world/lowpoly.js` (701), `treemetrics.js` | `docs/features/style-lowpoly.md` (on main) |
| Pixar | `pixar` | **merged** (`pixar-hair` 7c69be6) | cartoon | `src/toon/` (4 modules, 1295 lines) | `docs/features/style-pixar.md` (on main) |
| Cartoon | `cartoon` | **merged** (commit `8df827e`, an ancestor of `pixar-hair`) | | knobs in `timeofday.js` (`STYLES.cartoon`, `ART`) | `docs/features/style-cartoon.md` (on main) |

`style-front` (Journey) is not wanted, but it holds **cartoon and watercolour already merged into one
`timeofday.js` / `env.js` / `post.js` / `trees.js` / `terrain.js` / `water.js` / `groundcover.js`** (its merge
commits `1163def`, `2234d4e`): the reference for step 2 below. Take those resolutions without `INK`, `JOURNEY`
and the uniforms the journey added.

Every branch has the same idea and **four different spellings of it**:

- `pickStyle` lives in `timeofday.js` (three versions) or `src/style.js` (low-poly); each makes ITS style the
  branch's default in a browser and pins that in its tests.
- `STYLE` means the watercolour's knobs (wc, sb), the low-poly's knobs (low-poly); `ART` the cartoon's (cartoon,
  Pixar); `OBJECTS` is a boolean meaning "this style builds its own objects" on two branches with two meanings.
- Three different files are called `docs/features/art-styles2.md`, two `art-styles.md`.
- Each adds a block of menu / HUD colours to the same place in `index.html` under `html[data-style='…']`.

None adds a downloaded asset. The three that build their own objects download LESS (the storybook fetches no
characters, ground photos, props or meadow cards: 8.4 MB of characters alone).

## Decisions

### One bundle, no per-style chunks

Measured (`vite build`, each branch's `src/` as it is; gzip -9):

| Build | `app.js` | gzip | over the old base |
| --- | --- | --- | --- |
| old base `2aa7831` | 1,279,446 | 387,547 | |
| `main` today | 1,321,117 | 403,067 | |
| cartoon | 1,285,032 | 389,821 | +5.6 KB (+2.3 gz) |
| watercolour | 1,287,351 | 390,534 | +7.9 KB (+3.0 gz) |
| low-poly | 1,321,652 | 400,659 | +42.2 KB (+13.1 gz) |
| Pixar (with cartoon) | 1,324,659 | 404,577 | +45.2 KB (+17.0 gz) |
| storybook (with watercolour) | 1,348,896 | 411,008 | +69.5 KB (+23.5 gz) |

All five together are about **+155 KB (+53 KB gzipped) on a 1.3 MB / 0.4 MB bundle, 13%**, beside 15 MB of
assets. Splitting buys little and costs a lot:

- A style is not a module: it is lines inside `env.js`, `post.js`, `trees.js`, `terrain.js`, `water.js`,
  `groundcover.js` (`STYLE ? … : ''` in shader text). Only the kits (`src/storybook/`, `src/toon/`,
  `lowpoly.js`) could be chunks: about 110 KB of the 155.
- **A dynamic chunk has already broken a build here** (`sb-feel` 50b1218): the chunk imported `app.js` without
  the entry's `?v=` query, the browser ran the whole game twice (three.js "Multiple instances", then a GL
  error). `vite.config.js` gives the entry `?v=` because GitHub Pages lets a browser keep a file ten minutes.
- `public/sw.js`, `tools/sw-manifest.mjs`, `tools/ship.mjs` and the artifact (`tools/make-artifact.mjs`) list
  files and need nothing new with one bundle. The worker stores a file when the game fetches it, never ahead,
  so **a phone only ever holds the assets of the styles it has loaded**.

So: **static imports, one `app.js`; what a style saves is the assets it does not fetch.** If the kits ever
grow past a few hundred KB, split then, and first give every chunk import the same `?v=` (or drop `?v=` for a
hashed entry name and fix `ship.mjs` / `sw.js` to match).

A style that needs a file of its own later puts it in `public/assets/styles/<id>/` and fetches it only when
`STYLE_NAME` is that style (the artifact's limits: 255 files and 64 MB a publish, 16 MB a file; 83 files now).

### One registry: `src/styles.js` (built)

`STYLES` = `[{ id, label, status: 'ready' | 'soon', kit }]`, `pickStyle(params, saved, hint)`, `STYLE_NAME`,
`KIT`, `ART_KEY` (`tf-style`), `savedStyle`, `saveStyle`. No imports, no three.js, no DOM: headless.

- The style of a page: **the launch page's tap on this load, else `?style=`, else the saved `tf-style`, else
  Original; each only if `ready`**. `?style=` is never saved (a tool's or a link's style must not leak into a
  save). In Node there is no page: always `default`, so the tests and the autopilot see the game as it was.
- `kit`: `null` for Original, watercolour and cartoon (they re-light and re-shade the game's own objects),
  the style's id for storybook, low-poly and Pixar (they build their own objects in code).
- `status: 'soon'` can never be had: not by a tap (the tile is `disabled`), a URL or a save.

Names every merge converges on (so the fifth merge is not a fifth dialect):

| Name | Where | Meaning |
| --- | --- | --- |
| `STYLE_NAME`, `KIT`, `pickStyle` | `styles.js` only | the page's style id; its kit id or null. `pickStyle` is deleted from `timeofday.js` / `style.js` |
| `STYLE` | `timeofday.js` | the watercolour family's knobs (`WATERCOLOR` or `STORYBOOK`) or null, as on `wc-feel` / `sb-feel` |
| `ART` | `timeofday.js` | the cartoon family's knobs (`STYLES.cartoon` / `.pixar`) or null, as on `pixar-hair` |
| `PAPER_STYLE` | `timeofday.js` | the low-poly's knobs (its branch calls them `STYLE`: renamed), `src/style.js` folded in and deleted |
| `KIT === 'storybook'` etc. | call sites | replaces both branches' boolean `OBJECTS`; `OBJECTS = !!KIT` may stay for "no scans are downloaded" |
| `TIME` | `timeofday.js` | `styled(TIME_PRESETS[TIME_NAME], STYLE or ART or PAPER_STYLE, TIME_NAME)`: the preset object itself in Original |

`STYLE_KEY` is taken (the Workshop's `tf-board`).

### The launch page (built)

Static HTML and inline CSS in `index.html`, shown by the markup alone; an inline script picks the style,
makes the sound context in the tap, and only then asks for `app.js`. Details under "What is built".

- **A returning player's launch page opens on the style they had last** (`tf-style`), Original if that is no
  longer ready; `?style=` preselects when given.
- **A reload the game asks for** (Detail, Time, a new build: `tf-launched` in sessionStorage) skips the page as
  before and the style comes from `tf-style`.
- **Changing style mid-session** has no button yet: a new tab or `?launch` shows the page again. Recommended
  next: an "Art style" row on the Settings step whose button does `sessionStorage.removeItem('tf-launched')`
  and reloads (the Settings step was another helper's at the time of writing).
- A style's own menu and HUD colours hang on `html[data-style='<id>']`, set by the launch script at the tap and
  by `main.js` on a load that skipped the page. Each style's CSS goes in **its own `<style id="style-<id>">`
  block** in the head (the artifact page keeps every block), not into the page's main block.

### New features and the styles: the rule

**A style is a look only, and Original is the fallback for everything a style does not redraw.**

1. Nothing in `land.js`, `physics.js`, the pickers, the colliders, the sound or the tests reads the style.
   Colliders and heights come from their one source in `land.js` / `slowplan.js` / `lakeplan.js` whatever is
   drawn (a kit draws another shape over the same collider: `collideAbove`, `boulderTall`, cover `tops`).
2. New drawing code is written for Original. A light-only style (watercolour, cartoon) then lights it by
   itself, because the global shader patches cover every built-in material. A **kit** replaces only what its
   own module lists; **what it does not list is drawn by the Original code**. Call sites take the kit's
   builder or the default, never a bare `KIT ? a : b` with no default: `(KIT && KITS[KIT].props) || loadProps`.
3. Every line of style GLSL stays behind its style's knob (`STYLE ? … : ''`), so **Original's shader text is
   byte for byte what it is without the styles**; a `customProgramCacheKey` names the style where a material
   is patched.
4. A visible feature is not done until it has been looked at in each `ready` style (`tools/shotset.cjs` with
   a view's `q: { "style": "<id>" }`), and a style is not `ready` until today's features have been looked at in it. Say
   which were checked.

What `main` gained since the styles were made, to look at in each kit when it is merged: the tutorial signs'
new panels and the solid sign panels (`signs.js`), boulders in splits and wider gardens with `collideAbove`
(`groundcover.js`, `slowplan.js`), solid bridge rails, flow sections' nine berms (terrain only), editor
sections (`?section=`), the look-behind camera (a rider seen from the front), taunt and pile-ups (riders on
the ground together), the great lake's changes (`greatlake.js`, `lakeplan.js`).

## Merge order

**One style at a time, each on top of the last.** Against today's `main` alone every branch merges almost
cleanly (trial merges, this branch as base):

| Branch | Conflicts with `main` + foundation |
| --- | --- |
| `wc-feel` | none |
| cartoon `8df827e` | `groundcover.js` (1 hunk, 8 lines) |
| `sb-feel` | `main.js` (1 hunk, 18 lines) |
| low-poly | `main.js` (1 hunk, 10 lines) |
| `pixar-hair` | `main.js` (1 hunk), `groundcover.js` (1 hunk) |

The work is **style against style** (`git merge-tree`): watercolour x cartoon 9 files and the doc; storybook x
Pixar 20 files; storybook x low-poly 12; Pixar x low-poly 12. Two helpers merging two styles at once would
each produce a `main` the other cannot merge into.

| # | Merge | Hot spots | Effort |
| --- | --- | --- | --- |
| 1 | **Watercolour** (`wc-feel`): **DONE** 2026-12-03 (conflicts only in `timeofday.js` and its test: the headlight and the style both appended there, both kept). | Clean. Move `pickStyle` out of `timeofday.js` to `styles.js` (keep `STYLE`, `WASH`, `styled`), rewrite the style part of `tests/timeofday.test.mjs` (it pins watercolour as the default), `tools/swim.cjs` needs `style=` in its URLs. Rule to keep: nothing fixed to the screen moves the picture at a high frequency (the owner felt sick) | small: half a session, `sonnet` or `opus` |
| 2 | **Cartoon**: **DONE** 2026-12-03 (conflicts in `timeofday.js`, its test, `post.js`, `terrain.js`, `water.js` and imports: watercolour and cartoon on the same lines, both kept; `docs/features/style-cartoon.md`, "Merged into main"). (`git merge 8df827e`: MERGE the commit, never cherry-pick it, or step 4's `pixar-hair`, which contains it, brings the same changes back as conflicts) | `timeofday.js`, `env.js`, `post.js`, `trees.js` (142 lines: drawn leaf clumps), `terrain.js`, `water.js`, `groundcover.js`, `tests/timeofday.test.mjs`, `README.md`; `art-styles.md` is add/add. Resolutions exist on `style-front` (drop ink and journey). `ART` and `STYLE` are both null in Original and never both set | medium: one session, `opus` |
| 3 | **Storybook**: **DONE** 2026-12-03 (`OBJECTS` became `KIT === 'storybook'` everywhere; `docs/features/style-storybook.md`, "Merged into main"). (`sb-feel`; its last watercolour commits are re-made copies of `wc-feel`'s, not the same commits. Measured, `wc-feel` x `sb-feel`: `post.js`, `water.js`, `tools/swim.cjs` and `art-styles.md` are identical; conflicts only in `timeofday.js`, `tests/timeofday.test.mjs`, `README.md`; its `env.js`, `forest.js`, `groundcover.js`, `terrain.js`, `trees.js` are watercolour's plus the storybook's hooks) | `main.js` (riders are `Doll`s, four downloads skipped: use `KIT`), `index.html` skin to its own block, `OBJECTS` to `KIT === 'storybook'` in about 20 world files, check the new features list above (sign panels, boulders, rails, look behind at a doll's face). Its doc says "colliders identical": re-check against body collision | medium to large: one to two sessions, `opus`, review by `fable` |
| 4 | **Pixar**: **DONE** 2026-12-03, but with chained ternaries (`KIT === 'storybook' ? … : KIT === 'pixar' ? … : <Original>`), NOT the `KITS` table this row asked for: Original's lines stayed where they were for the proof; the table is still to do (`docs/features/style-pixar.md`, "Merged into main"). (`pixar-hair`, on cartoon) | The same 20 files as storybook, each now a three-way `KIT` pick: introduce the `KITS` table here (rule 2) instead of nested ternaries. `src/toon/character.js` is one skinned mesh per rider: look behind, pile-ups, the ragdoll, goofy riders, race plates 51 / 59 on the LEFT thigh. `critters.js`, `dust.js`, `board.js` | large: two sessions, `opus`, review by `fable` |
| 5 | **Low-poly**: **DONE** 2026-12-03 (`src/style.js` became data-only `src/world/paper.js`, `STYLE` became `PAPER_STYLE` from `timeofday.js`, renamed on its branch before merging; rocks and stumps report the scans' extents so cover collider tops match; `docs/features/style-lowpoly.md`, "Merged into main"). (two commits, least reviewed) | Fold `src/style.js` into `styles.js` + `timeofday.js` (`PAPER_STYLE`, `styleTime` becomes `styled`), `terrain.js` (106 lines: faceted ground), `trees.js`, `groundcover.js` (74), `env.js` (59: stepped fog), `skin.js` and `workshop.js` (its own hooks), `tools/shotset.cjs`, `tests/style.test.mjs` to `styles.test.mjs` | large: two sessions, `opus`, review by `fable` |

Docs at each merge: the style's write-up becomes `docs/features/style-<id>.md` (rename on the way in: three
branches each have an `art-styles2.md`); the shared part ("The switch") is replaced by a pointer here.

Risks: (a) frame rate of every style on the phone is unmeasured (software GL here): ask the owner for the FPS
readout per style; (b) the watercolour's wobble made the owner feel sick once (`?wash=`); (c) the kits were
checked against a `main` that had no body collision, solid sign panels or rails; (d) low-poly had no review
pass; (e) five styles times two times of day times four presets is 40 looks: `tools/shotset.cjs` per merge.

## Steps for the helper merging one style

Learned from the first merge (Watercolour), in brief: the baseline comes FIRST, before `merge_branch.mjs`
(shots and shader hashes of the commit you start from); the conflicts were only where `main` and the branch
both appended to the same file end (resolve by keeping both); `timeofday.js` now imports `STYLE_NAME` from
`styles.js` and derives its knob from it (`STYLE = STYLE_NAME === 'watercolor' ? WATERCOLOR : null`): add the
next knob the same way (`ART = STYLE_NAME === 'cartoon' ? ... : null`), never a second pick. The shader proof:
a `shotset` view whose `js` hashes `gl.getShaderSource` of every `renderer.info.programs` entry (with the
`#define SHADER_NAME` lines removed), sorted, at z 700 day High and sunset High with `style=default`: the sets
before and after must be equal (63 and 64 programs at the time). The tile picture: `shotset` with the recipe's
URL and a `js` that injects `body > *:not(canvas#view) { display: none !important }`, then crop / resize /
WebP as in "The tiles' pictures". A style's menu colours: colours only in `<style id="style-<id>">`, never a
size, so the fit checks hold by construction (still shoot them).


1. `git checkout -b style-<id> <current main>`; read this file, the style's own write-up on its branch
   (`git show <branch>:docs/features/art-styles*.md`), `docs/rules.md`, `docs/threejs.md`.
2. `node tools/merge_branch.mjs <branch> --no-test`; resolve to the names in the table above. `pickStyle`,
   the branch default and any `STYLE_NAMES` table go: `styles.js` is the only registry.
3. In `src/styles.js` set the style's `status: 'ready'`; in `index.html` remove `disabled` and
   `<small>soon</small>` from its tile (`tests/styles.test.mjs` fails until both agree).
4. Its menu / HUD colours: a `<style id="style-<id>">` block; check the launch page, the four title steps,
   the HUD, Ride over and Times at 390 x 664, 844 x 390 and 874 x 292 in that style.
5. Prove Original is untouched: `node tools/shotset.cjs` views with `q: { "style": "default" }` against shots from
   before the merge (`tools/imgdiff.mjs`; two shots of one build differ by 4 to 6 of 255), and the shader text
   check the style's own test has (every style line behind its knob).
6. Look at the new-features list in the style, day and sunset. `node tools/testsum.mjs styles timeofday
   menuflow docs <the style's own test>`; the full suite once before `main`.
7. Move its write-up to `docs/features/style-<id>.md`, add its row to "Read first" in `CLAUDE.md` and a line
   to `README.md`. Publish (`publish` skill): the owner gets a link per style.

## What is built (branch `style-launch`)

- **`src/styles.js`**: the registry and the pick (above). `tests/styles.test.mjs`.
- **`index.html`**
  - `#launch` is no longer `hidden` in the markup and has the tiles (`#stylePick`, a radiogroup of six
    buttons; `disabled` + "soon" for a style not ready). Always two rows of three (see "Launch grid"; two rows of 2 since 2026-12-05).
  - `<style id="launch-style">`: the tiles, and the swap `html.tf-go #launch { display: none }` /
    `html:not(.tf-go) #loading { display: none }` (display, not the overlays' 0.7 s opacity fade).
  - A script just BEFORE `#launch`: THE one copy of the skip rule (`?play`, `?nolaunch`, `?frames=N`,
    sessionStorage `tf-launched`; `?launch` shows it regardless). It sets `window.__tfLaunch = { skip, by,
    style }` and `html.tf-go` before the launch page is parsed, so a skipped page never flashes.
  - A script at the END of the body: tile taps, arrow keys and a controller's D-pad / stick pick a tile;
    Let's Float!, Enter / Space, A (Cross) or Start float. A tap or key makes the `AudioContext` there and then
    (`window.__tfAudio`; `audio.js` `start()` adopts it), saves `tf-style` and `tf-launched`, shows `#loading`
    and appends ONE `<script type="module">` for the game. After the page's `load` it adds a `modulepreload`
    for the same URL, so the code downloads while the page is read (nothing runs before the tap).
- **`vite.config.js` `deferEntryTag` / `tools/make-artifact.mjs` `deferEntry`**: dev server and build turn the
  entry tag into `<script type="text/plain" id="tfApp" data-src="…">` (after `cacheBust`, so it holds the `?v=`
  URL). `artifactHtml` puts that carrier before the body (the build leaves it in the head, which the artifact
  page does not keep). An unbuilt copy (the tag still live) loads at once and still gets its "serving source
  files" message.
- **`src/main.js`**: no launch logic left (`launched`, `dismissLaunch` gone); it reads `window.__tfLaunch`,
  calls `sound.start()` at boot when the page was passed by hand, sets `html[data-style]`, and `__tf.style`.
- **`src/audio.js`**: `start()` adopts `window.__tfAudio` if the launch page made one (never a second context).

Checked (headless Chromium, software GL; production build through `vite preview`, and the dev server):

- With `app.js` never answered: the launch page is painted at 390 x 664 (touch: the turn notice shows),
  844 x 390, 874 x 292 and 1280 x 720; no scrolling, seven buttons inside the viewport, each 44 px or more,
  nothing overlapping; `window.__tf` absent.
- Tap Let's Float!: one `AudioContext`, made at the tap and the same object the game then uses, `running`
  after boot with no further input; the loading screen, then the title screen's first step; `tf-launched` and
  `tf-style` saved; the game's code requested from ONE URL, once (the preload is reused); no "Multiple
  instances". A reload in the tab skips the page.
- `app.js` refused: after the tap, "Could not load the game" with Try again (the dev server: the unbuilt-copy
  help).
- `?nolaunch`, `?play&frames=3`, `?frames=3`: no launch page, the game boots by itself; `?play&launch` shows it.
- Arrow keys and a faked controller move the pick to the next ready tile (a second tile enabled in the page
  only) and float; a style that is `soon` in the registry is still loaded as Original.
- `dist/index.html` and `dist/artifact.html` each name the app once.

Also checked on the dev server with watercolour made `ready` in the page only (its tile and the registry, by
rewriting both on the way to the browser; the game still draws Original): tapping its tile marks it and sets
`html[data-style]`, saving nothing yet; Let's Float! loads the game with `__tf.style === 'watercolor'` and
saves `tf-style`; a reload in the tab keeps it; `?style=default&nolaunch` is Original and leaves the save
alone; a returning player's launch page opens on Watercolour; `?style=watercolor&frames=3` in a fresh profile
is Watercolour with nothing saved, and so is `?style=watercolor` taken through the launch page. Labels do not
clip at 320, 360, 390, 640, 667 and 700 px wide. The artifact page inside a stand-in skeleton (`<html><body>`
round `dist/artifact.html`) shows the launch page, asks for `app.js` once after the tap and reaches the title
screen. A page whose carrier is missing says "Could not load the game" with Try again.

Not verifiable here: real load time on a phone (and whether `modulepreload` helps there), touch feel, **the
artifact host itself** (does it keep a `<script type="text/plain">` and let an inline script append a module
script: publish and open it once BEFORE a link goes to the owner), iOS sound (the context is made in the tap
as before; the silent `<audio>` keep-alive for iOS before 16.4 now starts at the first tap AFTER the game has
loaded), whether headless Chromium enforces the gesture rule at all (a context made with no gesture also read
`running` here, even with `--autoplay-policy=document-user-activation-required`), frame rate.

## The tiles' pictures

The owner (2026-12-03): the start page "should show a screenshot of each art style", and of the ones not ready yet:
"Fine to show them". Each tile is a 320 x 180 WebP (`public/assets/styles/<id>.webp`, 7 to 12 KB each, 60 KB for
six) with the style's name under it; a style not ready keeps its picture (slightly dimmed) under a "soon" badge
and stays `disabled`. Plain `<img width height loading="eager" alt="">` in the static markup (no script, no
`app.js`), a dark fill until it loads; the colour strip is the line between picture and name. Landscape: six in a
row; upright: three by two; at 874 x 292 the picture is cropped wider (2.3 : 1) so the row stays short. Checked
(headless, with `app.js` never answered) at 844 x 390, 390 x 664, 874 x 292 and 1280 x 720: no scrolling, every
tile 75 px or more tall, all six pictures loaded. The build copies `public/assets/styles/` to `dist/assets/styles/`,
so `artifact-files.json`, `sw-manifest.json` and `ship.mjs`'s `files` map pick them up with nothing new
(`tests/styles.test.mjs` holds each tile to its file, a WebP of at most 16 KB).

How they were made (2026-12-03), to redo one when its style is merged or retuned: each style's OWN branch (`wc-feel`,
`8df827e`, `sb-feel`, `pixar-hair`, the low-poly branch; Original from this branch), each in a temporary
`git worktree add --detach` with `node_modules` linked and its own `npx vite --port N`, one frame at the same
spot for all six: `?frames=3&play&z=1600&rider=rootbeer&friends=&q=high&style=<id>`, 844 x 390, day,
`__tf.run(3, { speed: 6 })` (the meadow 1.6 km in: trail, rider from behind, trees beyond), with every DOM overlay
hidden (`body > *:not(canvas#view) { display: none }`) so no HUD is in the picture. Then with `sharp`: crop
640 x 360 at (102, 22), resize to 320 x 180 (lanczos3), WebP `effort: 6`, the highest quality from 82 down that fits
14 KB (76 to 82). A shot from a style's branch is that branch as it was, before it met today's `main` (body
collision, solid sign panels and so on change nothing in that view); after a style's merge, re-shoot it from
`main` with the same recipe.

## What CLAUDE.md needs (not edited by this branch: it was 18 bytes under its cap)

Until the Layout line is there, `tests/docs.test.mjs` "every src module is in the Layout tree" FAILS: expected.
The four additions are 1,002 bytes:

Read-first table:

```
| art styles, the launch page (`styles.js`) | `art-styles-plan.md` |
```

Layout, under `src/` (after `boardstyle.js`):

```
  styles.js  art styles: the registry, the pick
```

Headless list ("Headless-testable core"): add `` `styles.js` `` beside `boardstyle.js`.

Features:

```
### Art styles and the launch page
(the owner: "Ok, I just love all the art styles.  On the first start page that just had the Click to Float button, we can add in the different art styles to select to load up.  Can we load that screen real quick and then load the rest of the app after with the correct textures."; "I just want 1-6, not 7 and 8.") `#launch` (static, `index.html`) picks Original, Watercolour, Storybook, Low-poly, Pixar or Cartoon, then the game loads in it. `src/styles.js`, `make-artifact.mjs` `deferEntry`; `tests/styles.test.mjs`.
Must not break: the launch page paints with none of the game fetched; ONE URL for `app.js`; a style is a look only, baked into shader text at boot, Original's text unchanged; new visuals are written for Original and every style falls back to it; `?style=` is never saved.
Details: `docs/features/art-styles-plan.md`.
```

Room (984 bytes are needed; `node tools/docs_diff.mjs` after, owner quotes stay word for word):

1. "Load order is a feature" (865 bytes) to this (422 bytes; the mechanics are already in `docs/gotchas.md`
   "Load order" and `docs/features/rider-loading.md`): saves 443.

   ```
   - **Load order is a feature.** Tree photos, ground textures and **the characters** block the title screen (the owner: "the characters need to all
     be loaded before it starts. It is weird without them"); a switch shows a stand-in at once (the owner: "The characters take to long to load when
     switching. Need to have a placeholder that goes there or something else"). `docs/features/rider-loading.md`, `docs/gotchas.md`.
   ```
2. "The service worker keeps the files on the phone" gotcha to one line with its bold rule kept (the rest is
   in `docs/gotchas.md` already): about 230.
3. "Bridge planks": keep the quote, `Sound._planks()` and a pointer to `docs/features/sound.md` (which has
   `PLANK_PITCH` and `onDeck`): about 95.
4. "A mountain to climb": the quote moves into the "### Mountains" entry (which has none), the bullet goes:
   about 150.
5. Drop the six style names from the new entry (they are in the plan and on the page): about 70.

## Rules that must not break (moved from CLAUDE.md)

Must not break: a style is a look only; Original is the fallback and its shader text stays byte for byte; new visuals are written for Original and a style kit replaces only what it lists (a `KITS` table with a default, never a bare ternary); a new feature is checked in each ready style before it ships; the launch page paints with no dependency on `app.js`.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: a look only; Original is the fallback, its shader text byte for byte; a style kit replaces only what it lists (a `KITS` table with a default); a new feature is checked in each ready style; the launch page paints without `app.js`.


Moved from CLAUDE.md 2026-12-03, full text: Must not break: a look only; Original is the fallback, its shader text byte for byte; a style kit replaces only what it lists (a `KITS` table); new features are checked in each ready style; the launch page paints without `app.js`.

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
**Headless-testable core.** `util.js`, `controls.js`, `adapt.js`, `ambulance.js`, `health.js`, `world/land.js`, `world/fauna.js`, `world/passersby.js`, `rider/physics.js`, `rider/buddy.js`, `rider/idle.js`,
`rider/dims.js`, `rider/ragdoll.js`, `world/lakeplan.js`, `world/paper.js`, `world/treemetrics.js`, `world/sidewinder.js`, `world/skillplan.js`, `world/brushplan.js`, `world/slowplan.js`, `course.js`, `timeofday.js`, `boardstyle.js`, `styles.js`, `menuflow.js`, `riderload.js`, `padnav.js`, `rumble.js`, `segments.js`, `pileup.js` and `chatter.js` must not import three.js or touch the DOM (the tests and autopilot depend on it). So must `bermjumps.js`, `burnplan.js`, `meadowcards.js` and `vistaplan.js`. And `sections.js`, `sectioncheck.js`, `sectionload.js`.
```
```
  controls.js  Redwood (Easy): the 25 mph cap set up; a steady-speed lean
```
```
  padnav.js  menus by controller: pad, direction, spatial focus, actions
```
```
  soundlevel.cjs cullcheck.cjs gpucost.cjs cpuframe.cjs imgdiff.mjs  measurements
```
```
  voices.mjs voice_add.mjs voicelib.mjs voices_align_el.mjs voices_cut_gaps.mjs  every line's script, voice tools
```
```
  lessons.md voices.md measurements.md threejs.md rules.md gotchas.md  history, recordings, costs, three.js, rules
```
```
  make-artifact.mjs sw-manifest.mjs make_icons.mjs  artifact build, sw file list, icons
```
```
**Keep this file and `README.md` current.** When a change adds a module, a tool, an
asset pipeline, a control, a convention or a gotcha, update both in the same change.
The owner asked for this explicitly. **A new module
```
```
Skills: `.claude/skills/`. Hooks (`.claude/settings.json`): `session-start.sh` installs packages in cloud sessions; `check-edit.sh` syntax-checks edited JS and runs `npm test` after edits to tested code. A hook failure is real.
```
```
Must not break (all four): Original's shader text byte for byte; the same colliders as Original (the collider hash); one style knob set at a time (`STYLE` / `ART` / `PAPER_STYLE` in `timeofday.js`).
```
```
  rider_rootbeer.mjs rider_bolt.mjs rider_ranger.mjs rider_pixie.mjs rider_howlau.mjs rootbeer_pads.py rider_howlau_blender.py
```
```
  voices.mjs voice_add.mjs voicelib.mjs voices_align_el.mjs voices_cut_gaps.mjs  voice scripts, tools
```
```
  grades.mjs tailride.mjs  trail grades by kind; the autopilot with the tail drag
```
```
  ship.mjs merge_branch.mjs wt-setup.sh  ship, merge a branch, ready a worktree
```
```
    stepoff.js  stepping off at a stop, the quick stop: state, eased weight
```
```
    paper.js treemetrics.js  Low-poly facets (pure), tree sizes (pure)
```
```
  pileup-crew.mjs  the player and two friends with pile-ups, headless
```
```
  section_check.mjs  check an editor section headless, --ride rides it
```
```
    skills.js  draws them: timber boxes and logs, a seesaw's plank
```
```
  swim.cjs  how much a painted style's picture swims in motion
```
```
  passersby-harness.mjs  player, friends, traffic, headless
```
```
  sections-world.mjs  the world outside a section, hashed
```
```
  downloads.js  loading manager: file counter, failed URLs
```
```
  docs_diff.mjs  proves a CLAUDE.md reshuffle lost nothing
```
```
  assets/  ground/ props/ rider/ structures/ styles/ voices/ grass_card.webp (generated)
```
```
  lessons.md voices.md measurements.md threejs.md rules.md gotchas.md  history, recordings, costs, rules
```
```
  make-artifact.mjs sw-manifest.mjs make_icons.mjs  artifact, sw list, icons
```

## Launch grid and controller hint (2026-12-03)

The owner: "I think these should always be two rows of 3 and have their labels." and "On that screen you should also
recommend using a controller...with a picture of a controller".
- `#stylePick` is ALWAYS two rows, every tile with its name (`<b>`) under the picture, at every size; a wide screen
  widens the grid, never adds columns. It was 3 columns x 2 rows (520 px, 600 px on a big desktop) for six styles; since
  2026-12-05 (Storybook and Watercolour removed) it is 2 x 2 at 300 px (350 px from 640 px wide, 400 px on a big
  desktop, 296 px sideways), each tile the size it had.
- Phone held sideways (`max-height: 480px` and aspect 3:2 or wider: 844 x 390, 874 x 292): `#launch` becomes two columns,
  title / Let's Float! / sound and controller lines on the left, "Art style" and the tiles (now 2 x 2) on the right; the
  upright "turn your phone" note is hidden there. Under 340 px high the pictures crop to 2:1. 390 x 664 stays one column.
- `.snd .ctl`: "Best with a controller" with an inline SVG gamepad (no asset), the third line of the sound hint.
- Checked headless (no scrolling, 44 px+ targets) at 844 x 390, 874 x 292, 390 x 664, also 320 x 568 and 1280 x 720.

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

(the owner: "Ok, I just love all the art styles.  On the first start page that just had the Click to Float button, we can add in the different art styles to select to load up.  Can we load that screen real quick and then load the rest of the app after with the correct textures."; "sorry I meant this page.  I just want 1-6, not 7 and 8.") `src/styles.js` (no imports, no three.js, no DOM), `index.html` `#launch`, `tests/styles.test.mjs`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Art styles and the launch page":

```text
(the owner: "Ok, I just love all the art styles.  On the first start page that just had the Click to Float button, we can add in the different art styles to select to load up.  Can we load that screen real quick and then load the rest of the app after with the correct textures."; "sorry I meant this page.  I just want 1-6, not 7 and 8.") `src/styles.js`, `index.html` `#launch`, `tests/styles.test.mjs`.
```

## Moved from CLAUDE.md (2026-12-08, verbatim)

The owner approved question 8 of `docs/handoff/mushroom-trip-design.md` (2026-12-08): the two removed styles' entries, quotes and all, live here to make room in CLAUDE.md for the mushroom trip. `tools/docs_diff.mjs` holds these quotes to this file (`MOVED`).

```text
### Watercolour (art style, removed)
(the owner: "another branch with an art style that is like water colors(?).  Like this image.  ... Same game, same layout, just different style."; then "water color is too trippy, it makes me sick ... I like water color, is just is too wavy"; then "It needs to feel a bit more like you are in the painting. Maybe try them around 6") Removed (the owner, 2026-12-05: "Remove water color art style"): no tile, no `STYLE` / `WATERCOLOR` / `?wash=`; a saved or `?style=watercolor` pick is Original (`styles.test`). History: `art-styles-plan.md`.
### Cartoon, Pixar, Low-poly (art styles; Storybook removed)
Storybook was removed (the owner, 2026-12-05: "Remove storybook art style."): a saved or `?style=storybook` pick is Original (`styles.test`).
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Art styles and the launch page
(the owner: "Ok, I just love all the art styles.  On the first start page that just had the Click to Float button, we can add in the different art styles to select to load up.  Can we load that screen real quick and then load the rest of the app after with the correct textures."; "sorry I meant this page.  I just want 1-6, not 7 and 8.") `src/styles.js`, `index.html` `#launch`, `styles.test`.
Then "just to be clear, we only need to worry about the default art style for any changes right now. I am still undecided what to do with the other art styles right now so no need to be testing for those.": Original only.
Details: `art-styles-plan.md`.
