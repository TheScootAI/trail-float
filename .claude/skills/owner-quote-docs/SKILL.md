---
name: owner-quote-docs
description: Where owner quotes and feature write-ups go in Trail Float's docs, the CLAUDE.md size cap and how to verify nothing was lost. Use when adding or changing a feature, recording an owner decision, or when CLAUDE.md is over its cap.
---

# Owner quotes and feature docs

- **Owner quotes are binding: verbatim, never paraphrased, shortened or dropped.** Put them in the feature's CLAUDE.md entry, in quotation marks.
- **New feature**: a 3 to 6 line entry under Features in `CLAUDE.md` (what it is, the owner's request quoted, modules, test, rules that must not break, `Details:`), the full write-up in `docs/features/<name>.md`, a row in the "Read first" table, each new module/test/tool in the Layout tree (`tests/docs.test.mjs` fails otherwise), and a line in `README.md`.
- **Owner decisions**: stay in CLAUDE.md word for word; when space is needed they move verbatim to `docs/features/decisions.md` with a short entry left behind.
- **Other prose** moved out of CLAUDE.md goes verbatim into a `## Moved from CLAUDE.md (<date>, verbatim)` block in `docs/rules.md`.
- **Cap**: CLAUDE.md must stay at or under 61,440 bytes (`wc -c CLAUDE.md`); it loads whole into every session.
- **Verify**: `node tools/testsum.mjs docs` and `node tools/docs_diff.mjs` (proves a reshuffle lost nothing). Doc merge conflicts: keep both sides.
