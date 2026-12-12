---
name: voices
description: Record new spoken lines for Trail Float - a new character's voice, more lines for a friend, a stranger's or a passer-by's shouts - with ElevenLabs, cut into the mp3 sprite and voices.json. Use when the owner asks for new dialogue, comments, noises, catch phrases or a voice for a new character.
---

# Voices

The table is `tools/voices.mjs`: `SCRIPTS` (style + lines), `EVENTS` (event of each line,
in order), `EL_VOICES` ("Name (voice id)"), `STRANGERS`, `PASSERS`. Everything else is
`tools/voice_add.mjs` (`--help`). Takes go in the scratchpad, never the repo.

## Steps

1. **Edit the table.** New lines go at the END of a speaker's script (a continuation take);
   never reorder or change old lines without re-recording that take. A continuation is take K,
   one more than the highest in use (friends 22-27 are `.2`, Rootbeer's catch phrase `.3`, his rut song `.4`). No voice yet: pick one
   with `creative_list_voices` and add `id: 'Name (voice_id)'` to `EL_VOICES`.
2. `node tools/voice_add.mjs prompt <id> [--from N --take K] [--tag "..."]` prints the exact
   `creative_generate_speech` arguments and the take file name. Check the budget first
   (`account_get_usage`; a take costs about its character count).
3. ElevenLabs: `creative_generate_speech` (`model_id` eleven_v4, the printed `voice_id`,
   `generations_count` 1, the printed `prompt`) ONCE, then poll `creative_get_flow_run_status`
   (flow_id, session_ids) until done; take the audio URL from its generations.
4. `node tools/voice_add.mjs fetch <id> <url> --dir <scratch>/takes [--take K]` (curl).
5. **The one manual step, words-cut takes only** (a continuation `--from N`, or any take whose
   lines are words, not hoots): a real transcription. In order: `creative_create_flow`;
   `creative_attach_reference_file` (`url` = the take's https URL, `flow_id`); `creative_transcribe_audio`
   (`model_id` eleven_scribe_v1, `flow_id`, `connect_from` [the node_id]); poll
   `creative_get_flow_run_status`; save `transcripts[0].words` (or curl `words_download_url`)
   as `<dir>/<take>.words.json`. About 70 to 80 characters a take.
6. `node tools/voice_add.mjs build <id> --dir <dir> [--cut words --from N --take K] --dry-run`, then
   without `--dry-run`. It cuts (gaps or words), builds the sprite, merges voices.json, copies
   the align / words files to `tools/data/voice_takes/`, and reports: other speakers unchanged,
   old lines not moved, sizes, `testsum chatter`. Commit the mp3, voices.json and those files.

## Wiring (a new kind of speaker; none needed for more lines of an existing event)

- New rider / friend: a full script in `EVENTS` order; `chatter.js` speaks for anyone with a
  voices.json entry (`useVoices`, `Chatter._can`), `rideVoices()` loads riders' sprites.
- New stranger: `STRANGERS` here + `STRANGER_VOICE` in `chatter.js` + `SHOUTS` in `passersby.js`.
- New passer-by voice: `PASSERS` + `PASSER_STYLE` here, `PASSER_VOICE` in `chatter.js`, `LINES` in
  `passersby.js` (the take speaks `passerScript(kind)`).
- New event: append to `EVENTS` (end only), give EVERY character its lines (`tests/chatter.test.mjs`
  requires each event of each character), a priority and trigger in `chatter.js` / `main.js listen()`.
- Update `docs/features/voices.md` (who has a voice, the ElevenLabs balance, any new rule; CLAUDE.md's Voices entry only if a must-not-break rule changed) and add the batch to `docs/voices.md` (voice, takes, cuts, cost, what was checked).

## Pitfalls

- The connector's "transcript" of a generated take is the PROMPT aligned to the audio (tags come
  back as words, times 0.1 to 0.3 s out): it proves nothing. Transcribe the attached mp3 (step 5).
- Never call a generation or transcription twice to retry: each call is charged. One take, then check.
- Node's `fetch` ignores the proxy: download with curl (`fetch` above does).
- Continuation takes append after existing lines so their sprite offsets do not move;
  `voices.mjs` rebuilds the whole sprite, so EVERY earlier take (`<take>.mp3`, `.align.json`)
  must be in `<dir>` too. Only the align / words files are kept in the repo (the mp3s are not):
  re-download earlier takes from their flow (note each new take's flow id in `docs/voices.md`), or the build stops.
- Hand-placed tags or pauses inside a line (`[short pause]`): edit the printed prompt before sending.
- Take prefixes: the Trooper's takes are named `mannequin.*` and the Mannequin's `trooper.*` (`TAKES`).
- Hoots ("Whooo!") do not transcribe as words: cut those on the pauses (`--cut gaps`, the default).
- A line can be redone alone: `<take>.patch<i>.mp3` + `.align.json` replaces line i.
- **No rebuild for any of the nine riders** (appended conversation lines, and hand edits in rootbeer's and gent's
  sprites: `docs/voices.md`). More lines for them: `node tools/voice_add.mjs append <id> --dir <dir> --from N --take K
  --cut words` joins the new lines to the END of the sprite without re-encoding it and adds them to voices.json
  (`--from` is the speaker's line count in voices.json; run it with `--dry-run` first and read the list). It suits
  any speaker whose earlier takes are gone. Undo: `git checkout` the sprite and delete the new entries from voices.json.
- The words cutter (`voices_align_el.mjs`) prints every line whose heard words differ from the script: read them all.
  A changed word: reword the script to what was said BEFORE appending. A groan, laugh or giggle is a sound, not a
  word, and can land in the wrong neighbour: check the gap with the take's loudness and set that line's
  `[start, end]` by hand in `<take>.align.json` (append uses an existing align file as it is).
- Conversations: the words are `CONVOS` in `src/chatter.js` (new ones at the END of the table, never inserted or
  deleted: a speaker's line i is their i-th turn through it), recorded as each speaker's next take (event `convo`);
  per-line direction tags with `prompt --tags <json>`. Two or three speakers; it plays when all of them are on the
  ride. Keep to the Cast in `docs/features/voices.md` (nothing invented about Rootbeer or HowLau); no place or
  feature in a line; a pair's conversation also plays with a silent third rider along. A second conversation for a
  pair changes numbers `tests/chatter.test.mjs` names (the pairs in its one-conversation test). Sprites are held compressed and decoded a line at a time (`src/voiceslice.js`); each stays at or
  under 3,000,000 B (`tests/chatter.test.mjs`, `docs/features/voices.md` "Sprite size").
- **Redo lines that already exist** (a new voice for them, or reworded text): `prompt --lines 0-21,34` for the take, then `node tools/voice_add.mjs redo <id> --dir <dir> --take K
  --lines 0-21,34 [--reworded 34] --cut words` (a real transcription; hand-set `[start, end]` in `<take>.align.json` for noises) joins the new audio to the END of the
  sprite and replaces those entries in place (same event and position). The old audio stays in the file unused. Take number K: one more than the highest saved for that file prefix.
- Nobody can hear the result here: say so; `node tools/soundlevel.cjs` only checks levels.
- **Never run `node tools/voices.mjs --help`**: it wipes `public/assets/voices/voices.json` to `{}`. If it happens, `git checkout` the file (and any sprite) and redo the append.

Audio generation is ElevenLabs only (owner, 2026-12-05: "Forget we ever used suno.  Eleven labs is all we should be using from now on"): never the Suno tools.
