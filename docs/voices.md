# Voices: how they were recorded

Moved out of `CLAUDE.md` (Features, "Voices" has the rules the game keeps): the full log of each
recording batch as written at the time, with the voices used, the cuts, the transcription checks,
the ElevenLabs flows and the credits each cost. The running credit figures are as each batch left
them; the current balance is in `CLAUDE.md`.

- **Voices** (the owner: "dialog voices for things like when people fall to make comments and
  such, or fun noises when people bonk etc. Use all the onewheel lingo"). Friends comment
  ("Yard sale!", "Send it!", "Feel that pushback? Ease off!") and everyone makes noises (ouch at
  a wipe-out, hup on a bonk, whoo after big air). **Who has a voice** (`public/assets/voices/voices.json`,
  checked 2026-11-29): the nine riders `michelle trooper gent rootbeer bolt ranger pixie howlau mannequin`
  (28 lines each, Rootbeer 30 with his catch phrase and rut song), the strangers `parkranger` (6) and `karen` (7), and
  the trail traffic `hikerf` `hikerm` (17 entries each), `biker` (10), `kidgirl` `kidboy` (15) and
  `wheeler` (10). **ElevenLabs budget** (account usage read 2026-11-29): creator tier, 6,958 of 128,620
  characters used this month, 121,662 left, next refill 2026-12-29; the running figures quoted below are
  as each batch was recorded. The first 22 lines of michelle, trooper, gent, rootbeer, bolt and mannequin were Suno speech takes until 2026-12-12 (re-recorded in ElevenLabs: "Re-record the first lines" below; pixie, ranger and howlau are ElevenLabs throughout, `EL_VOICES`), cut by
  `tools/voices.mjs` into one mono mp3 sprite per character, `public/assets/voices/<id>.mp3`,
  indexed by `voices.json`: `{ id: { file: 'voices/<id>.mp3', lines: { event: [{ t, d, text }] } } }`
  (`t`, `d` seconds into the sprite; `d` is also how long the speaker is busy). The Trooper and the Mannequin swapped voices on request ("I feel the mannequin voice and the trooper voices are reversed"): `TAKES` in `tools/voices.mjs` builds the Trooper from the deadpan-robot takes and the Mannequin from the skater-dude takes. Change a line in
  `tools/voices.mjs`, not by hand (one line can be redone alone with a `<id>.patch<i>.mp3` + `.align.json` beside the takes: line i of the script is replaced; Gent's "Chin up, old sport! Float on!" is such a patch, tightened to a natural flow). `chatter.js` decides, `Sound.say()` plays a segment through
  the same graph as everything else (so mute, pause, `unlock()` and the silent switch apply), panned
  to where the speaker is and quieter with distance, and `hud.say()` shows `Name: "line"` as a
  subtitle that the "Bonk!" / "X is down" notes cannot overwrite while it lasts. Rules, all for
  sparseness (the grit must not be buried): one speaker at a time; priority falls > water >
  bonk / air > passed / chase / pushback / start, a higher one drops pending lower ones (steep-drop talk sits between bonk / air and the chat: see below); quiet
  gaps and per-event cooldowns (a bonk is commented on about one time in three or four, never
  within 8 s of the last); never the same variant twice running; a friend further than 40 m, or
  lying down, says nothing; the player's own character only makes noises (and Rootbeer's catch phrase,
  below); solo rides only have those; nothing in the menu or paused. Who speaks is decided when the line is due, not
  when the event happened. Pinned by `tests/chatter.test.mjs`. Sprites load after the title
  screen, only for the characters on this ride (again when the pick changes), decode once the
  Ride tap has made the audio context, and a failure is a warning and a silent ride. Each sprite
  is normalised on decode (`VOICE_RMS`, `VOICE_PEAK` in `audio.js`): with `LEVEL` a line sits
  about 1 dB over the riding mix at the compressor, peaks 0.84 to 0.91. Nobody has heard them on
  a phone yet. `__tf.say(who, event, variant)` plays a line and shows its subtitle; `__tf.chatter`
  is the decider. In headless screenshots CSS transitions do not advance: set
  `style.transition = 'none'` on `#air` to see a subtitle.
  **Slow poke and steep drops** (recorded 2026-11-29): six more lines a character, lines 22 to 27
  of the script (`MORE` in `tools/voices.mjs`): `slowpoke` x2 (a friend who pulled over a long way
  ahead, when the player arrives), `dropWait` x2 (a friend standing at the lip: one as they stop,
  the other variant 5 s after it ends if they are still there, checked through `ctx.ponder`),
  `dropGo` x1 (rolling in alone), `dropCheer` x1 (the player dropped in first; any friend).
  Priority `P_DROP` 1.5: above the chat, below a trick or a fall. `main.js` `listen()` raises the
  drop events from `buddy.ponder`. They are a **continuation take** per character, appended after
  the 22 lines so none of those moved in the sprite (`<take>.2.mp3`; the Trooper's is
  `mannequin.3`, the Mannequin's `trooper.2`, because of `TAKES`). ElevenLabs `eleven_v4`, one
  generation each with a direction tag per line, voices in `EL_VOICES`: Pixie, Ranger and HowLau
  keep their own voice (Candy, Steven, Mike Deez); the other six were Suno takes and now speak
  these lines in a different, similar voice (Michelle: Lana; Trooper: Sigma Centauri; Gent:
  Timothy Pemberton Smythe; Rootbeer: Mason Reed; Bolt: Retro Robot; Mannequin: Jerry B. surfer
  dude). Nobody has listened to whether the change of voice jars. **The cuts:** the "transcript"
  the ElevenLabs connector returns for an eleven_v4 take is the prompt aligned to the audio (the
  direction tags come back as words), so it times words but proves nothing about what was said,
  and its times were 0.1 to 0.3 s out (clipped first and last sounds). `tools/voices_align_el.mjs
  <id> <words.json> <out> 22 <take.mp3>` drops the tags and snaps each cut to the quietest moment
  of the gap, then each line to its first and last sound (without the first-line argument it
  expects the whole 28-line script). For a real transcription attach the take's mp3 to the flow as
  a plain asset (`creative_attach_reference_file`) and transcribe that node (about 70 to 80
  characters a take): done for all nine, every take said its six lines word for word, no
  direction tag was spoken, and every word lies inside its line's cut. Rootbeer's "You first,
  buddy." and the Mannequin's "Bro, I grew a beard waiting!" carry the [chuckles] / [laughing]
  sound with them. Cost 2,053 characters for the takes and 661 for the checks; 125,906 of the
  month's 128,620 were left, next refill about 2026-12-29.
  **The strangers' shouts** (recorded 2026-11-29): two more sprites, `parkranger.mp3` (6 lines, event
  `ranger`) and `karen.mp3` (7 lines, event `karen`), line i = variant i of `SHOUTS` in
  `passersby.js`, which `tools/voices.mjs` imports as their script (`STRANGERS`), so subtitle and
  recording cannot differ. One eleven_v4 take each with a direction tag per line: the park ranger is
  "Declan Sage - Wise, Deliberate, Captivating" (deep, raspy American; [shouting sternly] etc.), the
  Karen "Jen Frankie - Entitled & Spoiled" ([shrill, indignant shouting] etc.). Real transcriptions
  (attached asset, `creative_transcribe_audio`): both said every line word for word, no tag spoken;
  cut with `voices_align_el.mjs <id> <words.json> <out> 0 <take.mp3>` (no quiet-gap warnings) and
  built with `node tools/voices.mjs <dir> parkranger karen`, which builds only the named speakers
  and merges them into the voices.json there (the nine riders' entries were compared: identical).
  A full run without names writes voices.json from scratch and drops any speaker whose take is not
  in `<dir>` (the takes are not in the repo), so rebuild by name. Per-line loudness in the sprites:
  ranger -15.6 to -17.2 dB, Karen -15.7 to -18.6 ("This is a hiking trail!" the quietest).
  Sprites are normalised like the rest (`VOICE_RMS` / `VOICE_PEAK`, about -18 to -19 dB mean like
  the riders' files): they read as shouts by delivery, not by level. They load on every ride, solo
  included: `rideVoices()` in `chatter.js` adds the `STRANGER_VOICE` ids to what `main.js
  syncVoices()` asks for; until a sprite has decoded (or if it fails: a warning) the shout falls back
  to the synthesised stand-in. 672 characters for the takes, 153 for the transcriptions; 125,081 of
  128,620 left. Nobody has heard them.
  **Rootbeer's catch phrase** (the owner: "Rootbeer has a catch phrase. 'I am Rootbeer...Rootbeer
  Float. Get it?'"; recorded 2026-11-29). Chatter event `catchphrase`, ONE line, Rootbeer only:
  `SIGNATURE` in `tools/voices.mjs` (line 28 of his script, its event list is `SCRIPTS.rootbeer.events`).
  It is not in `EVENTS` (`SIGNATURE_EVENTS` in `chatter.js`), so the "every character has every event"
  test does not ask it of anyone else, and a character without the line is silent. One eleven_v4 take
  (Mason Reed, as his other ElevenLabs lines; `[warm, laid-back, proudly] I am Rootbeer... [short pause]
  Rootbeer Float. [with a proud little grin] Get it?`), the take `rootbeer.3.mp3` appended after the 28
  lines so none moved (voices.json diff: only the new entry; built with `node tools/voices.mjs <dir>
  rootbeer`, and a rebuild from the old takes first came out byte for byte the same). The joke is the
  beat after the first "Rootbeer" (about 0.5 s): `tighten()` would cut it to 0.22 s, so `SIGNATURE.keep`
  (0.6 s) is that line's longest kept pause. Real transcription of the attached take: "I am Root Beer
  Root Beer Float. Get it?", no tag spoken; cut first to last sound (0.20 to 4.06 s, `d` 4.08); cut and
  words in `tools/data/voice_takes/rootbeer.3.*`; the take (87 kB) was only in the session scratchpad
  and stays on the ElevenLabs flow `FNu11xqmAEMkZcs8HO6C`: put it back as `rootbeer.3.mp3` beside the
  old takes to rebuild. rootbeer.mp3 341 to 371 kB. 108 credits for the take,
  24 for the transcription (121,662 of 128,620 left). **Who says it, when** (`Chatter._catchphrase`, driven by `update()` from
  riding time, `CATCH`; nothing raises it; since 2026-12-05 ONCE a session at a random time, see
  `docs/features/voices.md`; before that:): as the PLAYER's character (the one exception to "noises
  only", `_can`), once 4 to 7 s after the board first goes over 2 m/s on this ride (a `start` event is a
  new ride; a respawn is not; never while `crashed`), then again at a random time 7 to 20 minutes (owner, 2026-12-05: "He says I am rootbeer a bit much.") later; as a
  FRIEND, when he first catches up (was over 2 m behind, now level or ahead within 15 m) or 20 to 40 s
  into the ride, whichever is first (catching up says it early only before his first time that ride:
  friends drop behind and catch up all the time), then every 10 to 20 minutes, within `HEAR_DIST` and not
  lying down.
  Priority `P_CHAT` with the usual quiet; anything higher (a stranger's shout, a fall) drops it, and one
  not said is tried again 10 s later (`CATCH.retry`); `COOLDOWN.catchphrase` 90 s. `main.js` gives
  chatter `speed`, `crashed` and per-friend `gap`. Checked in the real loop (headless, `__tf.run`, the
  indexed lines copied into `sound.voiceLines` by hand since nothing decodes without a tap): Rootbeer
  as the player with two friends said it at 10.8 s (it waits for the quiet after the friends' hello, so
  with friends along it lands nearer 11 s than 4 to 7), subtitle "Rootbeer: ..."; as a friend at
  67.8 s, the moment he was back within earshot (he had ridden ahead out of hearing from about 20 s).
  Nobody has heard it, nor its loudness beside his other lines. `tests/chatter.test.mjs` pins the rules.
  `tests/chatter.test.mjs` requires every
  event of every character in the real `voices.json`.
  **The trail traffic's greetings and hoots** (recorded 2026-11-29; the owner: "All the hikers and
  what not should have their lines recorded", plus lines they have heard people say: "Are you from the
  future?", "That looks so fun!", "How are you controlling that?"). Six more sprites, one voice id per
  voice (`PASSER_VOICE` in `chatter.js`: kind -> its voices; `PASSERS` in `tools/voices.mjs`: voice ->
  kind): hikers `hikerf` "Juliet - Natural Conversations" and `hikerm` "Mike Mathison - Friendly,
  Conversational & Engaged" (14 lines each), bikers `biker` "Alex - Young American Male" (10), kids
  `kidgirl` "Fena" (a young sassy girl: the library's child voices are Indian English, so these are
  the youngest-sounding American ones) and `kidboy` "Teddy Twinkle - Cute Cartoon Boy" (11 each),
  other onewheelers `wheeler` "Jeffery S - Cool, Expressive & Excited" (6: Whooo!, Yeehaw!, Send it!,
  Woo hoo!, Nice board!, Float on!). A voice's script is `passerScript(kind)`, every line of
  `LINES[kind]` once in order of first appearance; its voices.json entry has one list per mode
  (`oncoming`, `ahead`, `overtake`) in which item i is `LINES[kind][mode][i]` (a line in two modes points
  at the same segment twice). One eleven_v4 take each, a direction tag per line ([cheerfully],
  [curious, amazed], [excited, childlike voice], [excited whoop], [calling out] ...) and `[long pause]`
  between lines. **Cut on silence, not words**: `tools/voices_cut_gaps.mjs <id> <take.mp3> <out.align.json>
  [words.json]` takes the N-1 longest pauses as the cuts (and stops unless they stand out from the
  pauses inside a line: shortest cut 0.53 to 1.09 s against at most 0.26 s inside), because a hoot does
  not transcribe as the script's words (word counting slips a line). The real transcription (attached
  asset, scribe) is printed beside each cut: every line of the five talking voices was heard word for
  word inside its own cut; the onewheeler's "Whooo!" is heard as "Woo!", the other five hoots match. No
  tag was spoken. Built with `node tools/voices.mjs <dir> hikerf hikerm biker kidgirl kidboy wheeler`
  (the eleven earlier entries compared identical). Sizes: hikerf 146 kB, hikerm 133, kidboy 127,
  kidgirl 126, biker 95, wheeler 61: 688 kB more on every ride, loaded like the strangers'
  (`rideVoices()`). The takes (200 to 500 kB each, too big to commit) were in the session scratchpad
  (`stranger_takes2/`, gone after a reboot) and stay on the ElevenLabs flow `9Z0o3itDNA9uFCvFZF2w`;
  the cuts and transcriptions are committed in `tools/data/voice_takes/` (`<id>.align.json`,
  `<id>.words.json`), so a rebuild needs only the mp3s put back beside them. 2,564 characters for the
  takes, 723 for the transcriptions; 121,794 of 128,620 left. Nobody has heard them.

## The trail traffic: who says what (as `LINES` in passersby.js had it, 2026-11-29)

Who says what: hikers (oncoming: Morning!, Hi there!, Nice ride!, Have a good one!, Cool board!, Are you from the future?, That looks so fun!, How are you controlling that?, What is that thing?, Is that electric?; being passed: Go for it!, Have fun!, Nice one!, Enjoy!, That looks so fun!, How are you controlling that?, Is that electric?); bikers (Hey!, Nice!, Howdy!, Rad board!, That looks so fun! / All yours!, Go get it!, How fast does that go? / On your left!, On your left, thanks!); kids (Hi!, Wheee!, Cool board!, Hiii!, Are you from the future?, That looks so fun!, I want one! / Wheee!, Whoa, cool board!, That looks so fun!, How fast does that go?, I want one! / Look out!, Wheee!, Coming through!); onewheelers hoot only (Whooo!, Yeehaw!, Send it!, Woo hoo!, Nice board! / overtaking: Float on! instead of Nice board!).

## Rootbeer's rut song (2026-12-01)

The owner: "Rootbeer is also known for singing a song in the ruts.  I forget how it goes but it is
something about the rut itself." Event `rutsong`, line 30 of his script (after the catch phrase), `SONGS`
in `tools/voices.mjs`. Lyrics, composed here: "Rut, rut, rutting down the trail! I'm in a rut and I love
it! Rootbeer, Rootbeer Float, in the rut!" (2026-12-01, the owner: "redo the rut song.  Cut out the whole last part from the Rootbeer part.": the entry now ends after "it!" and its "Ooh-ooh": `d` 5.98, the cut [0.12, 6.1] in `rootbeer.4.align.json`; the raw take is not in the repo, so `voices.json` was edited by hand to match, `d` and `text` only; a rebuild of the sprite from the take would give the same) ONE eleven_v4 take (`rootbeer.4.mp3`), voice Mason Reed as his
other lines, prompt `[singing, cheerful, bouncy, laid-back] Rut, rut, rut-tin' down the trail! [short
pause] I'm in a rut and I loooove it, ooh-ooh! [short pause] Rootbeer, Rootbeer Float, in the ruuut!`
(flow `pwRnu8bOYxJLwBj6dgUX`, 181 credits, 9.1 s). Text-to-speech cannot really sing: no music tool was
tried (one take, the words checked). Real transcription (scribe, 50 credits): "Rut, rut, rutting down the
trail. I'm in a rut and I love it. Ooh-ooh. Root beer, root beer float in the rut": every word there, no tag
spoken. Cut 0.12 to 8.95 s, pauses kept up to 0.6 s, normalised; 9.06 s at t 52.975 in the sprite. The
earlier takes (`rootbeer.mp3` Suno, `.2`, `.3`) were still in an old scratchpad: with the cut by hand
(the aligner counts script words and "Rootbeer" is two tokens) written to `rootbeer.4.align.json`,
`node tools/voices.mjs <dir> rootbeer` rebuilt the sprite: voices.json differs by the new entry only (every old
`t` and `d` as they were), rootbeer.mp3 371 to 436 kB. Words and cut in `tools/data/voice_takes/rootbeer.4.*`;
the take itself is on the flow above (put it back as `rootbeer.4.mp3`). Sung 'Ooh-ooh' is in the audio and
not in the subtitle. Nobody has heard it.

**Gent chin up redo (2026-12-01).** The owner: "Gent;s line that has Chin up needs to be redone, it does not sound like all his others." Gent's first 22 lines are Suno takes, the six continuation lines and this redo are ElevenLabs (`eleven_v4`, Timothy Pemberton Smythe - British Posh `qkG6pQFWpZTnYnoQZGFs`, default voice settings, one generation per take). Three candidates (flow `wJn9KAVNwIWY2TtSDxap`, about 358 credits with the three transcriptions: 302 for takes, 56 for checks), each transcribed as exactly "Chin up, old sport. Float on", no tag spoken, listened to on a page by the owner, who said "any of them": **take 1** (prompt `[posh older british gentleman, cheerful, theatrical] Chin up, old sport! Float on! [long pause]`, speech span 0.10 to 2.48 s) was used. The Suno takes' mp3s are gone, so gent was NOT rebuilt: the line was cut like `tools/voices.mjs` does (`PRE` / `POST`, `tighten`, `TARGET_RMS` / `PEAK`, 6 ms fades), encoded as 56 kbps mono mp3 with 0.3 s of silence before and 0.2 s after, and **appended to the end of `public/assets/voices/gent.mp3`** with `ffmpeg -f concat -c copy` (frame-exact). Checked: decoded PCM of the old part identical (0 differing samples, same md5 of the first 55 s). The line sits at t 56.192, d 2.57 (found by correlation); `voices.json` was edited by hand for that one entry's `t` and `d` only (otherFall[2], same text). The old segment (t 6.059, d 2.88) stays in the sprite, unused. Raw take and cut: `tools/data/voice_takes/gent.patch2.mp3` / `.align.json` (a full rebuild from takes would need this appended after line 21 as a patch; line 2's old Suno cut would then be back in place only if the Suno take exists). Nobody has heard it in the game.

## Conversations between Rootbeer, HowLau and Gent (2026-12-02)

The owner: "Record some conversations between the riders.  Do a trial with just Rootbeer, Howlau and Gent.
Rootbeer and Howlau are brother in laws.  Rootbeer married his sister.  Gent is visiting from England and
they are showing him these trails." Ten conversations, 45 lines (`CONVOS` in `src/chatter.js`; the scripts and
the rules are in `docs/features/voices.md`, "Conversations"): Rootbeer 14 lines, HowLau 11, Gent 20, event
`convo`, each speaker's lines in the order of their turns through the table.

