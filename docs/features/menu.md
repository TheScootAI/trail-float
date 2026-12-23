# The title screen in steps

**The launch page has no art style pick** (2026-12-23). The owner: "can remove the art style selections from the menu now, I think the default is all we would go with at this point." It is one centred column: title, turn notice (upright phones), Let's Float!, Learn to ride, the controller line, and Play full screen at the bottom. Keys and controller: up / down between the two buttons, Enter / Space / A / Start press (Let's Float! until moved). Step 1's Back button reads **Start page** (it read "Art style") and returns here (also while paused: it reloads). The older sections below that speak of tiles are history.

The launch page also has a smaller **Learn to ride** button under Let's Float!: Original look always, no style saved (`docs/features/tutorial.md`).
The launch page also has one small underlined "Play full screen" link at the bottom (`#launchA2hs`; the owner first got a phone-and-steps row there and said "It makes that screen way to crowded."): it opens a card (`#a2hsCard`) with a phone picture showing the game's own icon among grey ones and only this phone's steps (iPhone Safari "Share, Add to Home Screen"; Android "menu, Install app", plus an Install button when the browser offers one). Hidden when installed, embedded or on a computer; Enter, Space, Esc and a pad press close the card and never float. The Ride step's old `#a2hs` line is hidden at 340 px high. The pattern is Swarmfall's (the owner: "We just did a nice icon and instructions on swarmfall for the add to homescreen nudges"). Earlier: "Need to have the add to home screen on the opening screen too.  It is impossible to play in landscape in browser".

The owner, 2026-11-29, with a screenshot of the old one-screen title (portrait iPhone, Safari's
bars showing): "We need to rethink the selection process here. I am fine with it being the rider
selection step, the friends selection step, the ride settings step and then Let's Ride!"

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "We need to rethink the selection process here. I am fine with it being the rider selection step, the friends selection step, the ride settings step and then Let's Ride!" Four steps: rider, friends, ride settings, Let's Ride.
- **Why it must fit without scrolling** at 390 x 664, 844 x 390 and 874 x 292: the owner plays on a phone held sideways (about 844 x 390), and in a browser with bars (874 x 292); 44 px targets for thumbs.
- **Returning players open on step 4** (their picks are saved): reason not recorded beyond that.

## What it is

The title screen (`#menu` in `index.html`) shows one step at a time over the 3D backdrop (the
player's rider on a board, the friends behind, the camera orbiting):

1. **Rider**: the rider's name, big, with ‹ › arrows either side (they wrap round), and the nine
   riders as chips. The character changes behind as you pick.
2. **Friends**: "With Trooper and Gent" / "Solo ride" and the chips: Solo, then the nine. Any
   number up to `MAX_FRIENDS` 8 (every character but the player's own; it was two until 2026-12-05, the owner: "can you
   make it so I can select as many friends as I want to ride with me.  I want to see how it performs."); one more replaces
   the one chosen first, tapping one again drops it, Solo drops them all (`toggleFriend`). Three or more read "With
   Trooper, Gent and Bolt" / "With Trooper, Gent and 5 more" (`friendsText`: short enough for 292 px). `tf-friends` and
   `?friends=a,b,c` take any number (`parseFriends`: known names, each once; an old two-friend pick loads as it was).
3. **Settings**: Ride (Endless trail / Sidewinder (Downhill)), Controls (Redwood (Easy) /
   Skyline (Advanced)), Detail (Low / Medium / High / Ultra), Time (Day / Sunset) with FPS (pause menu only: `body.paused`) and
   Full screen, and the help for the chosen controls only (touch help on a touch screen, keys on a
   desktop; `.adv` is Skyline's lines, `.easyonly` Redwood's). Dropped under 340 px of height.
4. **Let's ride**: a summary (Rider, Friends, Settings: each a button back to its step; Times; Controls;
   Tutorial: **Learn to ride**, `#learnBtn`, which reloads into `?tutorial=1`: `docs/features/tutorial.md`), the
   tagline or the pause message, the iPhone add-to-home-screen hint, and the big **Let's ride!**
   button (`#start`).

**The rider shows above or beside the picks.** On the title screen (and paused) the scene is drawn
with a view offset (`camera.setViewOffset`, `menuView()` / `liftView()` in `main.js`; nothing in
the world moves): 16% of the height higher, so the rider stands above the chips held upright; held
sideways (width at least 1.4 times the height) the rider and friends steps put their picks in the
right 60% (`@media (min-aspect-ratio: 7/5)` in `index.html`, the same ratio) and draw the scene 20%
of the width to the left. Riding, and in `__tf.view()`, there is no offset. The frame the offset
changes, `present()` streams with `sync` on (`restream`): the culled instance sets only rebuild when
the camera moves or turns, and the offset moves the frustum without either. It snaps (no easing) on
Let's ride and on pause, under the menu's fade.

A boot's first frame is always such a whole one (`let restream = true`): a boot straight into a ride (`?play`, the tutorial, its Ride the
trail) never changes the offset, and without it the water, what it mirrors, the flowers and the shore stones came a cell or two a frame.

