# WebGPU prototype and the CPU-vs-GPU readout

The owner: "Are we using webgl or webgpu?" (WebGL: `THREE.WebGLRenderer`, `src/main.js`), then "I am not worried about
supporting older phones.   You don't think it has a lot of improved features like the imposters for distant trees and such?"
The game already has impostors for distant trees, in WebGL (`forest.js`); what WebGPU adds is compute shaders (culling and
instance lists built on the GPU, indirect draws) and a different, possibly cheaper, cost per draw call. The plan the
coordinating session proposed and was told to go ahead with: (1) find out whether the game is CPU-bound or GPU-bound on the
owner's phone and iPad, (2) a small prototype of GPU-driven culling for one layer, the grass, to show what it gains.

## The CPU readout (in the game)

The pause menu's **FPS** readout (key F) now has two more lines between the frame rate and the preset line (an
illustration of the format, not a measurement):

```
24 fps (worst 52 ms)
CPU 9.1 of 41.7 ms: GPU-bound
world 3.2 game 2.0 draw 3.9
high  2532x1170  1.06M tris  155 calls
```

`main.js` `frame()` times the JavaScript of each animation frame with `performance.now()`, only while the readout is on
(off: not one extra call). The parts, means over the same half second as the fps (`CpuMeter`, `src/fpsmeter.js`):

- **world**: `present()`'s world updates, from `terrain.update` to `env.update`: the ground tiles, the forest (culling, LOD
  cross-fades, instance buffers), the ground cover (grass and prop culling, instance buffers), water, structures, signs, ruts,
  landmarks, skills, wildlife, traffic, sky. This is the part a GPU-driven culling could take off the CPU.
- **game**: the rest of the frame's update: input, the simulation tick (board, friends, traffic logic), the HUD, sound.
- **draw**: `render()`: three.js walking the scene, sorting, setting uniforms and issuing the WebGL calls for every pass
  (shadows, the main pass, post). WebGPU's lower cost per draw would show here.

### How to read it

- Second line: **CPU ms** is all three added, **of N ms** the real time between frames (1000 / fps), then the verdict.
  Third line: the three parts. (Two short lines: on a phone held sideways the readout sits beside the speed digits. The
  preset line under them, older and wider, does run into the speed digits there: left as it was.)
- `smooth`: 55 fps or more: nothing to find.
- `CPU-bound`: the CPU ms is at least 75% of the frame interval, or more than a 60 Hz frame's whole 16.7 ms (Safari then
  snaps the frame rate to 30, so 20 ms of CPU shows as 30 fps with the CPU at only 60% of the interval: still the CPU).
  The JavaScript is what holds the frame rate down: a faster GPU would not help; less work in world / game / draw would.
  A big **world** share is what a WebGPU compute culling would remove; a big **draw** share is what WebGPU's cheaper draw
  calls (and fewer draws) would cut.
- `CPU and GPU`: 10 to 16.7 ms of CPU, under 75% of the interval: both are heavy; fixing either alone gains a little.
- `GPU-bound`: the CPU ms is well under both and the fps is still low. The GPU (pixels, shadows, post, overdraw of grass
  and leaves) is the limit, or the browser's own work outside our callback. Moving culling to the GPU would not make this
  faster (it adds GPU work); fewer pixels (Detail), fewer shadow casters, cheaper post would.
- `30 Hz cap`: the browser hands out a steady 30 frames a second (iOS Low Power Mode, some browsers) and the CPU is
  light: the frame rate says nothing about the work. Turn Low Power Mode off and read it again.
- Read it riding through a thick forest stretch and a meadow, on High, for a few seconds each, and send the two lines.
- Not counted: the browser's compositing, garbage collection between frames, and the GPU driver's work on its own thread.
  Safari can block inside a WebGL call when its command queue is full: that wait lands in **draw**, so a draw far over the
  others on a GPU-bound phone can be GPU time showing through.
- Headless here (software GL, Low, 320 x 160, autopilot at z 120), in the first format: `3 fps (worst 400 ms)`, CPU 12.0 ms
  (world 2.7, game 3.4, draw 5.9) of 391.6 ms: `CPU and GPU`. The software rasteriser is the real limit there (the GPU process, outside the
  callback); the verdict says "CPU and GPU" only because this desktop's CPU spends 12 ms in our JavaScript. It shows the
  lines work, not what a phone does.

Tests: `tests/hud.test.mjs` ("the CPU line", "the CPU verdict"). The rules: `cpuVerdict` in `src/fpsmeter.js`.
