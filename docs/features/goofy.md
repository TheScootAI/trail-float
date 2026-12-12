# Goofy riders

The full text, moved verbatim from CLAUDE.md ("How the owner works"). The owner's decision and quotes also stay in CLAUDE.md, which wins if the two ever disagree. Paths are from the repository root.

- **Goofy riders** (the owner: "have Trooper and Ranger ride goofy"): right foot forward, chest facing the left of travel. `GOOFY` in `rider/rider.js` lists them; `Rider.goofy` is set from it by `main.js` (`setRider`) and `friends.js`. The pose solver only knows regular stance (left foot forward), so goofy is that stance seen in a mirror: `_pose` solves it for the mirrored board state (lean, steer and yaw rate negated, the board's tilt reflected), reflects every joint across the board's long plane and swaps left and right (and the two feet and their orientations), so a skinned character keeps its own anatomy. Ragdolls and getting up read the same joints, so nothing else changes. To make another rider goofy add the id to `GOOFY`.

The riding-straight motion (`idle.js`, `docs/features/rider-motion.md`) is stepped from the real sim before the mirror, and its head check is a facing angle signed by `travelSign` only, so a goofy rider looks back over the left (trailing) shoulder with nothing extra.

Stepping off at a stop (`docs/features/step-off.md`) goes through the same mirror: `OFF_FEET` is written for a regular
rider, and a goofy rider gets its mirror image. The 'side' step puts a regular rider's front foot on the heel side, the
left of the board seen from the chase camera (the owner: "i meant left!"), so a goofy rider's goes to the right of the
board, their own heel side; the ground under it uses `-cross` (`_ms`). The 'back' move (Trooper, Bolt) mirrors the same
way. After a quick stop riding switch (`StepOff.end` -1) the step is also mirrored fore and aft, so the foot that
comes off is the tail foot: a goofy rider's left.

### As CLAUDE.md had it (moved 2026-12-02, verbatim)

- **Goofy riders** (the owner: "have Trooper and Ranger ride goofy"): right foot forward. `GOOFY` in `rider/rider.js` lists them; the pose solver mirrors the board state and reflects the joints. Add an id to `GOOFY` to make a rider goofy. Details: `docs/features/goofy.md`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "have Trooper and Ranger ride goofy" (right foot forward), for variety among the riders.

