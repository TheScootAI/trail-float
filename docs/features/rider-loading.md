# Switching riders without the wait

The owner, 2026-11-29: "The characters take to long to load when switching. Need to have a
placeholder that goes there or something else."

The standing rule stays: "the characters need to all be loaded before it starts. It is weird
without them". Only the **preview** on the title screen (and the pause screen) gets a stand-in.
The ride never starts with a mannequin where a character should be.

## What dominated (measured 2026-11-29, dev server, SwiftShader, Chrome network emulation)

A switch to a character not yet loaded, from the click to the Ride button enabling:

| Link | Download | Build (`parseSkin`) | First draw after the swap (software GL) |
| --- | --- | --- | --- |
| unthrottled | 13 to 29 ms | 25 to 45 ms | 330 to 460 ms the first time a character shows (a new program, textures), 40 to 130 ms after |
| 9 Mbps, 40 ms | 1.5 s | same | same |
| 1.6 Mbps, 150 ms | 8.2 s | same | same |

The download was the whole wait. Two things made it worse than one file's bytes:

- **Every pick counted.** `track()` counted every pick, so tapping through three riders kept Ride
  disabled until all three downloads were in, and the stale downloads shared the link with the
  wanted one (five quick taps at 1.6 Mbps, Bolt, Pixie, Ranger, Trooper, Bolt: 27.2 s).
- **The voices raced the character.** Each pick started that character's voice sprite (about
  350 KB) at once, alongside the character (one switch at 1.6 Mbps: 8.4 s, 6.3 s without it).

## What it does now

- **A stand-in at once.** The moment a rider or a friend is picked, the board shows the built-in
  mannequin dressed in that character's colour (`GUARD_COLORS` in `boardstyle.js`: jacket in the
  colour, trousers, helmet and pack tinted towards it) with a slow emissive pulse (`Rider.setLoading`,
  `_shimmer`, wall time so it pulses while paused too). The name has already changed; the picked chip
  carries a sweeping bar along its bottom and the rider's name pulses (`.loading`, the
  `<style id="rider-loading">` block in `index.html`; still, under reduced motion). The character
  replaces the stand-in the moment it is built and fades in from the stand-in's colour over 0.5 s
  (`GLOW_TIME`, emissive only). Colours and emissive are uniforms: no transparency toggle, no new
  shader program.
- **The last pick wins** (`Picks` in `src/riderload.js`, a ticket per body: `player`, `friend0`,
  `friend1`). A download that lands after a later pick for the same body is kept as bytes but not
  built or shown. The Ride button waits only for the current picks (`picks.pending`). A pick aborts
  the downloads nobody is waiting for any more (background ones and overtaken picks); they are
  fetched again later. Aborting on a pick is not a time limit: nothing ever gives up on its own.
- **Voices after the character.** A picked character's voice sprite starts downloading once no pick
  is outstanding (`ridersReady`, called from `syncStart`).
- **Prefetch.** Once the title screen is up and the props, timber and the voice index are in, the
  other characters' files are fetched one at a time, when the page is idle (`requestIdleCallback`,
  `setTimeout` where there is none: iPhone Safari), at low fetch priority, never while a pick is
  downloading: the current pick's neighbours first (the arrows: next, then previous), then outwards
  (`prefetchOrder`). Bytes only (about 8.5 MB for all eight, kept in memory in `riderFiles`; the
  service worker also stores them in PROD, they are in `sw-manifest.json` like every built file); a
  character is built when it is picked. Not with Save-Data or on 2G (`prefetchAllowed`; a browser
  without `navigator.connection` is allowed). A failed prefetch is not retried in the background;
  a pick retries it (`riderFiles` forgets a failed or aborted file). It carries on while riding
  (bytes only; nothing is built until a pick).
- **Built characters are kept, a few.** Each body keeps its built characters in an LRU (`Built`):
  the player 3, each friend slot 2, the worn one included and never evicted; an evicted one is
  disposed (`disposeSkin` in `skin.js`: geometry, materials, textures and their ImageBitmaps,
  skeleton bone textures) and rebuilt from the kept bytes if picked again. At most 7 built, 3 worn.
  Flipping between two riders is instant (no stand-in at all: a built character is attached in the
  same tick).
  (Docpass note, 2026-12-12, memory wins: a built character's decoded ImageBitmaps are now closed once its textures are on
  the GPU (`skin.js` `armSkin`), and decoded again from the kept file bytes after a lost WebGL context (`rehydrateSkin`);
  `?memwins=0` keeps them. `memory-budget.md` "Memory wins".)
- **A friend who stays keeps their slot** (`keepSlots`): tapping a third friend replaces the first
  chosen (`toggleFriend`), which used to move the one who stayed into the other slot and rebuild a
  character already on the trail.

## After (same set-up)

| Case | Click to stand-in | Click to character (Ride enabled) |
| --- | --- | --- |
| prefetched, any link | 1 to 2 ms | 44 to 110 ms (build), plus the first draw above |
| not yet fetched, 1.6 Mbps | 1 to 2 ms | 6.3 s (8.4 s before) |
| not yet fetched, 9 Mbps | 1 to 2 ms | 1.2 s (1.6 s before) |
| not yet fetched, unthrottled | 1 to 2 ms | 80 to 100 ms (150 ms before) |
| the same five quick taps, 1.6 Mbps, none fetched | 1 to 2 ms each | 4.3 s after the first tap (27.2 s before) |
| prefetch reach at 1.6 Mbps (from Michelle) | | three (Rootbeer, Trooper, HowLau) after 12 s of idle title screen, Gent on its way |
| prefetch reach at 9 Mbps | | all seven after 15 s |

## Test hooks

- `?slowriders=<ms>`: every character download started after boot takes that much longer (boot
  itself is not delayed). With `?frames=3` the loop is stopped: click a chip, then
  `__tf.run(0.05, { speed: 0 })` draws a frame with the stand-in.
- `?noprefetch`: no background fetching (to measure a cold switch).
- `__tf.riders`: `{ built, picks, files }`; `__tf.menu.pause()` / `.start()` / `.state` (the pause
  screen: a pick there disables Resume the same way).
- The measuring scripts were throwaway (CDP `Network.emulateNetworkConditions`, click a chip, wait for
  `#start` to enable); see `docs/gotchas.md` for how to throttle.

## Rules

- The ride still waits for every character on it (`picks.pending`), and boot still awaits
  `riderDone` / `friendsDone` before the first frame.
- No time limit on any rider download; a failure is a warning and the mannequin in its own colours.
- Never dispose a worn character; dispose everything an evicted one owns.
- Tests: `tests/riderload.test.mjs` (order, the Save-Data / 2G rule and its missing-API case, last
  pick wins, per-body pending, the LRU, `keepSlots`).

## Not verified here

The real phone network (and how iOS treats a low-priority fetch), the first draw of a new character
on a real GPU (in software it is 330 to 460 ms the first time; it may hitch a frame on a phone, under
the stand-in's fade), touch feel, and memory on a phone (8.5 MB of bytes plus up to 7 built
characters' textures).
