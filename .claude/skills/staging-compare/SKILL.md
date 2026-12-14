---
name: staging-compare
description: Try a Trail Float change without touching the owner's live game - build the branch in its own worktree, publish it as a separate private artifact, A/B it with a URL flag and send a baseline | mine | other comparison sheet. Use for look or feel experiments the owner has not approved yet.
---

# Staging compare

1. **Own worktree**: `git worktree add .claude/worktrees/<name> -b <name> gamefeel`, `bash tools/wt-setup.sh`. Gate the change behind one flag with a URL off switch (`?<flag>=0`).
2. **Look at it**: `node tools/shotset.cjs <views.json> --out <scratchpad>/<name>` for baseline (flag off) and mine (flag on); for a third look ("other", e.g. a reference build) shoot it the same way. Same views, same size.
3. **Sheet**: montage the PNGs side by side, `baseline | mine | other`, one row per view, labelled (a small node script with `sharp`, as `tools/imgdiff.mjs` imports it). `tools/imgdiff.mjs <A> <B>` gives the numbers. Open the sheet and look before sending it.
4. **Publish separately**: commit, `node tools/ship.mjs --no-test --all`, then the Artifact tool with NO `url` (a new private artifact), `file_path` `<worktree>/dist/artifact.html`, `root` `<worktree>/dist`, the FULL files list from ship (never `index.html`). Never `--mark-published`, never `--push`: the live artifact and its ledger stay untouched.
5. **Send** the sheet and the links: the staging try-it link with its build id, and the live link for comparison, plus the flag URLs (`?flag=0`).
6. **Merge only when the owner says**: then into `gamefeel`/`main` with the `merge-branch` and `publish` skills (targeted tests only).

Say what cannot be judged here (frame rate, sound, touch, gamepad). Only the default (Original) art style matters now.
