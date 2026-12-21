---
name: playtest
description: Verify a change to Trail Float actually works - run the headless tests, drive the game in headless Chromium through window.__tf, and look at screenshots. Use after any change to physics, rendering, the rider, world generation or controls, and before telling the owner something works.
---

# Playtest a change

The container has no GPU. Chromium renders with SwiftShader (software GL) at far below
1 fps, so you verify by **stepping the simulation and rendering single frames**, never by
watching it run.

## 1. Headless tests (for what you changed)

```bash
node tools/testsum.mjs physics jump    # the patterns for the files you changed, a few lines out
```

Run the whole suite (no pattern, about 5 minutes) only when the owner asks. Owner rule (verbatim): "You do not need to run the full test suite every time you push to main. We are building, so it is more important to get things in my hands to test than to make it perfect. It is fine to push to main after just testing the change you made."

The suite covers ride feel (top speed, pushback, nosedive, coasting), steering direction forward
and switch, jumps, bonk timing, drops, obstacle crashes, the ragdoll, the world functions
and which stick does what (gamepad and touch). If you changed
behaviour on purpose, update the expectation in `tests/` in the same change.

## 2. Screenshots (anything you can see)

`tools/shotset.cjs` starts Vite on a free port, takes every view, stops it, and prints only
console errors / warnings, script results and the PNG paths (`--help` lists the view fields:
`q`, `title`, `size`, `js`, `view`, `workshop`, `orbit`, `wait`). In a fresh worktree run
`bash tools/wt-setup.sh` first (links node_modules).

```bash
node tools/shotset.cjs '[{"name":"title","title":true},
  {"name":"z300","q":{"z":300,"q":"low"},"js":"t.run(2, { speed: 7 }); return t.sim.v"},
  {"name":"bench","workshop":true,"orbit":[0.6,0.2]}]' --out <scratchpad>/shots
```

Views can also be a JSON file. `js` is an async function body with `t = window.__tf`; `view` is
`{ "from": [x,y,z], "to": [x,y,z] }`. Default size 844 x 390 (the owner's phone). For a
running server pass `--base http://localhost:5173/`; `tools/shot.cjs` is the one-shot version.

Then **open the PNG with the Read tool and look at it.** What to look for (failed captures, the
views a change owes, before / after with `tools/imgdiff.mjs`, light, scale): `looking.md` next to this file.
Put all the views in one `shotset.cjs` call: one dev server and one browser for the lot.

URL parameters:

| Parameter | Effect |
| --- | --- |
| `frames=N` | Stop the render loop after N frames. Required, or the screenshot times out. |
| `play` | Skip the menu |
| `step=1..4` | Open the title screen on a step (rider, friends, settings, ride); `t.menu.go(n)` switches step, then `t.draw()` |
| `z=1600` | Start that far along the trail |
| `q=low\|medium\|high\|ultra` | Force a detail preset |
| `rider=michelle\|rootbeer\|trooper\|gent\|bolt\|ranger\|pixie\|howlau\|mannequin` | Force a rider |
| `friends=trooper,gent` | Who rides along (up to eight; `friends=` for a solo ride). Default: HowLau and Gent (the next in line if one of them is the rider) |
| `auto` | Autopilot rides the trail |
| `nopost` | Bypass post-processing |

Drive the game with `window.__tf` (in a view's `js`, it is `t`):

```js
const t = window.__tf;
t.run(5, { speed: 8 });                  // 5 s on autopilot at 8 m/s, then draw one frame
t.run(1, { thr: 1 });                    // autopilot steering, full forward lean
t.run(2, { input: { thr: 0.5, steer: 1 } });   // raw input, no autopilot
t.run(0.25, { thr: 1, render: false });  // step without drawing (fast; use in loops)
t.view([x, y, z], [tx, ty, tz]);         // one frame from a free camera
t.chase.distBase = 2.6;                  // camera distance; t.chase.orbit = radians to look around
t.sim                                    // BoardSim: v, x, z, crashed, crashCause, pushback...
t.rider, t.forest.stats, t.cover.layers, t.renderer, t.camera
t.friends.slots[i]                       // { name, buddy (state, gap, sim), board, rider }; t.friends.active = the riding ones
t.say(0, 'otherFall', 2)                 // friend slot 0 (or 'player') says that line now: plays it and shows the subtitle
t.chatter, t.sound.voiceLines            // who says what (chatter.js); the characters whose voice sprite has decoded
t.input                                  // Input: call t.input.poll() to read sticks held via CDP touch events
```

Recipes for one feature at a time (crashes, friends, voices, places, mountains, signs, landmarks, berms, workshop, skills
features, steeps, wildlife, traffic, culling, draw calls): `recipes.md` next to this file; search it for the feature. Where a
feature is: `node tools/where.mjs <kind>` (`kinds` lists them).

## 3. Read the console lines `shotset.cjs` / `shot.cjs` print

Shader compile errors and `[pageerror]` lines appear there. A patch that silently failed
logs "… patch did not apply".

## 4. Say what you could not check

Frame rate on real hardware, audio, touch and gamepad input can't be exercised here. Tell
the owner which of those a change touches, and that it is untested.

## 5. Report what was observed, not what should be true

Keep four kinds of claim apart, each with its evidence:

```
Ran:         <command> -> <its summary line>   (e.g. testsum: N passed, 0 failed)
Looked at:   <full PNG path> -> what it shows, one sentence each
Measured:    <number> by <how>, against <threshold or tolerance used>
Not checked: <frame rate / audio / touch / gamepad this change touches>; anything else not observed, and why
```

A test written but not run, a build that succeeded, or code that "should" draw something is not a
result. If a check could not run (tool missing, host blocked), say so; never fill the gap with a guess.
