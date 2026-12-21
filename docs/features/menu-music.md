# Menu music

The owner: "Add some menu music". Standing decision, 2026-12-05: "Forget we ever used suno.  Eleven labs is all we should be using from now on" (all audio generation is ElevenLabs only).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Add some menu music"; "Forget we ever used suno.  Eleven labs is all we should be using from now on" (all audio is ElevenLabs only); "Music should start on the art style select screen" (its first tap, where a browser allows sound).
- **Not verified**: nobody has heard it here (no speakers); regenerating was offered and not answered (`docs/next.md`).
- **The level**: matched to the voices' loudness (this doc, "The level"); reason for the exact value as recorded there.

## What plays when
- `src/menumusic.js` (pure, `tests/menumusic.test.mjs`): `musicTarget(state, {tutorial})` is 1 on the title screen (`'menu'`, all four steps) and in the Workshop, 0 while riding, paused, on the Ride over screen and in Learn to ride. `fadeStep` moves the level at 1/`MUSIC_FADE` (1.5 s) a second, monotonic, bounded 0..1.
- `main.js update()` calls `sound.music(musicTarget(...), dt)` every frame (one line). The Workshop's own frame branch does not call it: the music keeps its level there.
- `Sound.music` (audio.js): nothing until `sound.start()` has built the context (the first tap: browsers refuse autoplay), then it fetches `assets/music/menu.mp3` (the first menu frame after that: the title screen is already up), plays it from a blob URL through an `HTMLAudioElement` (`createMediaElementSource`), so memory stays about the file size (1 MB) and no decoded PCM is held. Paused once faded out. A failed fetch or a refused element is silence, never an error.
- **From the launch page** (the owner: "Music should start on the art style select screen"): the launch page (`#launch`, the art style tiles) is static HTML whose inline script runs before any game code is fetched. Its `audio()` (run in every tap or key there: a tile, Let's Float!, Learn to ride, and any `pointerup` / `touchend` / `click` / `keydown` while the page shows) makes `window.__tfAudio` and then calls `music()`: the mp3 is fetched as bytes (on the page's `load` event, or at the first tap), and on the first tap after that an `HTMLAudioElement` from the blob plays through `createMediaElementSource` -> a gain ramped 0 to `level x ?music= x master` over `fade` -> a default compressor -> the destination (the game's route has `LEVEL` and its compressor at the same points, so the level matches). The bytes not there yet: it starts when they arrive (or at the next tap, if the browser refuses a play outside one). A controller press is no gesture: nothing starts. `?music=0`: nothing is fetched or played. All of it sits after the skip line, so `?play` / `?nolaunch` / `?frames` / `tf-launched` behave as before (the music starts on the title screen).
  - Its numbers are a copy in the inline script (`var MUSIC = { url, level, fade, master }` and `musicMult`, the game's code is not on that page); `tests/menumusic.test.mjs` reads `index.html` as text and holds them equal to `MUSIC_URL`, `MUSIC_LEVEL`, `MUSIC_FADE`, audio.js `LEVEL` and `musicParam`.
  - It leaves `window.__tfMusic = { el, gain, comp, ctx, t0, taken }`. `Sound.music`'s first call (`_musicAdopt`, before the target check) takes it: the same element and gain (no restart, no second copy, nothing fetched), the gain unplugged from the launch compressor and plugged into the game route (duck -> `LEVEL` -> `this.out`), the level carried on from `(currentTime - t0) / MUSIC_FADE`. Then the normal fades: it plays through the loading screen and the title screen; Learn to ride (target 0) adopts it and fades it out. On another context (should never happen) it is paused and the game loads its own as before. `tests/audio.test.mjs` pins the adoption.
  - `main.js` also calls `sound.start()` at boot when `window.__tfAudio` exists (a tile tapped, then a controller's A), so the music is adopted then too.
- Route: element -> gain (`MUSIC_LEVEL` x `?music=`) -> its own duck gain (`_duckBack` ducks it with the bed: `DUCK` 0.4 under any spoken line, the siren's duck) -> a gain at `LEVEL` -> the compressor. It goes ROUND the master's pause mute on purpose: the title screen after a ride is "paused" (`setPaused(true)`), and the music must still play there. `hide()` still silences it (the context is suspended).
- No sound on / off control (the owner removed them). `?music=0` turns the music off, `?music=<n>` multiplies `MUSIC_LEVEL` (0 to 4): for tuning by feel.

## The level
`MUSIC_LEVEL` 0.25 in `menumusic.js`. The file is about -17.4 LUFS (peak -1.8 dBFS); spoken lines are `VOICE_RMS` 0.11 (about -19 dBFS) before the master, so the music sits about 11 dB under a voice, and 4 dB further under it while one is spoken. Nobody has heard it: tune by feel.

## The file
`public/assets/music/menu.mp3`: 76.07 s, 44.1 kHz stereo, 112 kbps, 1.07 MB. The service worker serves it like every other file (the manifest lists every file in `dist`; the page `fetch`es it, so it is stored and kept; no time limit on the download).
- Generated with ElevenLabs `eleven_music_v2_5` (flow N6xKXJxQxfyOt7YznLxY), 2 candidates in one call, 900 credits each (1800 credits, about 33 US cents). Prompt: "Relaxed but upbeat instrumental indie folk with a lo-fi shimmer, about 80 seconds. Warm fingerpicked acoustic guitar leads, light brushed percussion and soft shaker at a mid tempo around 100 BPM, gentle warm bass, and a little airy analog synth pad with subtle shimmer. Adventurous, sunny and chill, like a bike ride through a forest trail. Steady energy throughout, no big build or climax, no vocals, ends in a way that loops smoothly back to the start." The tool's "Instrumental" switch showed Off (lyrics auto): the prompt alone asked for no vocals; nobody has listened to check.
- Candidate A (ended in 0.6 s of silence, -13.8 LUFS) was kept out; B (80.04 s, -15.7 LUFS, no silence, steady) was used. Both stay in the ElevenLabs flow.
- Loop: the last 2 s were crossfaded (`acrossfade`, quarter-sine curves) into the first 2 s, and the file starts at 2 s in, so the end runs into the start with no cut (a 2 s-shorter file than the take). Then -2.3 dB and a limiter at 0.89, mp3 112 kbps. The `loop` attribute of the element repeats it; browsers can leave a small gap at an mp3 loop point (encoder delay), unverifiable here.

## Must not break
- Never plays while riding, paused, over or in the tutorial; never a mute button; starts only after the first tap (on the launch page when it shows).
- One copy: the launch page's element is adopted, never restarted; the inline numbers equal menumusic.js (test).
- Audio generation is ElevenLabs only (no Suno).

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Menu music
(the owner: "Add some menu music"; "Forget we ever used suno.  Eleven labs is all we should be using from now on": all audio is ElevenLabs only; then "Music should start on the art style select screen": its first tap, `index.html`; `Sound.music` adopts it.) `menumusic.js`, `audio.js`, `music/menu.mp3`; `menumusic.test`.
Details: `menu-music.md`.