- **Voices**: the same ElevenLabs voices as each one's other ElevenLabs lines (`EL_VOICES`): Rootbeer "Mason
  Reed - Warm, Deep, Grounded and Smooth" (`8PwhAQYisogJcn6egCE6`), HowLau "Mike Deez"
  (`Rg4XV3qXKlY47ziGnBjL`), Gent "Timothy Pemberton Smythe - British Posh" (`qkG6pQFWpZTnYnoQZGFs`).
  HowLau is that voice throughout; Rootbeer's and Gent's first 22 lines are Suno takes in another voice, so
  their conversation lines match their slow-poke and steep-drop lines (and Rootbeer's catch phrase), not their
  oldest ones. Nobody has listened to whether that jars.
- **Takes**: ONE `eleven_v4` generation per speaker, default voice settings, all on flow
  `n0gZDYNYK4I9nlS8X8FE`: `rootbeer.5.mp3` (41.3 s, 952 credits), `howlau.3.mp3` (32.3 s, 769), `gent.3.mp3`
  (69.7 s, 1,367). Every line has its own short direction tag and is followed by `[long pause]`; the first
  line's tag carries the character (`[posh older british gentleman, curious, cheerful]`), the others only the
  delivery (`[dry, wry]`, `[defensive, deadpan]`, `[teasing, gleeful]` ...). The tags are kept as
  `tools/data/voice_takes/<take>.tags.json`: `node tools/voice_add.mjs prompt gent --from 28 --take 3 --tags
  tools/data/voice_takes/gent.3.tags.json` prints the exact prompt again (rootbeer `--from 30 --take 5`,
  howlau `--from 28 --take 3`).
- **Checks**: a real transcription of each take (the mp3 attached to the flow, `eleven_scribe_v1`; 227, 178
  and 383 credits): every line was said word for word and no tag was spoken, with two differences in
  spelling only: Rootbeer said "How's the weather treating you?" where the script had "How is" (the script
  was changed to what he says before anything was built), and "Marvellous" is transcribed "Marvelous". Cut on
  the words (`tools/voices_align_el.mjs`, snapped to the audio, no quiet-gap warning; the pauses between lines
  are 0.7 to 1.5 s). The cutter ends a line at its last sound within 30 dB of the take's peak, which for six
  lines is up to 0.27 s before the transcription's end of the last word; the 0.22 s kept after a cut (`POST`)
  covers it (measured on the worst, HowLau's "...no tree on it.": the tail is at -34 dB in its last 0.1 s and
  -57 dB after it).
- **Appended, not rebuilt** (`node tools/voice_add.mjs append <id> --dir <takes> --from N --take K --cut words
  --tags <json>`, new with this batch). `tools/voices.mjs` rebuilds a whole sprite from every take, which
  re-encodes it, needs every earlier take (they are not in the repo; some were still in an old scratchpad,
  which a reboot clears) and would have to reproduce two hand edits: Gent's "Chin up" redo was joined to the
  end of `gent.mp3` by hand, and Rootbeer's rut song entry was shortened by hand. A rebuild was not tried. So
  for all three the new lines were cut and levelled exactly as `voices.mjs` does (`PRE`, `POST`, `tighten`, `level`:
  its `TARGET_RMS` / `PEAK` and 6 ms fades), encoded as 56 kbps mono mp3 with 0.2 s of silence between them
  and joined to the END of the sprite with `ffmpeg -f concat -c copy`, so the old audio is not re-encoded. The
  tool then decodes the result and checks: the old part is sample for sample what it was (0 differing samples
  for all three), each new line is found by correlation where it was put (match 0.87 to 1.00, one constant
  shift per sprite: 1,826, 2,018 and 1,700 samples, the join's padding), nobody else's `voices.json` entry
  changed, no old line moved. `t` is where the line was found. In headless Chromium `decodeAudioData` gives
  the whole joined sprite (94.8, 76.5 and 115.4 s) with every line, old and new, loud inside its `t` .. `t +
  d` and silent just outside, and `ffprobe` reads the joined lengths from the files' headers (94.85, 76.49,
  115.38 s), not the old ones. Safari (the owner's phone) was not tried: if conversation subtitles come up
  with no voice there, the joined sprite was cut short on decode (`Sound.say` plays nothing past the buffer's
  end) and the three sprites need re-encoding whole. `SCRIPTS` holds the lines too, so a rebuild from takes
  (were they all there) would put them in the same order.
- **Sizes**: rootbeer.mp3 436 to 664 kB, howlau.mp3 338 to 536 kB, gent.mp3 413 to 808 kB: 821 kB more on the
  default ride (these three), downloaded after the title screen like every voice.
- **Cost**: 3,088 credits for the three takes and 788 for the three transcriptions, 3,876 in all; 15,077 of
  the month's 128,620 used, 113,543 left (account usage read after the batch), next refill 2026-12-29.
- **Kept**: cuts, transcriptions and tags in `tools/data/voice_takes/` (`rootbeer.5.*`, `howlau.3.*`,
  `gent.3.*`); the take mp3s (0.5 to 1.1 MB) are on the flow above and were in the session scratchpad
  (`convo/takes/`).
- Nobody has heard them: not the voices, the accents, the acting, nor how the turns sound one after another
  from three places on the trail.

## More conversations, between all nine (2026-12-02)

The owner: "Ok the conversations are great.  Can you make a bunch more between the different characters.  I don't
have any other backgrounds or relationships for the rest so it is all up to your imagination." 43 conversations,
187 lines (`CONVOS` numbers 11 to 53 in `src/chatter.js`; the cast, the rules and the scripts are in
`docs/features/voices.md`, "More conversations, by cast"): Michelle 21 lines, Trooper 20, Gent 23, Rootbeer 19,
Bolt 20, Ranger 19, Pixie 25, HowLau 19, Mannequin 21, event `convo`, each speaker's in the order of their turns
through the table, after their earlier lines.

- **Voices**: no new voice was needed; every rider already had an ElevenLabs voice in `EL_VOICES` and it was used
  unchanged: Michelle "Lana - Young & Lively" (`0zj1iWvloMkAXydIFsJR`), Trooper "Sigma Centauri - AI Robot"
  (`bAq8AI9QURijOtmeFFqT`), Gent "Timothy Pemberton Smythe - British Posh" (`qkG6pQFWpZTnYnoQZGFs`), Rootbeer "Mason
  Reed" (`8PwhAQYisogJcn6egCE6`), Bolt "Retro Robot" (`ZEcx3Wdpj4EvM8PltzHY`), Ranger "Steven - Calm & Confident"
  (`jfFeCDuL9WXiM0ttVy4l`), Pixie "Candy - Girly and Sweet" (`Nggzl2QAXh3OijoXD116`), HowLau "Mike Deez"
  (`Rg4XV3qXKlY47ziGnBjL`), Mannequin "Jerry B. - California Surfer Dude" (`rHWSYoq8UlV0YIBKMryp`). Pixie, Ranger
  and HowLau are that voice in every line they have. **Michelle, Trooper, Gent, Rootbeer, Bolt and the Mannequin
  speak their first 22 lines (falls, bonks, hello, the noises) in a Suno voice**, so in a conversation they sound
  like their slow-poke and steep-drop lines, not like their oldest ones. No old line was changed. Nobody has
  listened to whether the two voices of one character jar side by side; with 20 conversation lines each it is now
  the ElevenLabs voice that a player hears most.
- **Takes**: ONE `eleven_v4` generation per speaker (`generations_count` 1, default voice settings), all on flow
  `KTUJbrrX6obhR4FNXl9s`, none repeated: `michelle.3.mp3` (58.6 s, 1,302 credits), `mannequin.4.mp3` = the Trooper
  (59.5 s, 1,167), `gent.4.mp3` (75.0 s, 1,542), `rootbeer.6.mp3` (55.8 s, 1,231), `bolt.3.mp3` (70.9 s, 1,325),
  `ranger.3.mp3` (57.6 s, 1,169), `pixie.3.mp3` (83.4 s, 1,446), `howlau.4.mp3` (51.8 s, 1,123), `trooper.3.mp3` =
  the Mannequin (63.9 s, 1,240). Every line has its own direction tag (the first also the character) and a
  `[long pause]` after it; the tags are `tools/data/voice_takes/<take>.tags.json`, so `node tools/voice_add.mjs
  prompt <id> --from N --take K --tags <that file>` prints each prompt again (`--from`: michelle 28 take 3, trooper
  28 take 4, gent 48 take 4, rootbeer 44 take 6, bolt 28 take 3, ranger 28 take 3, pixie 28 take 3, howlau 39 take
  4, mannequin 28 take 3).
- **Transcriptions** (each take attached to the flow as a file, `eleven_scribe_v1`; 285 to 459 credits a take). No
  direction tag was spoken in any take. The script was changed to what was said in seven lines, before anything
  was built: HowLau "How's the jet lag, my man?" and "Bolt, how's the battery, my man?" (written "How is" / "how
  is"); Michelle "You do not wanna know." and Ranger "Look where you wanna go. Works for most things." ("want
  to"); Ranger "Cannot complain, partner." ("Can not"); Gent "Oh. Oh dear. That was dreadful. Do it again." (a
  groaned "Oh" first); the Mannequin "Ugh. Dude, my feet are so numb right now." (a groan first). Spelling only:
  "vigor" for "vigour", "Tallyho", numbers as digits ("98%", "80% and 100% happy", "Sixty-one percent").
  **Three lines to listen to**, where the transcription heard other words and the script was NOT changed because
  what it heard sounds the same: HowLau's "Art that scares the squirrels." (heard "Heart that..."), the
  Mannequin's "Bolt, dude, can you play music?" (heard "Bull, dude...") and his "Do I, dude?" (heard "Two-eye,
  dude."). Trooper's "Ha. I get it now." has its "Ha" as a sound the transcription left out (two short bursts at
  26.9 and 27.6 s of the take, before "I get it now" at 28.4): it is in the cut. Pixie's giggles before five of her
  lines are sounds too, and each went into the line it leads into.
- **Cuts**: `tools/voices_align_el.mjs` now lines the script's letters up with the letters heard (an edit-distance
  alignment) instead of counting words, so a number heard as digits, "Rootbeer" heard as two words or a changed
  word no longer slips every later line; with a script spoken word for word it gives what counting gave. It
  prints every line whose heard words differ and warns about a line shorter than 0.3 s. Two cuts were set by hand
  in the `.align.json` after reading those warnings and the loudness of the take: Trooper's "Processing. Still
  processing." [24.06, 26.20] and "Ha. I get it now." [26.89, 29.02] (the automatic cut had put the "Ha" at the end
  of the line before it), and the Mannequin's "No way. Did you chase it?" [37.50, 39.35] and "Do I, dude?" [40.11,
  41.04] (the misheard "Two-eye" had gone to the line before; the first attempt was appended like that, then
  undone: the sprite put back from git, his `convo` list removed from `voices.json`, and appended again).
