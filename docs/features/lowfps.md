# Low frame rate warning

The owner: "can you give the player a warning that the frame rate is low and they should adjust the settings?"

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "can you give the player a warning that the frame rate is low and they should adjust the settings?"
- **A notice, not a preset change**: presets need a reload (`quality.js`) and `adapt.js` already sheds load on its own ladder; that this is why a notice was chosen is not written down (reason not recorded).
- **Its threshold and timing**: as recorded in this doc; the exact values' reason not recorded.

## What it does
When `adapt.js`'s ladder has nothing left to shed (last rung) and the game is still slow, a note
shows centre-screen under the speed, in the subtitle style (`hud.notice`, the `#air` element, no new look):
"Low frame rate. Try Detail: Medium (title screen, ride settings), or turn off Low Power Mode". Detail (`button[data-q]`,
key `tf-quality-v2`, `quality.js`) lives on the title screen's ride settings step, reached from the
pause menu; a preset needs a reload. The note names the next Detail down (`lowerDetail`: Ultra to
High, High to Medium, Medium to Low). On Low there is nothing lower, so it never shows (Ultra Lite is removed; never offered).

## Rules
- `LowFps` (in `adapt.js`, pure, `tests/lowfps.test.mjs`): fires when the average frame rate over a
  6 s window is under 32 fps (a rAF cap of 30, as in iOS Low Power Mode, is caught; the note says so), counted only on the last rung, not `adaptive.ignore > 0` (loading,
  respawn fade, resize), and not during a fall, a respawn or a tutorial card. Frames over 0.25 s
  (a hidden tab) are not counted. Leaving the last rung, a hold or a fall restarts the window.
- Once per session: `sessionStorage` `tf-lowfps` holds the preset it was shown for; a different
  preset (the player changed Detail, which reloads) re-arms it.
- Never blocks input; the note fades after 8 s (`LOWFPS_MS`). A spoken line's subtitle or a toast may
  replace it sooner (it only shows once).
- Not run under `?frames=` (screenshots).

## Preview
`?lowfps=1` shows the note 4 s into a ride, without slow frames (not on Low). Clear
`tf-lowfps` in sessionStorage is not needed: the preview ignores it.

## Not verified
No GPU here: the real frame rate, and so whether 32 fps over 6 s is the right trigger on the owner's phone, is unmeasured.

Once the ladder is spent and the average stays under 32 fps for 6 s riding, a note names the next Detail down. Again after a Detail change; `?lowfps=1` previews (moved here from CLAUDE.md).

## Must not break (moved from CLAUDE.md, 2026-12-10, verbatim)

Must not break: once per session; never on Low or in a fall.

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Low frame rate warning
(the owner: "can you give the player a warning that the frame rate is low and they should adjust the settings?") `adapt.js` `LowFps`, `hud.notice`, `main.js`; `tests/lowfps.test.mjs`.
Details: `lowfps.md`.
