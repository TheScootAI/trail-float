---
name: owner-quote-docs
description: Where owner quotes and feature write-ups go in Trail Float's docs, the CLAUDE.md size cap and how to verify nothing was lost. Use when adding or changing a feature, recording an owner decision, or when CLAUDE.md is over its cap.
---

# Owner quotes and feature docs

- **Owner quotes are binding: verbatim, never paraphrased, shortened or dropped.** A decision that binds the whole game goes in CLAUDE.md ("How the owner works"); a request about one feature goes in its `docs/features/<name>.md`, in quotation marks.
- **New feature**: the write-up in `docs/features/<name>.md` (what it is, the owner's request quoted, modules, test, rules that must not break), a row in CLAUDE.md's "Read first" table, each new module/test/tool in the Layout tree (`tests/docs.test.mjs` fails otherwise), and a line in `README.md`. No entry in CLAUDE.md itself.
- **Whole-game decisions** stay in CLAUDE.md word for word; when space is needed they move verbatim to `docs/features/decisions.md` with a short entry left behind.
- **Other prose** moved out of CLAUDE.md goes verbatim into a `## Moved from CLAUDE.md (<date>, verbatim)` block in `docs/rules.md`.
- **Cap**: CLAUDE.md must stay under 32,768 bytes (`wc -c CLAUDE.md`); it loads whole into every session.
- **Verify**: `node tools/testsum.mjs docs` and `node tools/docs_diff.mjs` (proves a reshuffle lost nothing). Doc merge conflicts: keep both sides.