- **Appended, not rebuilt** (`node tools/voice_add.mjs append <id> --dir <takes> --from N --take K --cut words
  --tags <json>`), all nine: the new lines cut and levelled as `tools/voices.mjs` does, encoded at 56 kbps mono and
  joined to the END of the sprite with `ffmpeg -f concat -c copy`. For every speaker the tool reported: the old part
  of the sprite decodes to the same samples (0 differ), every new line found where it was put (match 0.73 to 1.00,
  one constant shift per sprite), nobody else's `voices.json` entry changed, no old line moved. **No sprite of the
  nine can be rebuilt with `voices.mjs build` any more** without every earlier take (not in the repo): append.
- **Sizes** (bytes before -> after; seconds after): michelle 320,227 -> 688,867 (98.4 s); trooper 367,952 -> 696,546
  (99.5); gent 807,906 -> 1,251,700 (178.8); rootbeer 664,180 -> 965,894 (138.0); bolt 356,067 -> 738,969 (105.5);
  ranger 366,855 -> 680,820 (97.2); pixie 416,775 -> 889,460 (127.0); howlau 535,632 -> 819,609 (117.1); mannequin
  329,004 -> 721,415 (103.0). 3.29 MB more in all; a ride loads only its own riders' sprites (the default ride,
  Rootbeer with HowLau and Gent: 2.01 -> 3.04 MB, after the title screen). The largest, Gent, is 1.25 MB: under the
  1.6 MB the batch was told to stay below, but he is the one to watch if more are added.
