# HUD scale on big screens

The owner, on a TV: "The text in the top left does not scale with screen size.  I am testing on my tv and that text is tiny."

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "The text in the top left does not scale with screen size.  I am testing on my tv and that text is tiny." (on a TV).
- **`--hud-scale`**: 1x on phones, up to 2.5x at 4K (README); why one CSS variable rather than another way: reason not recorded.
- **The 1080p pixel cap** for the TV's frame rate is an open question (`docs/next.md`).

## What it is

The in-ride HUD (speed top centre, the top-left stack: segment timer, battery, distance, health, TOP / BEST; `#fps`, `#warn`,
`#air` toasts and subtitles, `#hint`, `#lookHint`, the tutorial strip `#tut`) was fixed px. Now every size is
`calc(N px * var(--hud-scale))` in `index.html` (the HUD block, `#tut`).

`--hud-scale` is set on `:root` in steps keyed on the SHORT side of the viewport (`@media (min-width: X) and (min-height: X)`;
calc cannot divide lengths in the browsers we support, and `zoom` is not standard):

| short side (CSS px) | scale | | short side | scale |
| --- | --- | --- | --- | --- |
| up to 500 (every phone, either way) | 1 | | 900 | 1.75 |
| 501 | 1.25 | | 1000 | 1.85 |
| 560 | 1.3 | | 1100 (1080p is 1.85) | 2 |
| 640 | 1.4 | | 1250 | 2.15 |
| 720 | 1.5 (iPad 768: 1.5) | | 1440 | 2.35 |
| 800 | 1.6 | | 1700 (4K 2160) | 2.5, the cap |

About (short side / 390) ^ 0.7. At scale 1 every value is today's px, so 844 x 390, 874 x 292 and 390 x 664 are unchanged
(computed styles and screenshots compared before / after).

Edge margins: `--hud-ox` / `--hud-oy` = (scale - 1) * 2vw / 2vh, so a scaled HUD keeps at least about 2% off the edges (TV overscan);
each corner element is `max(calc(N px * scale), --hud-ox, env(safe-area-inset-*))`. Zero at scale 1.

## Must not break

- Phones: scale 1, no new pixel. The touch buttons (`#jumpBtn`, `.tbtn`, `#pauseBtn`, sticks) are NOT scaled: hit sizes.
- `hud.js` `_hpPlace` reads `--hud-scale` (the subtitle's max-width and the 68 px drop) so the grown health meter still clears `#air`.
- A new HUD font-size is `calc(N px * var(--hud-scale))`; `tests/hud.test.mjs` fails on a bare one.

## Not scaled

The title / menu screens (own fit rules, see `menu.md`).


## Menus on a big screen

Now scaled too, by their own `--ui-scale` (the launch page, the title-screen steps, Times, Ride over): `menu.md`, "Big screens". It does not follow `--hud-scale`: the menu steps are gentler (about short side / 620) because the menu's phone tiers read the real viewport.