The header holds the title, four step tabs (`1 Rider`, `2 Friends`, `3 Settings`, `4 Ride`; tap
to jump, the current one ringed in the accent colour) and **Workshop**. The footer holds Back
(not on step 1), Next (not on step 4) and `#start` (on step 4; on every step while paused). The
build id sits under the footer.

## Where it opens

`firstStep` in `src/menuflow.js`:

- `?step=1..4` or `?step=rider|friends|settings|ride` wins (for screenshots and tools);
- then the step a reload came back to: a Detail, Time or Ride change reloads the page by design,
  and `backToSettings()` leaves `tf-menu-step` = `settings` in **sessionStorage** (read once and
  removed at boot), so you land where you were;
- then step 4 for a returning player (any of `tf-rode`, `tf-rider-pick`, `tf-friends`,
  `tf-controls` saved; `tf-rode` is set when a ride starts from the title screen): one tap rides;
- else step 1.

Pause (`pause()`) shows the same screen on step 4 with `#start` reading **Resume** on every step;
a rider or friends change there works as before, a detail / time / ride change reloads.

## The Ride button

One function owns its words and state, `syncStart()` in `main.js` via `startLabel`: "Loading
riders" (disabled) while a character the ride is waiting for downloads (`picks.pending`: the
current picks only; a stand-in shows meanwhile, `docs/features/rider-loading.md`), else
"Resume" when paused, else "Let's ride!". Enter / Space (`input.js` 'start') still start the ride
from any step; every button in `#menu` is blurred after a click so Space never presses it again.
Once the arrow keys or a controller have shown the focus ring, Enter / Space press the ringed button
instead (a tap or click hides the ring again). A controller: D-pad / left stick move the ring, A
selects, B goes back a step, LB / RB change steps, Y opens the Workshop, Start rides (from a step
without the Ride button it goes to step 4 first); a hint bar shares the build line while a gamepad
is connected. All of it: `docs/features/controller.md`.

## Rules

- Picks are bound by their data attribute only (`#riderPick button[data-r]`, `#friendPick
  button[data-f]`, `#controlsPick button[data-c]`, `#timePick
  button[data-time]`, `#quality button[data-q]`): the arrows, Solo, FPS and Full screen sit in or
  beside those containers. Bound to every button, the preset handler once saved "undefined".
