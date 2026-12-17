# The owner's hill (z 1780 to 1840)

The owner (2026-12-17), sending an editor section (`tests/fixtures/section-owner-hill-1809.json`, as sent): "i want to add this hill here like this".

## What it is

One height point from the trail editor: the tread lifted 11.75 m at trail position s 1809.5, tapering to nothing
30 m either way (s 1779.5 to 1839.5), inside the zone z 1700 to 1900. The file's two world edits (every pump circuit,
grand hill 13) were the world's own numbers, so only the height point is laid. It is on every ordinary ride for
everyone, not only with `?section=`.

Measured (2026-12-17, `tests/ownerhill.test.mjs`):

- **Height**: +11.75 m at s 1809.5 over the base trail; the climb from the foot (s 1779.5) to the top is about 14.9 m,
  since the trail already climbs there.
- **Grade**: about 72% at the steepest going up (the bell's 61.5% plus the trail's own climb, around s 1795); about 50%
  at the steepest down the far side. Average 39% over the 30 m up. Under the editor's own warning (`SECTION_GRADE_WARN`
  1.07, the owner's 18 m over 30 m).
- **Step**: none. On the hill (s 1760 to 1860) no two surface samples 5 cm apart differ by more than the trail's own
  rocks and roots make; `STEP_MAX` 0.3 m is never met. The seesaw at 1883 has its deck's edges, as without the hill.
- **The climb takes speed and commitment.** The motor's most (`A_PEAK` 4.4 m/s^2) holds about 50% for good; the 72%
  stretch is climbed on momentum. Riding at a steady speed and leaning in full from the foot (z 1770): 16 mph rolls
  back, 17 mph crests at under 1 mph, 20 mph at about 3 mph, 22 mph at about 4 to 6 mph. Redwood climbs it the same
  (its 25 mph cap is not reached). A steady 13 mph without leaning in (the `section_check --ride` autopilot) stops at
  about z 1786 and rolls back, so `node tools/section_check.mjs tests/fixtures/section-owner-hill-1809.json --ride`
  says "NOT ridable" (its verdict without `--ride` is "ridable"). Skyline over 20 mph on the face can wobble off the
  rocks and roots at 1782, 1791 and 1798 (one run held at 22 mph and leaning in from z 1785 fell at 1790, cause `wobble`).
- **A stall is a tail fall, and the restart is over the top.** With the player's tail drag on (`sim.tailDrag`), a board
  that stops on the face rolls back and its tail digs: a fall, cause `tail` (13 mph steady: at z 1792; 16 mph leaning
  in: at 1800). `BoardSim.respawn` puts a tail fall above the face (`faceTop`): at z 1820, past the top, facing on.
  So a rider who cannot make it is set over it after one slow fall, never looped on the face. A fall on the face for
  another cause (a wobble at 1790) restarts there, rolls back and makes a second, tail, fall.
- **From a standstill**: full lean from z 1752 reaches 23 mph at the foot and crests at about 6 mph (Skyline and Redwood).
- **Start at**: before, the first skills checkpoint (the seesaw at 1883) started at z 1817.5, on the far face (standing still there
  is a tail fall in about 5 s), and the fourth landmarks one (the powerline at 1835) at 1762.9, 17 m before the foot. `checkpoints.js`
  `clearAt` now refuses a section's hill and the 20 m before it (`sectionHeightSpans()`): they start at 1751.6 and
  1753.6. No section laid: no change.
- **Friends** (`buddy.js`) ride over it behind a player holding 20 mph (they reach it at 24 to 25 mph, chasing after
  the steep drop at 1712), and behind a player at 13 mph who stalls.

## How it is laid

- `src/sectionload.js` `OWNER_HILL` (the document, height only) and `layOwnerHill()`: land.js `setSection(doc, { builtin: true })`,
  the same overlay `?section=` uses ("Sections" in `land.js`, `docs/features/editor.md`). The base world and every
  picker are untouched (they read the `base*` names), so nothing outside the zone moves, and nothing inside it is
  dropped or moved: every `trail*` list over z 1650 to 1950 is the same with and without (the steep drop at 1712 and
  its sign at 1687, the powerline at 1835, the seesaw at 1883, twelve rocks and roots, of which those at 1782, 1791,
  1798, 1809 and 1822 now sit on the hill, lifted with the tread). Trees, grass, animals and passers-by stand on the
  lifted ground (they sample the wrapped heights); none was hidden.
- `src/main.js` lays it right after the section and the tutorial are decided, before anything samples the world:
  not with `?section=` (one section at a time: an editor test ride replaces it), not in the tutorial's field, not on
  `?course=sidewinder`. **`?ownerhill=0`** rides without it. `window.__tf.ownerHill` has its report.
- **Records and trips go on**: `getSection()` is non-null with the hill laid; `editorSection()` (land.js) is null for
  it, and `segments.js` (no records on an editor test ride) and `tripplan.js` (no trips on one) read `editorSection()`.
  Stoke, finds and the odometer read main.js's `section` (`?section=` only), so they are untouched.
- The editor (`/editor/`) reads the base world, so it does not show the hill.

## Tests

`tests/ownerhill.test.mjs`: the document is the owner's height point; laid, nothing dropped, `builtin`; the height
and grades above; no step; every `trail*` list in the zone unchanged; with and without in child processes
(`tests/sections-world.mjs ... ownerhill`: the world outside z 1700 to 1900, the base world everywhere and every list
hash the same); the climb at 20 mph leaning in (Skyline and Redwood) and the 13 mph roll-back; main.js's gating; the
friends over it; a stall's tail fall and its restart over the top; no Start at spot on the hill, and full lean from
the nearest crests it. `sectionRidable` puts the built-in section back as built-in. (`tests/sections-world.mjs` now passes `treeDensity` and `openness` no out object: their third
argument is a pump circuit edit, which threw near the circuit at 1332.)

## Not verified

Frame rate and feel (no GPU): whether the climb feels right on the phone, and how the 50% descent rides with tail drag
when ridden the other way. Looked at one software-GL screenshot from z 1772 with and without: the trail climbs a
wooded rise ahead, trees standing on it.