- **Memory** (superseded 2026-12-03: lines are now decoded one at a time and dropped, at most 8 MB of PCM: see
  `docs/features/voices.md`, "Lines decoded one at a time"; what follows is the old cost): `audio.js` kept each sprite decoded whole (`decodeAudioData`, one channel of
  32-bit samples: about 0.19 MB a second at 48 kHz). So Gent's sprite is now about 34 MB in memory (22 before),
  Rootbeer's 26 (18), HowLau's 22 (15): the default ride's three about 83 MB where they were 55, and a ride of three
  of the others about 57 to 68 MB where it was about 30. Nobody has watched that on the owner's phone or iPad; if
  sound stops or the page reloads on a long ride there, this is the first thing to suspect, and the cure is to
  decode conversation lines on demand or split them into their own sprite.
- **The cutter was checked against the old one**: on the four takes spoken word for word after the script fixes
  (rootbeer.6, pixie.3, howlau.4, ranger.3) the letter alignment gives byte for byte the `[start, end]` pairs that
  counting words gave.
- **Decoding**: `ffprobe` reads each joined file's full length from its header (the seconds above), and headless
  Chromium's `decodeAudioData` gives the whole of each (98.3 to 178.7 s, 44.1 kHz) with every one of its lines, old
  and new, loud inside `t` .. `t + d` and silent just outside (0 bad of 47 to 71 lines per sprite). **Safari (the
  owner's phone) was not tried**: if a conversation's subtitles come up with no voice there, a joined sprite is
  being cut short on decode and that sprite needs re-encoding whole.
- **Cost**: 11,545 credits for the nine takes and 3,172 for the nine transcriptions, 14,717 in all (account usage
  15,077 before, 29,794 after; 98,826 of the month's 128,620 left, next refill 2026-12-29).
- **Kept**: cuts, transcriptions and tags in `tools/data/voice_takes/` (`michelle.3.*`, `mannequin.4.*`, `gent.4.*`,
  `rootbeer.6.*`, `bolt.3.*`, `ranger.3.*`, `pixie.3.*`, `howlau.4.*`, `trooper.3.*`); the take mp3s (0.85 to 1.35
  MB) are on the flow above and were in the session scratchpad (`convo2/takes/`).
- Nobody has heard them.

## Pile-up lines (2026-12-02)

The pile-up feature's dialog (the owner: "Should have dialogs for it as well"; `docs/features/pileups.md`), written then
with the feature and recorded here: `PILEUP_LINES` in `src/chatter.js`, three each of `pileHit`, `pileHurt` and
`pileLook` for each of the nine riders, 81 lines, after each rider's first 53 conversations in `SCRIPTS`
(`CONVO_FIRST` in `tools/voices.mjs`) and in the sprite.

- **Voices**: each rider's ElevenLabs voice in `EL_VOICES`, unchanged (as for the conversations).
- **Takes**: ONE `eleven_v4` generation per rider (`generations_count` 1, default settings), all on flow
  `1AUuzo6aARigXuN9GGOh`: `michelle.4` (25.8 s, 548 credits), `mannequin.5` = the Trooper (31.4 s, 584), `gent.5`
  (33.0 s, 584), `rootbeer.7` (31.7 s, 608), `bolt.4` (31.1 s, 565), `ranger.4` (38.4 s, 570), `pixie.4` (27.0 s,
  511), `howlau.5` (24.0 s, 515), `trooper.4` = the Mannequin (27.1 s, 484). A direction tag per line (the first also
  the character), `[long pause]` after each; tags in `tools/data/voice_takes/<take>.tags.json` (`node
  tools/voice_add.mjs prompt <id> --from N --take K --tags <file>`: michelle 49, trooper 48, gent 71, rootbeer 63,
  bolt 48, ranger 47, pixie 53, howlau 58, mannequin 49).
- **Transcriptions** (`eleven_scribe_v1` on the attached mp3, 132 to 211 credits a take): no tag spoken. **Ranger's
  take repeated itself**: the audio has "Whoa there. My fault, partner." and "Ow. Look where you're riding, partner."
  twice, "Riders stacked like cordwood." three times (the first before "Now that's a pile-up.") and a stray "Sorry,
  partner" at the end, though the generator's own alignment showed none of it (the pitfall in the `voices` skill: only
  a transcription of the audio tells). Not regenerated: the first clean say of each line was cut by hand
  (`ranger.4.align.json`, each start and end set in the pause around the line from the take's loudness in 0.25 s windows) and his
  `pileLook` list reordered to the order said (cordwood, pile-up, alright). Rootbeer groaned "Ugh" before "Ow! Little
  help here, buddy?": the script says "Ugh! Ow! ..." now. Sounds the transcription left out, inside their lines:
  laughs ("Ha!") for Michelle's sandwich and three of Rootbeer's. Spelling only: "Pileup"/"Pile up", "0%", "100%",
  "all right".
- **Appended, not rebuilt** (`voice_add.mjs append --cut words`): every rider's old part decodes to the same samples
  (0 differ), each new line found where it was put (match 0.83 to 1.00, one shift per sprite), nobody else's entry
  changed, no old line moved.
- **Sizes** (bytes before -> after; seconds after): michelle 688,867 -> 846,124 (120.8); trooper 696,546 -> 858,008
  (122.5); gent 1,251,700 -> 1,425,231 (203.6); rootbeer 965,894 -> 1,130,648 (161.5); bolt 738,969 -> 910,123
  (130.0); ranger 680,820 -> 824,545 (117.8); pixie 889,460 -> 1,049,642 (149.9); howlau 819,609 -> 948,157 (135.4);
  mannequin 721,415 -> 873,186 (124.7). Decoded (about 0.19 MB a second): Gent about 39 MB, the default ride's three
  about 96 MB (83 before).
- **Cost**: 4,969 credits for the nine takes, 1,482 for the nine transcriptions: 6,451.
- Nobody has heard them.

## Bart Miller lines (2026-12-02)

The owner's nosedive nods (`docs/features/voices.md`, "Bart Miller lines"): `BART_LINES` in `src/chatter.js`, two each
of `bartFall`, `bartSelf` and `bartPush` for each of the nine riders, 54 lines, after the pile-up lines in `SCRIPTS`
(`bartLines(c)` in `tools/voices.mjs`) and in the sprite.

- **Voices**: each rider's ElevenLabs voice in `EL_VOICES`, unchanged. Synthesised character voices only: no
  recording of any real person.
- **Takes**: ONE `eleven_v4` generation per rider (`generations_count` 1, default settings), all on flow
  `lMLG6JOqhhePtZrNOqZ5`: `michelle.5` (21.1 s, 465 credits), `mannequin.6` = the Trooper (24.9 s, 464), `gent.6`
  (25.5 s, 469), `rootbeer.8` (23.0 s, 463), `bolt.5` (24.2 s, 467), `ranger.5` (21.2 s, 456), `pixie.5` (21.8 s,
  448), `howlau.6` (20.2 s, 430), `trooper.5` = the Mannequin (21.8 s, 410). A direction tag per line, `[long pause]`
  after each; tags in `tools/data/voice_takes/<take>.tags.json` (`--from`: michelle 58, trooper 57, gent 80, rootbeer
  72, bolt 57, ranger 56, pixie 62, howlau 67, mannequin 58).
- **Transcriptions** (`eleven_scribe_v1`, 111 to 140 credits a take): every take said its six lines once, in order, no
  tag spoken, nothing repeated. Left out by the transcription but in the audio: Rootbeer's "Ha!". Spelling only:
  "100%", "90%", "Push back", "all right", "filmed" for Michelle's "film".
- **Appended, not rebuilt** (`voice_add.mjs append --cut words`): every old part decodes to the same samples (0
  differ), each new line found where it was put (match 0.91 to 1.00, but Gent's first at the join 0.72, the join's
  first frames as before), nobody else's entry changed, no old line moved.
- **Sizes** (bytes before -> after; seconds after): michelle 846,124 -> 974,672 (139.2); trooper 858,008 -> 988,750
  (141.2); gent 1,425,231 -> 1,559,996 (222.8); rootbeer 1,130,648 -> 1,252,796 (178.9); bolt 910,123 -> 1,045,071
  (149.3); ranger 824,545 -> 938,647 (134.1); pixie 1,049,642 -> 1,172,887 (167.5); howlau 948,157 -> 1,064,271
  (152.0); mannequin 873,186 -> 997,346 (142.4). None over 2 MB. Decoded (about 0.19 MB a second): Gent about 42 MB,
  the default ride's three about 105 MB (96 before).
- **Cost**: 4,072 credits for the nine takes, 1,120 for the nine transcriptions: 5,192.
- Nobody has heard them on a phone.

## Conversations 54 to 56: Bart Miller (2026-12-02)

Three conversations about the famous nosedive (`docs/features/voices.md`, "Conversations 54 to 56"), 18 turns, one
more `eleven_v4` take for each of the seven speakers in them, same flow `lMLG6JOqhhePtZrNOqZ5`, same voices:
`gent.7` (13.1 s, 247 credits, 3 lines read, the first 2 used), `rootbeer.9` (9.4 s, 194, 2), `howlau.7` (8.5 s, 187, 2), `trooper.6` = the
Mannequin (12.5 s, 213, 3), `michelle.6` (6.9 s, 178, 2), `pixie.6` (11.8 s, 233, 3), `ranger.6` (7.3 s, 172, 2).
`--from`: gent 86, rootbeer 78, howlau 73, mannequin 64, michelle 64, pixie 68, ranger 62.

- **Transcriptions** (38 to 72 credits a take): every line once, in order, nothing repeated, no tag spoken. Spelling
  only: "Onewheel", "Fellow" for Ranger's "Fella".
- **Cut**: conversation 54 was seven turns (25.5 s), over the table's limits (six turns, under 25 s), so Gent's
  last line ("Noted. No Bart Millers for me, thank you.", the end of `gent.7`) was dropped before committing: its
  `align.json` keeps the first two lines, the take and its words are kept whole. Paid for, not used.
- **Appended**: old parts unchanged (0 samples differ), matches 0.93 to 1.00, lines 2.5 to 4.4 s, nobody else changed.
- **Sizes** (bytes, after the Bart lines -> after these): gent 1,559,996 -> 1,611,013; rootbeer 1,252,796 ->
  1,309,847; howlau 1,064,271 -> 1,111,265; mannequin 997,346 -> 1,061,711; michelle 974,672 -> 1,020,934; pixie
  1,172,887 -> 1,242,738; ranger 938,647 -> 986,189. None over 2 MB.
- **Cost**: 1,424 credits for the seven takes, 383 for the transcriptions: 1,807.
- Nobody has heard them on a phone.

## The taunt's lines (2026-12-03)

`TAUNT_LINES` in `tools/voices.mjs` (`docs/features/taunt.md`): `tauntOn` x3, `tauntOff` x3, `tauntOnReply` x3,
`tauntOffReply` x3 for each of the nine riders, 108 lines, after the Bart conversations in `SCRIPTS` and in the sprites.

- **Voices**: each rider's ElevenLabs voice in `EL_VOICES`, unchanged.
- **Takes**: ONE `eleven_v4` generation per rider (`generations_count` 1, default settings, the prompt exactly as
  `voice_add.mjs prompt` prints it: the style tag before every line, `[long pause]` after each), each on its own flow:
  `rootbeer.10` (46.5 s, 1,276 credits, flow `NsWMSds1rEATw0AlPmGk`), `michelle.7` (35.8 s, 1,202, `thfLWNA1Fan4e59mzhH6`),
  `mannequin.7` = the Trooper (42.6 s, 1,088, `vR5q9VIEoBSNjU4gx7Nd`), `gent.8` (87.2 s, 1,157, `bfO7KNH6v1wD2KdXETlj`), `bolt.6`
  (36.9 s, 1,721, `YBKPqK28DzDGCmP8iidH`), `ranger.7` (35.5 s, 1,313, `FZFEBQjyDUG9wQMeWiYC`), `pixie.7` (41.6 s, 1,219,
  `8tmXHoEhRw1mNn9j82qN`), `howlau.8` (33.0 s, 944, `svclgOeS8BcqU4aSTVxD`), `trooper.7` = the Mannequin (44.6 s, 1,154,
  `Lt34P3ZGRjCjtuvnRtoZ`). `--from`: michelle 66, trooper 63, gent 88, rootbeer 80, bolt 63, ranger 64, pixie 71, howlau 75,
  mannequin 67. No per-line direction tags this time (the style tag only). Four takes hit ElevenLabs' concurrency limit and
  were retried by the service itself (one charge each).
- **Transcriptions** (`eleven_scribe_v1` on the attached mp3, 182 to 480 credits a take): no tag spoken. **Gent's take
  repeated itself**: "Last one down makes the tea." three times in a row, "Enough sport, old chap. Gently now." three
  times, "A challenge, tallyho" twice, the last three lines twice more, plus stray fragments ("Oh, sport, old chap", "Oh,
  chat, gently does"); 87 s for 12 short lines (the pitfall in the `voices` skill again). Not regenerated: the first clean
  say of each line was cut by hand in `gent.8.align.json` (starts and ends set from `silencedetect` at -45 dB, a little
  pad each side; line 5 is the later of its two good says so the cuts stay in script order) and appended with that align
  as it stands. The other eight said each line once, in order. Spelling only: "favor" / "favour", "All right" /
  "Alright", "Whee" / "Wheee", "100%" / "fifty percent" for Bolt, laughs and "Hehe" the transcription dropped (inside
  their lines).
- **Appended, not rebuilt** (`voice_add.mjs append --cut words`): every old part decodes to the same samples (0 differ),
  each new line found where it was put (match 0.78 to 1.00; the lowest are Pixie's "Ooh, a race? Yay!" 0.785 and
  Bolt's / Trooper's / Mannequin's short lines at 0.83 to 0.89, none shifted), nobody else's entry changed, no old line
  moved.
- **Sizes** (bytes before -> after): michelle 1,020,934 -> 1,207,814; trooper 988,750 -> 1,195,561; gent 1,611,013 ->
  1,851,470; rootbeer 1,309,847 -> 1,558,715; bolt 1,045,071 -> 1,257,733; ranger 986,189 -> 1,173,069; pixie
  1,242,738 -> 1,465,275; howlau 1,111,265 -> 1,280,225; mannequin 1,061,711 -> 1,270,533. None over 2 MB; **Gent has 148,530
  B (7%) left under 2 MB** (any further batch for him goes over unless the sprite is re-encoded smaller). Gent's sprite
  is now about 264 s, so about 50 MB decoded.
- **Cost**: 11,074 credits for the nine takes, about 2,220 for the nine transcriptions: 13,296 (account 43,624 -> 56,920
  of 128,620 used).
- Nobody has heard them on a device.

## The steep-face lines (2026-12-03)

`STEEP_LINES` in `tools/voices.mjs` (`docs/features/tail-drag.md`; the owner: "The riders should be saying something
about that as well on these steeps."): `steepScrape` x3, `steepCommit` x3, `steepClear` x3, `steepFall` x2 for eight
riders, Gent 2 / 2 / 2 / 1 (95 lines), after the taunt lines in `SCRIPTS` and in the sprites.
When each is said (the commit line at the drop-in, the fall remark once the player is up): `docs/features/tail-drag.md`,
"The commit line".

- **Voices**: each rider's ElevenLabs voice in `EL_VOICES`, unchanged.
- **Takes**: ONE `eleven_v4` generation per rider (`generations_count` 1, the prompt exactly as `voice_add.mjs prompt`
  prints it: the style tag before every line, `[long pause]` after each), each on its own flow: `howlau.9` (30.2 s, 859
  credits, flow `70gmzVLCF7WofXVrtui4`; done first, end to end, as a pilot), `rootbeer.11` (40.6 s, 1,144,
  `XUBtE7an0lbuc0qZGHI5`), `gent.9` (25.0 s, 672, `e757mr6iRpphb8zAukwl`), `michelle.8` (36.1 s, 1,087,
  `k0EUk7UC58cfHMB6DX1J`), `mannequin.8` = the Trooper (35.3 s, 964, `5K7vz4seBg8519fICKK7`), `bolt.7` (40.0 s, 1,587,
  `bBpcHj3muoIxJbH6Apj7`), `ranger.8` (31.7 s, 1,161, `UJaCji9uxP0VVEmgFKqB`), `pixie.8` (33.4 s, 1,084,
  `423QEU7Lkb7kMxd67Vmz`), `trooper.8` = the Mannequin (35.5 s, 1,033, `YkvmxAvXQG8UiaEEkCCd`). `--from`: michelle 78,
  trooper 75, gent 100, rootbeer 92, bolt 75, ranger 76, pixie 83, howlau 87, mannequin 79.
- **Transcriptions** (`eleven_scribe_v1` on the attached mp3, on the take's own flow, 138 to 224 credits): no tag spoken,
  every take said each line once and in order, except:
  - **Bolt** said an extra "Commit alert. Weight forward." (10.9 to 12.8 s) after line 2. Cut by hand in `bolt.7.align.json`
    (lines 1, 2 and 6 set from the transcription's word times: [4.02, 6.92], [8.42, 10.32], [24.18, 26.48]); the extra
    phrase is in no line.
  - **Rootbeer** said "Hearing that scrape?" for "Hear that scrape?": the script was reworded to what he said before appending.
  - Spelling only: "draggin'" / "dragging", "Alright" / "All right", "Tally ho" / "Tallyho", "Wheee" / "Whee", Bolt's
    "one hundred percent" / "100%".
- **Appended, not rebuilt** (`voice_add.mjs append --cut words`): every old part decodes to the same samples (0 differ),
  each new line found where it was put (match 0.73 to 1.00; the lowest Pixie's "So clean! Sparkle is impressed!" 0.73,
  Michelle's "No brakes! Send it!" 0.79, Ranger's "Don't sit back on a steep, partner!" 0.81; the shift is the same for
  every line of a take, so none moved), nobody else's entry changed, no old line moved.
- **Gent's room**: the drafts had 11 lines for him; with 148,530 B left under 2 MB and his taunt batch at about 20 KB a
  line, he was given 7 (one fall line, two of the rest). The dry run's joined sprite was 1,980,750 B: under the limit, so
  all 7 went in. **19,250 B (1%) left**: nothing more for Gent without re-encoding his sprite smaller or dropping lines.
- **Sizes** (bytes before -> after): michelle 1,207,814 -> 1,378,968; trooper 1,195,561 -> 1,366,898; gent 1,851,470 ->
  1,980,750; rootbeer 1,558,715 -> 1,767,720; bolt 1,257,733 -> 1,447,355; ranger 1,173,069 -> 1,331,057; pixie
  1,465,275 -> 1,650,692; howlau 1,280,225 -> 1,438,213; mannequin 1,270,533 -> 1,453,207. None over 2,000,000
  (`tests/chatter.test.mjs` now pins that). Decoded (about 0.19 MB a second): Gent about 54 MB (282 s), the default
  ride's three (Rootbeer, HowLau, Gent) about 140 MB.
- **Cost**: 9,591 credits for the nine takes, 1,693 for the nine transcriptions: 11,284 (account 56,920 -> 68,204 of
  128,620 used; 60,416 left, next refill 2026-12-29).
- **Wiring**: none new (`chatter.js` already had the four events, waiting for the bank to have them). Tests:
  `tests/chatter.test.mjs` (the lines in voices.json, sprite sizes, the real bank on a ride and solo, the cooldown, a
  friend without the line), `tests/tailscrape.test.mjs`.
- Nobody has heard them on a device.

## The Learn to ride lines (2026-12-04)

`src/tutorial.js` `TUTORIAL_VOICE` (`docs/features/tutorial.md`, "Voices"; the owner: "you can also start recording the
lines" and "All the tutorial up until this last part of Michelle telling Pixie she is ready is good to record"): 19 lines
for Michelle (the friend who teaches) and 1 for Pixie (the player's rider), appended after the steep-face lines in
`SCRIPTS` (`tools/voices.mjs` takes them from `TUTORIAL_VOICE`) and in the sprites. One event per line (`tutOn`,
`tutGo`, `tutBrake`, `tutQuick`, `tutBack`, `tutBonk1`, `tutBonk2`, `tutWobble`, `tutLook`, `tutTaunt`, `tutFriendly`,
`tutPush`, `tutPushback`, `tutDebrief`, `tutMissed`, `tutSlow`, `tutBonked`, `tutWobbled`, `tutAgain`; Pixie `tutBail`).
The strip's lines word for word; the three cards (wobble, pushback, debrief) as short spoken versions with no speeds (the
units vary); five "again" lines. **Not recorded:** the finish beat (Michelle telling Pixie she is ready), being
rewritten elsewhere at the time (recorded later: see the next section); the notes `room` and `field` (silent).

- **Voices**: Michelle's and Pixie's ElevenLabs voices in `EL_VOICES`, unchanged. Michelle's direction tag for this take
  only: `warm friendly young woman, patient coach, playful` (`prompt --tag`), the coach rather than the trail buddy.
- **Takes**: ONE `eleven_v4` generation each (`generations_count` 1, the prompt exactly as `voice_add.mjs prompt` printed
  it, `[long pause]` after each line): `michelle.9` (81.3 s, 2,244 credits, flow `ujlrQwRICuNzRm5lnFK0`, `--from 89`),
  `pixie.9` (1.9 s, 86 credits, flow `d5A6wmiwGW2QxMCa3jSR`, `--from 94`).
- **Transcriptions** (`eleven_scribe_v1` on the attached mp3, on the take's own flow; 447 and 11 credits): no tag
  spoken; Michelle said all 19 lines once, in order. One word changed: "Don't go around it" for "Don't go round it": the
  script (and the strip's line, so the two agree) reworded to what she said before appending. Spelling only: "Nose dive"
  for "NOSEDIVE" (whether the capitals' stress came through needs a listen), "ON" / "on", "Well," / "Well...". Pixie: "For science".
- **Appended, not rebuilt** (`voice_add.mjs append --cut words`): every old part decodes to the same samples (0 differ),
  each new line found where it was put (Michelle's matches 0.83 to 1.00, the lowest "Last one. The board has a speed
  limit..." 0.832 and the pushback card 0.926, one shift, 1347 samples, for every line; Pixie 0.979), nobody else's
  entry changed, no old line moved.
- **Levels** (speech RMS per line, decoded from the sprite): Michelle's new lines 0.112 to 0.161 (median 0.135; her old
  lines 0.094 to 0.200, median 0.143), peak at most 0.910; Pixie's 0.141, peak 0.817 (her old lines median 0.167).
  `tools/soundlevel.cjs` measures the riding mix, not voices, so it does not apply.
- **Sizes** (bytes before -> after): michelle 1,378,968 -> 1,858,968 (141,032 B left under 2 MB, about 20 s of speech:
  room for the finish beat's lines, not much more); pixie 1,650,692 -> 1,663,492.
- **Cost**: 2,330 credits for the two takes, 458 for the two transcriptions: 2,788 (account 68,204 -> 70,992 of
  128,620 used; 57,628 left, next refill 2026-12-29).
- **Wiring**: `main.js` `tutVoice` (no chatter event: `tests/chatter.test.mjs` needs nothing new); `audio.js` `overPause`
  (a card's line round the pause mute), `isReady`, tutorial lines cut by `stopSong`. Tests: `tests/tutorial.test.mjs`
  ("the spoken lines"), `tests/chatter.test.mjs` (the script order and voices.json). Driven headless (`?tutorial=1`,
  `__tf.tutorial.voice()`): step 1's line said once the sprite was in, step 2's on Skip, the "missed" line, the wobble
  card's line over the stopped game and cut when Got it closed it. No console errors.
- Nobody has heard them on a device.

### The finish card's line (2026-12-04, later)

The finish card (Redwood or Skyline, a725008) said out loud: key `card:finish`, event `tutFinish`, appended at the END of
`TUTORIAL_VOICE`. Words: "You're ready to hit the trails, Pixie. Just take it SLOW to start. So... Redwood or Skyline?
Redwood keeps your speed down, so no NOSEDIVE to worry about. Skyline is full speed." No speed in it (the card shows
25 mph or 40 km/h, as the player's units are), as on the other cards.

- **Take**: ONE `eleven_v4` generation, `michelle.10` (`prompt michelle --from 108 --take 10 --tag "warm friendly young
  woman, patient coach, playful"`, the same tag as `michelle.9`): 13.2 s, 242 credits, flow `o8uWEkXuWmpc1iKUHuRq`.
- **Transcription** (`eleven_scribe_v1` on the attached mp3, same flow, 73 credits): every word as scripted, in order;
  spelling only ("slow", "nosedive" in lower case, "So" without the dots).
- **Appended** (`voice_add.mjs append michelle --from 108 --take 10 --cut words`): old part 0 samples differ, the line
  found at 265.735 s (match 0.994, shift 1380), 11.86 s long; nobody else changed, no old line moved.
- **Level**: speech RMS 0.118, peak 0.844 (Michelle's other tutorial lines by the same measure 0.112 to 0.138).
- **Size**: michelle 1,858,968 -> 1,945,093 B (54,907 B left under 2,000,000, about 7 s of speech). Its byte range,
  85,028 B, is the one over the 60,000 B check in `tests/voiceslice.test.mjs` (named there, 90,000 for it).
- **Cost**: 315 credits (account 70,992 -> 71,307 of 128,620; 57,313 left).
- **Checked headless** (`?tutorial=1`, skipped to the finish): the line said as the card opened (one hit, over the
  pause mute), and Skyline cut it (`stopSong`) and reloaded into the ride as Pixie with Michelle and Rootbeer, by day,
  Skyline saved. No console errors. Nobody has heard it.

### The playground's line (2026-12-05)

The owner: "Go ahead and record that line that is there for Michelle as well." Key `play`, event `tutPlay`, appended at
the END of `TUTORIAL_VOICE`: "Now play! Lap it as long as you like." (said once a run as the playground starts).

- **Take**: ONE `eleven_v4` generation, `michelle.11` (`prompt michelle --from 109 --take 11 --tag "warm friendly young
  woman, patient coach, playful"`, as `michelle.9` and `.10`): 3.44 s, 102 credits, flow `LiISXHblfuYy0qsroBIE`.
- **Transcription** (`eleven_scribe_v1` on the attached mp3, same flow, 19 credits): "Now play. Lap it as long as you
  like": every word as scripted, punctuation only.
- **Appended** (`voice_add.mjs append michelle --from 109 --take 11 --cut words`): old part 0 samples differ, the line
  found at 278.038 s (match 0.985), 2.98 s long; nobody else changed, no old line moved.
- **Level** (ffmpeg volumedetect over each line): mean -19.2 dB, max -1.2 dB; her tutorial lines tutBack -19.4 / -1.9,
  tutAgain -17.9 / -0.8, tutFinish -20.4 / -1.5.
- **Size**: michelle 1,945,093 -> 1,969,047 B (30,953 B left under 2,000,000).
- **Cost**: 121 credits (account 71,307 -> 71,428 of 128,620; 57,192 left).
- Nobody has heard it.

### Mushroom trip talk (2026-12-08)

`TRIP_LINES` and conversations 57 to 59 (`chatter.js`; why and when: `docs/features/mushroom-trip.md` section 6). One
`eleven_v4` take per speaker with the character's own voice and tag (`prompt <id> --from N --take K`), one
`eleven_scribe_v1` transcription of each attached mp3, then `voice_add.mjs append <id> --cut words --words <take>.words.json`
(the Trooper's take is named `mannequin.9`, the Mannequin's `trooper.9`, as before).

| speaker | take, flow | new lines | sprite before -> after (B) | credits (take + words) |
| --- | --- | --- | --- | --- |
| rootbeer | rootbeer.12, DYjrXSa7fq9yLwllzlUn | 5 + 3 turns | 1,767,720 -> 1,965,754 | 886 + 187 |
| howlau | howlau.10, jF2WhUCAxnovVwzJKwtA | 5 + 2 | 1,438,213 -> 1,575,904 | 632 + 133 |
| pixie | pixie.10, fFu29CqiLnxCQToOD32h | 5 + 2 | 1,663,492 -> 1,828,612 | 780 + 158 |
| ranger | ranger.9, iVxsWGyWr27mAvfTFmPs | 5 + 2 | 1,331,057 -> 1,472,954 | 823 + 241 |
| bolt | bolt.8, WAmA6ieuaDeP7WAnmN38 | 5 + 1 | 1,447,355 -> 1,581,389 | 921 + 130 |
| trooper | mannequin.9, L2yPfWNoYGx1xtwjL61m | 5 + 1 | 1,366,898 -> 1,488,132 | 563 + 128 |
| mannequin | trooper.9, ICMDOpxVQVoj5Qv3MDxR | 5 + 2 | 1,453,207 -> 1,610,829 | 736 + 160 |
| michelle | michelle.12, GlJPcPSkY9cFUez2Q4Zq | 1 (`tripHuge`) | 1,969,047 -> 1,983,309 | 87 + 12 |
| gent | gent.10, FiLUzDb0dmsQ8IbxhpvG | none (unused) | 1,980,750, unchanged | 89 + 18 |

49 new lines (36 trip lines, 13 conversation turns). Every append: old part 0 samples differ, other speakers
unchanged, no old line moved.

- **Transcriptions**: every take's words as scripted, punctuation aside, except: Ranger's take said four lines twice
  (and a stray "Thank you"), so its align (`tools/data/voice_takes/ranger.9.align.json`) was set by hand to the first
  of each; Bolt's "one hundred percent" came back as "100%" (the cut covers the whole line).
- **Gent**: his one line, "Good heavens! Enormous!", joined to 2,002,875 B, 2,875 B over the 2,000,000 B cap, so it was
  not appended and Gent has no trip lines. Michelle was cut to one line before recording for the same reason. (Both since given all five: "Gent's and Michelle's trip lines (2026-12-12)" below.)
- **Cost**: 6,684 credits (account 74,655 -> 81,339 of 128,620; 47,281 left).
- **Level** (ffmpeg volumedetect, mean / max dB, each speaker's `tripHuge` against their first `otherFall`): rootbeer
  -17.4 / -1.2 vs -16.5 / -2.0; howlau -19.4 / -1.5 vs -19.0 / -1.1; pixie -19.2 / -1.2 vs -16.3 / -2.9; ranger -18.1 /
  -1.9 vs -17.7 / -1.4; bolt -19.8 / -1.4 vs -17.6 / -1.8; trooper -21.8 / -1.7 vs -17.1 / -1.2 (his line is three
  words with pauses, so the mean is lower; the peaks match); mannequin -16.9 / -1.1 vs -16.7 / -0.9; michelle -19.7 /
  -1.6 vs -16.4 / -1.4.
- **Cuts checked** against the words files: Ranger's hand-set intervals hold the first take of each line, whole; Pixie's
  "Ranger, are mushrooms supposed to be this big?" (match 0.764 at append) correlates 0.91 with the take at 22.38 s
  and its 3.06 s reach past "big?" (ends 25.34 s) into silence.
- Nobody has heard them.

### Gent's and Michelle's trip lines (2026-12-12)

The owner, on the offer to raise the sprite cap for them: "Voice caps can always be raised.  🙂". The cap went from
2,000,000 to 3,000,000 B (`tests/chatter.test.mjs`; why: `docs/features/voices.md` "Sprite size"), then three appends
(`voice_add.mjs append <id> --cut words`), each joined to the END of the sprite with `-c copy`:

| speaker | take, flow | lines | sprite before -> after (B) | credits (take + words) |
| --- | --- | --- | --- | --- |
| gent | gent.10, FiLUzDb0dmsQ8IbxhpvG (recorded 2026-12-08, unused till now; its words file reused, no new call) | `tripHuge` "Good heavens! Enormous!" | 1,980,750 -> 2,002,875 | 0 now |
| gent | gent.11, ayta6dGJPZbU73hvj7cZ (words: QUOPGTzAuyiEYnTBYMxN) | `tripField`, `tripColor`, `tripAnimals`, `tripOut` | 2,002,875 -> 2,104,360 | 221 + 95 |
| michelle | michelle.13, nQm78QLI1dfUAWamcV3x (words: QUOPGTzAuyiEYnTBYMxN) | `tripField`, `tripColor`, `tripAnimals`, `tripOut` | 1,983,309 -> 2,071,446 | 218 + 85 |

Voices as before: Gent "Timothy Pemberton Smythe - British Posh" (qkG6pQFWpZTnYnoQZGFs), Michelle "Lana - Young &
Lively" (0zj1iWvloMkAXydIFsJR), `eleven_v4`, one take each, each line with the speaker's style tag.

- **Script order = sprite order**: `tripHuge` first for both (the earlier take), then the other four: `TRIP_FIRST` in
  `tools/voices.mjs`. Every other rider's script is unchanged.
- **Transcriptions** (`eleven_scribe_v1` on the attached mp3s): every word as scripted, punctuation aside; Michelle's
  "Aww" came back "Aw" (spelling only, kept).
- **Checks**: each append decodes the old part of the sprite to the same samples (0 differ); the old file's audio frames
  are byte for byte the new file's (only the leading Info frame, bytes 76 to 221, changed); every older voices.json entry,
  and every other speaker, unchanged; matches 0.959 to 0.999, one shift per append.
- **Download added**: 123,610 B (Gent, on the default ride) + 88,137 B (Michelle) = 211,747 B, about 0.21 MB of the
  16.4 MB of voice files; a ride fetches only its riders' sprites.
- **Level** (ffmpeg volumedetect, mean / max dB, against each speaker's first `otherFall`): gent -17.3 / -1.4; new
  -17.1 / -1.2, -18.3 / -1.8, -17.3 / -1.5 (`tripHuge`), -18.6 / -1.5, -20.0 / -1.9 (`tripOut`, a quieter wistful line;
  peaks match). michelle -16.4 / -1.4; new -17.3 / -0.7, -19.4 / -0.7, -17.6 / -1.7, -18.3 / -1.2 (her older
  `tripHuge` -19.7 / -1.6). The speaker's loudness `level` was re-measured with the append (a 0.1% change).
- **Cost**: 619 credits (account 81,339 -> 81,958 of 128,620; 46,662 left).
- Nobody has heard them.

## Re-record of the Suno first lines, and the gummy bears (2026-12-12)

The owner (2026-12-05): "Forget we ever used suno.  Eleven labs is all we should be using from now on", and "Change that gummy bears line it
sounds to childish. Need something more for the dude onewheelers" (done first for the trailer only).

- **Gummy bears out, burritos in** (after the ride, nothing about drinking): Michelle's taunt `tauntOn[1]` "Loser buys the gummy bears!" ->
  "Loser buys the burritos after the ride!" and `tauntOnReply[2]` "Gummy bears say I win!" -> "Burritos say I win!" (`tools/voices.mjs`
  `TAUNT_LINES`, the reply was not on the owner's list but is the same joke); conversation 17 (Michelle, Gent, `CONVOS` in `src/chatter.js`, turn
  structure unchanged, still four turns, Michelle's second turn untouched): "Gent, want a gummy bear?" -> "Gent, burrito after the ride? My treat." /
  "A bear? Made of gum? How extraordinary." -> "A burrito? Is that a sort of sandwich?" / "Good heavens. I shall need the whole bag." ->
  "Good heavens. I shall need a second one."; conversation 51 (snack check) Michelle: "Gummy bears. Obviously." -> "Burritos. Obviously."
  (Gent's and Michelle's cast notes in `docs/features/voices.md` follow.)
- **Re-record of the first 22 lines** of Michelle, Trooper, Gent (21: his "Chin up" line 2 was already ElevenLabs), Rootbeer, Bolt and the Mannequin,
  same words, each speaker's established voice (`EL_VOICES`, `eleven_v4`, default settings, one generation each, the first line's tag carries the
  character as in the conversation takes, every other line one short delivery tag, `[long pause]` after each): Michelle "Lana" `0zj1iWvloMkAXydIFsJR`,
  Trooper "Sigma Centauri" `bAq8AI9QURijOtmeFFqT`, Gent "Timothy Pemberton Smythe" `qkG6pQFWpZTnYnoQZGFs`, Rootbeer "Mason Reed" `8PwhAQYisogJcn6egCE6`,
  Bolt "Retro Robot" `ZEcx3Wdpj4EvM8PltzHY`, Mannequin "Jerry B." `rHWSYoq8UlV0YIBKMryp`. Michelle's take also carries the four gummy lines (26 lines),
  Gent's the two (23). Take files (`tools/data/voice_takes/`, tags, words and cuts kept; mp3s are on the flows): `michelle.14`, `gent.12`, `rootbeer.13`,
  `mannequin.10` (the Trooper), `bolt.9`, `trooper.10` (the Mannequin).
- **Tool**: `node tools/voice_add.mjs redo <id> --dir D --take K --lines 0-21,34 [--reworded 34] --cut words`, with `prompt --lines` for the take:
  levels each line like `append`, joins them to the END of the sprite (old part byte for byte the same: 0 samples differ), and REPLACES each line's
  voices.json entry in place (same event, same position; every other entry and every other speaker unchanged; a guard stops it when a slot does not hold
  the line it replaces, unless `--reworded`). The superseded Suno segments stay in the files unused (the Suno takes' mp3s are long gone, so a rebuild is
  not possible); a later compaction of the sprites could drop them (about 300 kB each) but would move every `t`.
- **Flows and credits** (take / transcription): Michelle `HG6utHV9pRFaT19Gkh52` 611 / 324, Gent `TcuLZx8JSL7k4VzghUSY` 580 / 359, Rootbeer
  `RMnX75irJlrat7FKPgg5` 498 / 312, Trooper `UCaRDpHWGQ4dmjfTnP5Z` 486 / 297, Bolt `kjf1XZMiQcTCBKoYdm5a` 544 / 337, Mannequin `bc24bdNWAvsIclo8gcBs` 499 / 315:
  **5,162 credits** in all (3,218 takes, 1,944 transcriptions; account 81,958 -> 87,120 of 128,620, 41,500 left).
- **Checked** (real transcription of each take, scribe v1): every line was said word for word apart from the spelling "bollie" (heard "bally" / "bolly" in all six
  takes, as before), Michelle's "Ooh." (heard "Oof"), Bolt's "Pushback" (heard "Push back"), the Trooper's "Woo. Hoo." (heard "Woo. Phew."), the Mannequin's
  "Agh!" / "Hyah!" ("Ah." / "Hee-yah."); no direction tag was spoken. The noises (Oof, Hup, the laugh, the whoop) do not transcribe reliably, so the cuts for
  lines 17 to 21 were set by hand from `silencedetect` (-40 dB) and the word times (`<take>.align.json`): the `[whooping]` tag produced a whoop BEFORE the
  spoken one in most takes ("Woo! Tally ho!", "Woo-hoo, woo-hoo", "Woo-hoo ... Yee-haw"): only the spoken one is cut; the laugh line is the short laugh
  the tag produced (Gent: two "ha"s; Michelle, Rootbeer: one burst). Bolt's take has no "Oof" word: its cut is the grunt and the sound after it (52.97 to 54.21 s); his "You lead! I will follow!" came out as "Yeah, you lead. I will follow." and the cut starts after the "Yeah" (43.48 s, a -31 dB dip).
- **Loudness** (RMS dB of the cut lines in the sprite, mean and range; `VOICE_RMS` normalisation, `tools/voice_levels.mjs` on the whole sprite):

| speaker | new lines | their RMS | the speaker's other lines |
| --- | --- | --- | --- |
| Michelle | 26 | -18.7 (-20.6 to -16.3) | -19.1 (-22.0 to -16.8) |
| Trooper | 22 | -19.6 (-22.8 to -16.4) | -19.3 (-23.6 to -16.3) |
| Gent | 23 | -18.6 (-22.4 to -16.0) | -18.6 (-22.3 to -16.3) |
| Rootbeer | 22 | -18.8 (-23.3 to -16.4) | -19.0 (-23.3 to -16.3) |
| Bolt | 22 | -19.1 (-21.9 to -16.3) | -19.3 (-25.0 to -16.4) |
| Mannequin | 22 | -18.0 (-21.3 to -16.5) | -18.3 (-21.5 to -16.3) |

  Peaks -1.4 to -1.7 dB everywhere, the sprites' `level` re-measured (changes of 0.5 to 1%).
- **Sizes** (bytes, before -> after): michelle 2,071,446 -> 2,412,474; trooper 1,488,132 -> 1,751,263; gent 2,104,360 -> 2,459,102; rootbeer 1,965,754 -> 2,247,719;
  bolt 1,581,389 -> 1,908,520; mannequin 1,610,829 -> 1,915,469. All under the 3,000,000 cap; 1,872,637 bytes more across the six (a ride downloads only
  the sprites of the riders on it: +263 to +355 kB each).
- Nobody has heard any of it: the new first lines sit beside their older ElevenLabs lines in the same voice now, so the voice no longer changes within a speaker.

## Ring world lines (2026-12-25)

The owner: "Yes, have some reactions to it.  I am thinking they are just trippin again and seeing things.  🙂." (`docs/features/ringworld.md` "What they say").

- **What**: all nine riders, 65 lines: `ringSee` x 2 and `ringGone` x 1 each (`RING_LINES`), then their turns of conversations 60 to 69 (38). Each
  speaker's established voice (`EL_VOICES`), `eleven_v4`, one generation each, a short direction tag a line (`<take>.tags.json`), `[long pause]` after each.
- **Takes** (take: lines; flow; credits take / transcription): `rootbeer.14` 9 lines `AAymcXremRIH5EGLk6iy` 348 / 166; `howlau.11` 9 `Yml4Q2OC2uleEG7lUKNm`
  324 / 155; `gent.13` 7 `7rArOh0SZfzar3ZUyq08` 266 / 153; `michelle.15` 7 `dZpt15pEGdjxgNg3wxsc` 255 / 119; `pixie.11` 7 `jsJoKdnAOuTUlufsty6X` 222 / 138;
  `mannequin.11` (the Trooper) 7 `uvSQEuMbB0BJcrwFRLq7` 235 / 136; `trooper.11` (the Mannequin) 7 `zfWnSNKN2oXCBpa2pQVF` 253 / 153; `bolt.10` 6
  `0Q2U5QpClHr7i4OmgcCI` 246 / 133; `ranger.10` 6 `pyVjILGQ0Cn4XH2z9Gpa` 210 / 120. Transcriptions on flow `kRGkzLaFRVlYL8pGYDu6`.
- **Cost**: 3,632 credits (2,359 takes, 1,273 transcriptions; account 89,521 -> 93,153 of 128,620). No line was recorded twice.
- **Checked** (real transcription of each mp3, scribe v1): every line said word for word, no direction tag spoken. Heard differently only in spelling: Ranger's
  "seein'", "writin'", "nothin'" (heard with the g), Pixie's "Aww. Bye bye" ("Aw, bye-bye"), and Rootbeer's opening "Uh," which the transcriber leaves out
  (it is in the cut: the line starts at 0.05 s, the "Uh" at 0.24).
- **Appended** (`voice_add.mjs append --cut words`): the old part of every sprite decodes to the same samples, no old line moved.
- **Sizes** (bytes, before -> after): rootbeer 2,247,719 -> 2,414,850; howlau 1,575,904 -> 1,727,675; gent 2,459,102 -> 2,619,284; michelle 2,412,474 -> 2,551,994;
  pixie 1,828,612 -> 1,971,240; trooper 1,751,263 -> 1,871,583; mannequin 1,915,469 -> 2,068,703; bolt 1,908,520 -> 2,041,457; ranger 1,472,954 -> 1,584,496:
  1,279,265 B more in all, 112 to 167 kB a rider on the ride. (Every ride downloads its riders' sprites whole, so an ordinary ride pays this too.)
- Nobody has heard them.

**Audio generation is ElevenLabs only (owner, 2026-12-05: "Forget we ever used suno.  Eleven labs is all we should be using from now on").** Speech, sound effects and music all go through the ElevenLabs connector (`mcp__ElevenLabs__*`); do not use the Suno tools. The menu music is `eleven_music_v2_5`: `docs/features/menu-music.md`.