- Inactive steps are hidden by `#menu[data-step=…]` CSS, not the `hidden` attribute.
- Every persistence key and URL parameter is unchanged (`tf-controls`, `tf-quality-v2`, `tf-time`, (`tf-course` is gone with the Ride pick),
  `tf-redwood-mph` (gone with the speed picker, 2026-12-03), `tf-rider-pick`, `tf-friends`; `?rider= ?friends= ?controls=
  ?time= ?q= ?play ?frames=`). New: `tf-rode`, `tf-menu-step` (session), `?step=`; `tf-volume`, `?volume=` (the Settings step's Volume slider, `docs/features/sound.md` "Master volume").
- `refreshMenu` is a no-op until it is set up (it is called from `setRider` / `setFriends`, which
  run before most of `boot()` is declared).
- Must fit, with no scrolling and 44 px tap targets: 390 x 664 (portrait iPhone with Safari's
  bars), 844 x 390, 874 x 292 (landscape with bars), 750 x 340, and a desktop. At 700 px wide and
  up the header is one line and the summary three cards in a row; under 520 px the tabs put the
  number over the name.
- **Controls** (the owner, 2026-12-03: "need to add what the controls are to the start screen and anywhere
  else we have controls listed"): the fifth tile of the Ride step's summary, so also on the pause
  screen. It opens the Times screen's panel (`#times`, `times.js` `showControls`) with every riding
  control from one table, `padnav.js` `controlsHelp(family, first)`: a controller in its family's
  names (PS5: ✕ or R2 jump, hold R1 look behind, L1 taunt, △ reset, Options pause), the keyboard,
  the touch screen; the device in use first (a connected pad, else a coarse pointer, else keys), the
  other two after it. The list scrolls inside the panel (D-pad up / down too); Back, B, Esc, P close
  it. Fits 390 x 664, 844 x 390 and 874 x 292 (the Ride step with five tiles too). The settings
  step's short key list also names G, R and P now. Pinned by `tests/padnav.test.mjs`.

## Checking it

`tests/menuflow.test.mjs` pins the order, Back / Next clamping, `?step=` parsing, where it opens,
the friends rule (against the old expression), the button's words and which navigation shows.
Screenshots: `window.__tf.menu.go(n)` (1 to 4) then `__tf.draw()`, with a touch context
(`hasTouch`, `isMobile`) so the touch help shows; the layout was checked numerically (no menu
scroll, every visible button inside the viewport and at least 44 px, no two overlapping) at every
size above, paused included. Not verifiable here: touch feel, iPhone safe-area insets (notch
padding uses `env(safe-area-inset-*)`), and Safari's bars themselves.

## Spacing rule

Touch targets keep real padding between text and border: tabs 10 / 12 px (8 / 6 in the upright
stacked layout, 56 px tall), chips, segmented picks, Workshop and Back / Next 10 to 14 px or more,
a number-to-label gap of 8 px (4 stacked). The menu's top padding is `var(--sat)` (the iPhone's
`safe-area-inset-top`, 0 elsewhere) plus 24 px; held sideways (max-height 480 / 340) plus 10 / 6 px.
Left and right insets are kept too. The FPS button shows only while paused (`body.paused`, set in
`pause()`, cleared in `start()`); F still toggles the readout while riding.

The Settings step also has **Start at** (checkpoints): `docs/features/checkpoints.md`. Its **Random**
choice uses the same four buttons (‹, the label, ›, and ›| which reads "Another random spot" there), so the
row, its 44 px targets, the controller's focus ring and the 844 x 390 / 874 x 292 fit are unchanged.

## Full screen (moved from CLAUDE.md, 2026-12-01)

- **Full screen.** iPhone Safari has no fullscreen API; in landscape its bars leave about
  874 x 292 CSS px. The page is an installable web app (`public/manifest.webmanifest`, `apple-*`
  meta tags, icons from `tools/make_icons.mjs`): from the home screen it has no bars. The title
  screen hints at that on iPhone, has a Full screen button where the API exists, and must fit
  292 px of height (`@media (max-height: 340px)` drops the control help).


## Ultra Lite (2026-12-01)

The owner: "do you do lower triangle trees and such in the distance to make the ones in sight more detailed?  I wonder if we had a few less trees and vegetagtion if I could run wiht the ultra graphics." then "sure, give it a try". A fifth Detail preset between High and Ultra, `ultralite` in `quality.js`: Ultra's shadow map (4096), anti-aliasing, light rays, parallax and detail ranges, with tree density 0.5 (Ultra 0.66), ground plants 0.85 (Ultra 1.3), pixel ratio 1.75 (Ultra 2; High 1.5), fewer wildlife (0.9). The Detail row's labels are Low, Med, High, Ultra Lite, Ultra and the buttons are tighter so five fit 390 px. Unmeasured on a phone: ask for the FPS readout on it.


Ultra Lite was REMOVED the same day (the owner: "ultra lite is still unplayable.  So no need for it."): the preset, its Detail button and the tighter button padding are gone; the labels are Low, Medium, High, Ultra again.

**Pause** (moved from CLAUDE.md): `pause()` shows the title screen on its last step with Resume everywhere.

## Turn your phone sideways, and sound (2026-12-01)

The owner: "When the player is in portrait mode tell them it is better to turn their phone sideways and play in landscape in the initial title screen. Use an animation to emphasize it as well.   Also sound is inportant"

- **`.turn` notice** (index.html, two copies: in `#launch` and at the top of `#menu`'s first step): "Turn your phone sideways for the best ride", an inline-SVG phone that rotates upright to sideways (`tf-turn`, 3.6 s loop, holds at both ends) with a glowing border (`tf-glow`). Shown only under `@media (orientation: portrait) and (pointer: coarse) and (max-width: 820px)`: pure CSS, so it goes the moment the phone is turned, and a tall desktop window never sees it. `#menu` shows it only on `data-step='rider'` (the first step, which a player who skipped the launch screen via `tf-launched` meets first). `prefers-reduced-motion`: a static sideways phone, no glow. A hint, never a gate: Let's Float! and Ride work in portrait.
- **Controller line** (`.snd`, `#launch` only, every orientation): "Best with a controller". The sound line ("Sound on, volume up: the ride sounds great.", with its pulsing speaker, and before it the iPhone silent-switch tip: "And remove the silent switch on? Text") was removed; the owner: "I think you can remove the sound text on the opening screen too to remove clutter." The launch tap is still the audio gesture (`audio.js` untouched).
- Checks: 390 x 664 portrait (launch and first step fit, no scrolling), 844 x 390, 874 x 292 (no notice), 1280 x 720 (no notice). `tests/menuflow.test.mjs` pins the markup and the CSS rules (media query, reduced-motion).

## The launch page loads first, and picks the art style (2026-12-03)

The owner: "On the first start page that just had the Click to Float button, we can add in the different art styles to select to load up.  Can we load that screen real quick and then load the rest of the app after with the correct textures." and "I just want 1-6, not 7 and 8." Full plan and what is built: `docs/features/art-styles-plan.md`.

- `#launch` is the PAGE's own now: static markup shown from the first paint (not `hidden`), its CSS in `<style id="launch-style">`, its behaviour in two inline scripts in `index.html`. `main.js` has no launch code; the game's code is only asked for after Let's Float! (or at once on a skipped load).
- Order: title, turn notice, **Art style** tiles (`#stylePick`: Original, Low-poly, Pixar, Cartoon (Storybook and Watercolour removed 2026-12-05: two rows of 2); a style not ready is `disabled` and reads "soon"; they mirror `STYLES` in `src/styles.js`, `tests/styles.test.mjs`), Let's Float!, sound line. Two columns, two rows at every size (it was three columns for six styles); the label is dropped under 340 px of height.
- Skipped exactly as before (`?play`, `?nolaunch`, `?frames=N`, sessionStorage `tf-launched`; `?launch` forces it): the rule's one copy is the inline script before `#launch`. A tool's URL needs one of those or the game never loads (every tool in `tools/` has `frames` or `play`).
- `html.tf-go` swaps the launch page for the loading screen (`display`, no fade). `window.__tfLaunch` = `{ skip, by: 'skip' | 'tap' | 'key' | 'pad' | null }` (a `style` field went with the tiles).
- Keys: left / right (up / down) pick a tile, Enter / Space float. Controller: D-pad or left stick left / right, A (Cross) or Start (an inline poll: `padnav.js` is not loaded yet). The ring shows once keys or a pad are used (`#launch.kb`).
- Sound: a tap or key on this page makes the `AudioContext` inside the gesture (`window.__tfAudio`), and `Sound.start()` adopts it at boot, so a ride started by a controller button still has sound. A controller press is no gesture, as before.
- Checks (numeric, with the game's code never answered): 390 x 664 (touch, notice showing), 844 x 390, 874 x 292, 1280 x 720: no scrolling, seven buttons inside the viewport, 44 px or more, none overlapping.

## Back to the launch page (change the art style)
Since 2026-12-23 the button reads "Start page" and there is no style to change (above). As it was: the art style is built in at boot, so it can only change on a reload. On the title screen's first step (Rider) the Back button is shown and reads "Art style" (the owner: "Need a way to back out to the main menu to change art style."): it reloads with `?launch` (the launch page shows whatever was launched before, the saved pick selected; an address's `?style` is dropped). main.js removes `?launch` from the address once the game starts, so a later quality or time reload is not sent back. `navFor` is unchanged (Back is still hidden on step 0 there); `goStep` in main.js adds the exception.

## Settings step: no help block, an info button
The key and touch help that filled the lower half of the Settings step is gone (the owner: "This is too busy. Just have an info button to tap and show a modal with the controls to remove that whole section."). An italic "i" button (`#controlsInfo`, in the Controls group) opens the same Ride controls modal as the Ride step's Controls row (`openTimes('controls')`, `controlsHelp` in `padnav.js`: the device in use first).

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Title screen steps":

```text
(the owner: "We need to rethink the selection process here. I am fine with it being the rider selection step, the friends selection step, the ride settings step and then Let's Ride!") `src/menuflow.js`, `index.html`, `main.js` `goStep`; `tests/menuflow.test.mjs`.
```

## Launch page tightened for four tiles (2026-12-07)
The owner, with a TV screenshot (about 1000 x 460 CSS px at 2x): "Can tighten this up now that there are less options." The sideways-phone layout (`max-height: 480px`, wide) was a 0.8fr / 1.2fr grid sized for six tiles, leaving a big gap. Now `auto auto` columns, centred (`justify-content: center`), gap `clamp(24px, 5vw, 72px)`, the tile block 296 px wide, growing to `clamp(296px, 34vw, 372px)` from 360 px high. Order, focus rows and keys are unchanged. Checked at 1000 x 460, 1160 x 480, 844 x 390, 874 x 292 (no scroll).


## Big screens (2026-12-12)

The owner, on a TV: "The text in the top left does not scale with screen size.  I am testing on my tv" (the HUD half is `hud-scale.md`; the launch page and these menus were still fixed px, small at 1080p).

`index.html` sets `--ui-scale` on `:root` in steps keyed on the SHORT side of the viewport (like `--hud-scale`), and `#launch, #menu, #times, #rideOver { zoom: var(--ui-scale); }`:

| short side (CSS px) | scale | | short side | scale |
| --- | --- | --- | --- | --- |
| up to 699 (every phone, either way, and a small tablet) | 1 | | 1100 (1080p is 1.6) | 1.75 |
| 700 | 1.1 | | 1250 | 2 |
| 800 | 1.3 | | 1440 | 2.3 |
| 900 | 1.45 | | 1700 (4K 2160) | 2.8 |
| 1000 | 1.6 | | | |

About short side / 620: whatever the screen, the menu lays out in a viewport of 600+ short-side CSS px (`tests/hud.test.mjs` pins `w / scale >= 600`). That matters because the phone tiers (`max-height: 480px`, `340px`, `min-aspect-ratio`) read the REAL viewport, not the zoomed one, so a step must never lay the menu out in less room than the roomy (untiered) layout was made for. At scale 1 nothing changes: 390 x 664, 844 x 390 and 874 x 292 are the same pixels as before (screenshots compared). `zoom` is standard CSS now (Chrome, Safari, Firefox 126+); a browser without it shows the old small menu. In a zoomed overlay `getBoundingClientRect` and `clientWidth` are in zoomed units (the overlay fills the viewport: `clientWidth` is viewport / scale); nothing in the game reads them for these screens.

Checked headless at 1920 x 1080 (launch page, Rider, Settings, Ride steps) and at the three phone sizes; touch and a real TV were not. The Workshop is its own screen and has its own sizes (`workshop.md`).
