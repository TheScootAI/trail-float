# Voices

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

Recorded speech: friends' comments, everyone's noises, Rootbeer's catch phrase, the strangers' shouts and
the trail traffic's greetings, one mono mp3 sprite per speaker. Code: `chatter.js` (who says what, when),
`audio.js` `Sound.say`, `hud.say`, `tools/voices.mjs` (scripts and build), `voices` skill; `tests/chatter.test.mjs`.
How each batch was recorded, cut and checked (voices, takes, flows, transcriptions, credits, sizes) is in
`docs/voices.md`: read it before recording or rebuilding a sprite.

- **The ask** (the owner: "dialog voices for things like when people fall to make comments and such, or
  fun noises when people bonk etc. Use all the onewheel lingo"). Friends comment ("Yard sale!", "Send
  it!", "Feel that pushback? Ease off!") and everyone makes noises (ouch at a wipe-out, hup on a bonk,
  whoo after big air).
- **Who has a voice** (`public/assets/voices/voices.json`, checked 2026-11-29): the nine riders
  `michelle trooper gent rootbeer bolt ranger pixie howlau mannequin` (28 lines each, Rootbeer 30 with his
  catch phrase and rut song; since 2026-12-02 every one of them also has conversation lines, event `convo`:
  Michelle 21, Trooper 20, Gent 43, Rootbeer 33, Bolt 20, Ranger 19, Pixie 25, HowLau 30, Mannequin 21: see
  Conversations and "More conversations, by cast" below; and since the pile-ups, nine pile-up lines each, events
  `pileHit` / `pileHurt` / `pileLook`: `pileups.md`; and six Bart Miller lines each, events `bartFall` / `bartSelf` /
  `bartPush`: "Bart Miller lines" below; and since 2026-12-03 twelve taunt lines each (`taunt.md`) and the steep-face
lines, events `steepScrape` / `steepCommit` / `steepClear` / `steepFall`: 3 / 3 / 3 / 2 each, Gent 2 / 2 / 2 / 1 (his
sprite was then 1,980,750 B of the 2,000,000 limit): `tail-drag.md`; and since 2026-12-04 the Learn to ride lessons'
lines, one event each (`tutOn` ... `tutAgain`, `tutFinish`): Michelle 20, Pixie 1 ("For science!"), nobody else: `tutorial.md`,
"Voices"), the strangers `parkranger` (6) and `karen` (7), and the trail traffic `hikerf` `hikerm`
  (17 entries each), `biker` (10), `kidgirl` `kidboy` (15) and `wheeler` (10). A character without an
  entry is silent (`useVoices` skips it, `Chatter._can` returns false). The Trooper and the Mannequin
  swapped voices on request ("I feel the mannequin voice and the trooper voices are reversed"): `TAKES`
  in `tools/voices.mjs`.
- **ElevenLabs budget** (account usage read 2026-12-12, after Gent's and Michelle's trip lines; 81,339 before them):
  creator tier, 81,958 of 128,620 characters used this month, 46,662 left, next refill 2026-12-29.
- **Sprite size**: keep every sprite at or under 3,000,000 bytes (`tests/chatter.test.mjs`; raised from 2,000,000 on
  2026-12-12, the owner: "Voice caps can always be raised."). The old cap (37e1418) dated from whole-sprite decoding
  (about 0.5 MB of memory a line). Since `voiceslice.js` a sprite is held only as its compressed bytes (one per rider on
  the ride) and its lines are decoded one at a time into an 8 MB LRU; the service worker stores a file only when the game
  fetches it (no precache), so a sprite costs its own download and those bytes. What the cap still bounds: that download,
  and the whole-decode fallback for a sprite whose cut will not decode (56 kbps: 3,000,000 B is about 430 s, about 82 MB
  of float32 at 48 kHz). Largest now (after the 2026-12-12 re-record, which left the superseded Suno segments in the files unused): Gent 2,459,102, Michelle 2,412,474, Rootbeer 2,247,719 (about 75 s of speech left in Gent's).
- **The tutorial's lines** are not chatter events: `src/tutorial.js` `TUTORIAL_VOICE` (key, speaker, event, words) is
  the table, `tools/voices.mjs` appends it to Michelle's and Pixie's scripts, `main.js` `tutVoice` says them (a beat's
  line as it begins, a card's over the stopped game, the "again" lines after a miss or a fall; one at a time, cut off
  as the lesson moves on, or as a finish card's button leaves the page). The finish card's line (`tutFinish`, 11.9 s,
  85 KB) is the one line over 8 s / 60 KB (`tests/voiceslice.test.mjs` names it). `tests/tutorial.test.mjs` checks every key against voices.json.
- **Format**: `voices.json` is `{ id: { file: 'voices/<id>.mp3', level: { "44100": { rms, peak }, "48000": ... }, lines: { event: [{ t, d, text }] } } }`
  (`t`, `d` seconds into the sprite; `d` is also how long the speaker is busy; `level` the whole sprite's loudness as a
  browser decodes it at either rate, written by `tools/voices.mjs`, `tools/voice_add.mjs append` and
  `tools/voice_levels.mjs`; without it a sprite is decoded whole once to measure it, as before). Change a line in
  `tools/voices.mjs` (or `SHOUTS` / `LINES` in `passersby.js` for strangers and traffic), never by hand,
  and rebuild only the named speakers (`node tools/voices.mjs <dir> <id> ...`): a run without names
  writes voices.json from scratch and drops every speaker whose take is not in `<dir>` (the takes are
  not in the repo). New takes are appended after the old lines so no segment moves.
- **Playback**: `Sound.say()` plays a segment through the same graph as everything else (so pause,
  `unlock()` and the silent switch apply), panned to the speaker and quieter with distance; `hud.say()`
  shows `Name: "line"` as a subtitle the "Bonk!" / "X is down" notes cannot overwrite while it lasts.
  Each speaker is set to one loudness from its whole sprite's (`VOICE_RMS`, `VOICE_PEAK`, from `level`), and the
  riding bed ducks under a line (`DUCK`). Sprites load after the title screen, only for the characters on this ride
  (again when the pick changes), plus the strangers' and the traffic's on every ride, solo included (`rideVoices()` in
  `chatter.js`, `main.js syncVoices()`); a failure is a warning and a silent ride (strangers and traffic fall back to
  synthesised cues). Nobody has heard any of them on a phone yet.
- **Lines decoded one at a time** (the owner, 2026-12-03: "Can you load the lines while they are riding, play them
  when ready and then discard them?"). The sprites stay compressed (about 6 MB for the default ride with the strangers
  and traffic). A line is cut out of its sprite by byte range, whole mp3 frames (`src/voiceslice.js`: `mp3Frames`,
  `lineSlice`; 8 frames before it for the bit reservoir, 2 after), decoded on its own and kept in a small LRU
  (`VoiceCache`, `VOICE_CACHE` 8 MB of PCM in `audio.js`), then dropped. Every line of all 17 sprites decodes sample for
  sample as the same stretch of the whole file (ffmpeg; headless Chromium at 44.1 kHz: the same; at 48 kHz within 2
  samples, the resampler's phase). `level` matches Chromium's own whole decode to 0.001 dB at both rates. A speaker becomes playable (`voiceLines`) once the Ride tap has made the context and one of its lines has
  decoded (the probe); a sprite whose cut will not decode is decoded whole, the old way.
  - **Ahead**: `Chatter.upcoming()` names who may say which event in the next 1.5 s (the queue; the running
    conversation's next turn), read only (`tests/voiceslice.test.mjs` rides the same events with and without it:
    the same lines at the same moments); `main.js` hands it to `sound.prepare()` every step, at most `VOICE_AHEAD` 20 s
    of lines, at most `VOICE_INFLIGHT` 3 decodes at once (so a line asked for now never queues behind a batch). Noises (ouch / hup / whoo) and a passer-by's greeting are picked and said in the same step: decoded then.
  - **When ready**: `say()` plays a line at once when it is decoded, else when its decode is back, if within
    `VOICE_LATE` 0.2 s (under chatter's 0.25 s pad after a line, so lines never overlap); later than that it is skipped,
    as for a speaker with no recording (the subtitle still shows). A fall that cuts a conversation or the rut song
    cancels one still decoding. `say()` returns true for a line it will play (the passers' synthesised stand-in is not
    played as well).
  - **Measured** (headless Chromium at 44.1 kHz, default ride Rootbeer with HowLau and Gent plus the strangers and
    traffic; `__tf.voices()` reads the numbers live): decoded audio resident at most 8.05 MB (whole sprites: 153 MB at
    44.1 kHz, 167 MB at 48 kHz, worked out from the sprites' lengths, not measured on the old code), plus 6.1 MB of
    sprites now kept compressed (the old decode let go of them). A line decodes in 4 ms (median; 17 ms p95, 26 max);
    75 s of riding with 47 lines, 36 of them forced cold: a cold line starts 4 ms late (median; 12 max), none skipped.
    With decodes slowed to a phone choking (one at a time, at least 40 ms each): a cold line 41 ms late (median; 148
    max), none skipped; 150 s of chatter on its own (13 lines): 11 found decoded ahead, 2 cold (62 ms late).
    The designed worst case: up to `VOICE_LATE` 0.2 s late, then skipped with the subtitle still shown.
    Not measured on a phone; Safari's decoding of a headerless cut is untested (`sliceStart` finds the line in a
    decode that trims its start; a cut that will not decode falls back to the whole sprite; a probe that decodes
    but misaligns would go unnoticed).
- **Rules, all for sparseness** (the grit must not be buried): one speaker at a time; priority falls >
  water > bonk / air > steep-drop talk (`P_DROP` 1.5) > passed / chase / pushback / start / chat, a
  higher one drops pending lower ones; quiet gaps and per-event cooldowns (a bonk is commented on about
  one time in three or four, never within 8 s of the last); never the same variant twice running; a
  friend further than 40 m (`HEAR_DIST`), or lying down, says nothing; the player's own character only
  makes noises (and Rootbeer's catch phrase and rut song, its turns in a conversation, its taunts and its
  `steepCommit` shouted at a steep face's drop-in, never during the scrape or a fall; after a tail fall a
  friend's `steepFall` once the player is up, 2 s on: `tail-drag.md`, "The commit line"); solo rides only have the
  noises, the catch phrase, the song and the drop-in shout; nothing in the menu or paused.
  Who speaks is decided when the line is due, not when the event happened. `tests/chatter.test.mjs`
  pins the rules and requires every event of every character in the real `voices.json`.
- **Slow poke and steep drops** (lines 22 to 27 of each rider's script, `MORE`): `slowpoke` x2 (a friend
  who pulled over a long way ahead, when the player arrives), `dropWait` x2 (a friend standing at the
  lip: one as they stop, the other 5 s after it ends if they are still there, through `ctx.ponder`),
  `dropGo` x1 (rolling in alone), `dropCheer` x1 (the player dropped in first). `main.js` `listen()`
  raises the drop events from `buddy.ponder`.
- **Rootbeer's catch phrase** (the owner: "Rootbeer has a catch phrase. 'I am Rootbeer...Rootbeer
  Float. Get it?'"). Chatter event `catchphrase`, one line, Rootbeer only (`SIGNATURE` in
  `tools/voices.mjs`, `SIGNATURE_EVENTS` in `chatter.js`, not in `EVENTS`). `Chatter._catchphrase`,
  driven by riding time (`CATCH`). **Now (owner, 2026-12-05: "rootbeer seems to always say his line at the start.  Want to make it random and only said once.")**:
  ONCE a session per character (`Chatter.catchHeard`, kept by `main.js` in sessionStorage `tf-catch`, so a reload or a
  new ride does not repeat it; `onCatch` tells main.js); as the PLAYER's character (the one exception to "noises only")
  at a random time `CATCH.first` 25 to 300 s after the board first goes over 2 m/s (never while `crashed`); as a FRIEND,
  when he first catches up (was over 2 m behind, now level or ahead within 15 m) or `CATCH.friendFirst` 30 to 300 s in,
  whichever is first, within `HEAR_DIST` and not lying down. Priority `P_CHAT`; one not said is tried 10 s later
  (`CATCH.retry`). Before: once 4 to 7 s after getting going on each ride, then again at a random time 7 to 20 minutes
  (owner, 2026-12-05: "He says I am rootbeer a bit much.") later (owner, 2026-12-03: "have the \"I am Rootbeer....\" line just happen randomly after you you heard it once");
  a friend 20 to 40 s in, then every 10 to 20 minutes. `tests/chatter.test.mjs` ("said once a session").
- **The strangers' shouts** (`parkranger`, event `ranger`; `karen`, event `karen`): line i is variant i
  of `SHOUTS` in `passersby.js`, which `tools/voices.mjs` imports as their script (`STRANGERS`), so
  subtitle and recording cannot differ. See Trail traffic for when they are said.
- **The trail traffic's greetings and hoots** (the owner: "All the hikers and what not should have their
  lines recorded", plus lines they have heard people say: "Are you from the future?", "That looks so
  fun!", "How are you controlling that?"). One voice id per voice (`PASSER_VOICE` in `chatter.js`: kind
  -> its voices; `PASSERS` in `tools/voices.mjs`: voice -> kind). A voice's script is `passerScript(kind)`,
  every line of `LINES[kind]` once in order of first appearance; its voices.json entry has one list per
  mode (`oncoming`, `ahead`, `overtake`) in which item i is `LINES[kind][mode][i]`.
- **The first of each kind speaks** (the owner: "The first Karin, Hiker, ranger, etc should all say something
  the first time. that way people playing for the first time know there are voices."): the first hiker,
  biker, kid, onewheeler, ranger and Karen of a ride always say their line when the voice is loaded
  (`passersby.js` `FIRST_KINDS`; `chatter.js` `FIRST_WAIT`, `hasVoice`, `missed`, event `greet`). They wait
  up to 4 s for a free moment instead of being dropped; one speaker at a time still holds. Details and the
  per-kind chances (hikers and kids 0.375 since "The hikers are a bit too quiet now"): Trail traffic.
- **Testing in a browser**: `__tf.say(who, event, variant)` plays a line and shows its subtitle;
  `__tf.chatter` is the decider. In headless screenshots CSS transitions do not advance: set
  `style.transition = 'none'` on `#air` to see a subtitle.
- **Pushback comments are rare** (the owner: "The friends mention minding the pushback too much. First
  time is fine on a ride. And maybe after a fall."): `Chatter.pushbackArmed`. The friends say it once per
  ride (armed again by `{ type: 'start' }`, the same place `newRide` is signalled); since 2026-12-05 not again
  after a fall either (the owner: "make sure we are only getting one push back comment from any friend per ride.  it gets annoying to hear it too many times"); it is used up only when a friend actually
  says it (nobody near enough: still armed). The old 45 s repeat is gone; `COOLDOWN.pushback` is 10 s, a
  safety only. `tests/chatter.test.mjs`.
- **Rootbeer's rut song** (the owner: "Rootbeer is also known for singing a song in the ruts.  I forget how
  it goes but it is something about the rut itself."). Chatter event `rutsong`, one line, Rootbeer only
  (`SONGS` in `tools/voices.mjs`, in `SIGNATURE_EVENTS`, not in `EVENTS`). The lyrics (made up: the owner
  forgot them) are also the subtitle: "Rut, rut, rutting down the trail! I'm in a rut and I love it!"
  (about 6 s since 2026-12-01: "Cut out the whole last part from the Rootbeer part"). Only as the PLAYER's character (a Rootbeer friend
  never sings), when `main.js` hands chatter `inRut` (`sim.inRuts`, the wheel in a rut section's or a
  long steep's grooves, `_g.r > 0.3`): `Chatter._rutsong` queues it at `P_CHAT` (waits `RUT.wait` 6 s for
  the quiet, a fall or shout drops it, never while `crashed`), ONCE per section: it is armed again only
  after `RUT.rearm` 15 s out of the ruts (and `COOLDOWN.rutsong` 60 s). Silent without the line in the
  bank. `tests/chatter.test.mjs`. A fall (`onCrash`) cuts the song off mid-line (`Chatter.songCut`, `Sound.stopSong()`, the subtitle cleared), so the ouch is not held behind its 9 s. It relies on `sim.inRuts` (physics.js). Recording: `docs/voices.md`.


## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "dialog voices for things like when people fall to make comments and such, or fun noises when people bonk etc. Use all the onewheel lingo" (CLAUDE.md "Voices"), with onewheel lingo; later recorded conversations ("Record some conversations between the riders.  Do a trial with just Rootbeer, Howlau and Gent.  Rootbeer and Howlau are brother in laws.  Rootbeer married his sister.  Gent is visiting from England and they are showing him these trails.") and "Ok the conversations are great.  Can you make a bunch more between the different characters.  I don't have any other backgrounds or relationships for the rest so it is all up to your imagination." The backgrounds of Rootbeer, HowLau and Gent are the owner's; everyone else's are invented, so nothing may be invented about Rootbeer or HowLau (real people).
- **Tried and changed**: the Trooper and the Mannequin swapped ("I feel the mannequin voice and the trooper voices are reversed"); the rut song cut short ("redo the rut song.  Cut out the whole last part from the Rootbeer part.") and limited ("Don't sing the rut song more than once every 10 minutes."); the catch phrase always at the start became random and once ("rootbeer seems to always say his line at the start.  Want to make it random and only said once."); gummy bears out ("Change that gummy bears line it sounds to childish. Need something more for the dude onewheelers"); Suno takes re-recorded in ElevenLabs (all audio is ElevenLabs only).
- **Why lines decode one at a time** (`voiceslice.js`): "Can you load the lines while they are riding, play them when ready and then discard them?" (stream, use, drop: whole decoded sprites cost about 40 MB each).
- **Why a sprite may be 3,000,000 B**: Gent and Michelle had run out of room under 2,000,000 B; the owner: "Voice caps can always be raised."
- **Bart Miller**: a real person: no jokes about his injuries, nothing invented or insulting (`docs/rules.md`).

## The rut song at most once every 10 minutes (2026-12-01)

The owner: "Don't sing the rut song more than once every 10 minutes." `COOLDOWN.rutsong` is 600 s (it was 60), on top of once per rut section.


## Conversations (2026-12-02)

The owner: "Record some conversations between the riders.  Do a trial with just Rootbeer, Howlau and Gent.
Rootbeer and Howlau are brother in laws.  Rootbeer married his sister.  Gent is visiting from England and
they are showing him these trails."

(This section is the trial as it was built; the rules were then generalised from "these three" to "a
conversation's cast": read "More conversations, by cast" below for how it is decided today. Everything here that
is not about WHO still holds.)

A trial: ten short scripted exchanges (four or five turns, 45 lines in all) between the three while they
ride. Rootbeer married HowLau's sister (never named: "my sister", "your sister"); Gent is over from England
and being shown the trails. Each can be said anywhere on a ride: none refers to a place.

- **One table**: `CONVOS` in `src/chatter.js`, a list of conversations, each a list of `[speaker, text]`
  turns. `tools/voices.mjs` imports it (`convoLines(speaker)`: that speaker's turns through the table, in
  order) as the END of each of the three's script, event `convo`, so the words are written once and the
  subtitle cannot differ from the recording's script. In `voices.json` a speaker's `lines.convo[i]` is their
  i-th turn through the table. **Adding or changing a conversation means recording**: append new
  conversations at the END of `CONVOS` (earlier lines keep their index) and record the new lines as one more
  take per speaker; changing an old line needs that speaker's line redone.
- **Who, when** (`Chatter._convo`, `CONVO`; nothing raises one, `update()` starts it by riding time like the
  catch phrase):
  - (the trial: only when the ride was exactly Rootbeer, HowLau and Gent, with all their lines in the bank. Now:
    when every speaker of the conversation is on the ride and each of its turns is in the bank; see below);
  - the first 60 to 90 s into a ride (`CONVO.first`), the next 3 to 5 minutes after the last one ended
    (`CONVO.again`);
  - it starts only when both friends are within `CONVO.near` 25 m (riding together, well inside `HEAR_DIST`
    40 m; distance decides the start only: once started it is said to the end however far they drift, because
    the friends ride ahead and wait and half a conversation is worse than a faint one), nobody is down, the
    player is not crashed, no friend stands at the lip of a steep drop, nobody is talking, chat's quiet has
    passed (7 s since the last spoken line), no chat line is waiting, and nothing above the chat (a fall,
    water, a bonk or big air that is commented on, steep-drop talk, a stranger's shout) is waiting or was
    raised within `CONVO.calm` 6 s. Until then it simply waits (it is decided when due, like everything else);
  - the turns follow each other `CONVO.gap` 0.35 s apart, one speaker at a time, each from where its speaker
    is (`Sound.say` panned, `hud.say` subtitle `Name: "line"`: the existing path). While it runs the chat is
    not said (a pass, the pushback, the catch phrase, the rut song wait or lapse), nor a near miss's whoop;
  - **anything above the chat cuts it off**: the line being spoken stops (`Chatter.songCut`, which `main.js`
    `cutLine()` reads every frame before anything new is said: `Sound.stopSong()` fades it in 0.03 s and
    `hud.unsay()` takes the subtitle away), the remaining turns are abandoned and the interrupting line (the
    ouch, the shout) is said at once. That includes the player's own "hup" on a bonk and "whoo" after big air
    when chatter decides to say one (about one bonk in three): the request listed bonks and air among what
    interrupts; if conversations are cut too often by them, that is the rule to relax (`_add`). A friend
    pulling up at a steep drop, the menu or a pause end it after the turn being said. A conversation that was
    cut off counts as played;
  - each conversation the ride's riders can have is played once, in a random order, before any is played again,
    and never the same one twice running (`_nextConvo`; what was played outlives a ride). Deterministic for a seed, with its own random
    stream (`vrng`), so no other chatter sequence moved; `main.js` salts it with the clock
    (`setConvo(mode, Date.now())`) so each visit starts on another one.
- **The player's character speaks its turns.** This is a deliberate exception to "the player's own character
  only makes noises", like the catch phrase and the rut song: the owner asked for conversations between these
  three, and the player is one of them.
- **Switches**: `?convo=0` no conversations; `?convo=N` (1 to 56; 59 since 2026-12-08, 57 to 59 zoned to the mushroom trip) plays conversation N about 5 s into the
  ride (`CONVO.soon`; it only waits for whoever is talking, and still needs its riders and their
  sprites), then the usual cycle. `__tf.chatter.setConvo('3')` does the same in the console.
- **Tests**: `tests/chatter.test.mjs` (the table; order of turns and the gap; the three in any seat and nobody
  else; the gates; nothing bigger just before; cut off by a fall of any of the three, by a shout, by
  steep-drop talk, not by a near miss; chat kept out; pause; the cycle, determinism, the salt; the switches;
  every turn in the real `voices.json` word for word).
- **Checked headless**, twice. With the test harness (player on autopilot with two `buddy.js` friends, the
  real `voices.json` as the bank): `?convo=1` gave the hello at 2.5 s, then the five turns of conversation 1
  at 5.0, 8.0, 9.9, 12.6 and 14.4 s (Gent, Rootbeer, HowLau, Rootbeer, Gent); with a staged fall 0.8 s into a
  third line the line was cut, the ouch came in the same frame and no further turn followed. In the real game
  loop (headless Chromium, `__tf.run` on the autopilot at 18 mph, the indexed lines copied into
  `sound.voiceLines` since nothing decodes without a tap, subtitles read from `hud.say`): `?convo=1` showed the
  five subtitles in order from 4.5 s;
  `?convo=5` with a fall staged at 7 s cut the first line (sound stopped, subtitle gone) and HowLau's "Shake it
  off, float on." followed at 8.3 s; `?convo=0` had none in 2 minutes; Michelle with HowLau and Gent had none.
  Unforced, at 18 mph the first came at 63.5 s (conversation 1, all five turns) and the next at 293.8 s, cut
  1.5 s in by something above the chat that had no subtitle (which one was not logged); at 13 mph the first came at 80.5 s (conversation 4, all five).
- **How often the three are together** (the same 6 minute runs): at 18 mph both friends were within 25 m all
  the time; at 13 mph (Redwood's speed until one is picked) only 13% of the time, within 40 m 36%, because
  the friends ride ahead and wait. A conversation waits for such a moment, so a slow rider hears fewer (and its
  later turns from further away: `Sound.say` plays a speaker beyond 46 m at 35%). **If conversations turn out too rare, `CONVO.near`,
  `CONVO.first` / `CONVO.again` and the bonk / air rule above are the numbers.**
- **Not verified**: nobody has heard them (no audio here): the voices, the accents (Gent's British delivery,
  whether each line sounds like its speaker's older lines), the acting, the timing of the back-and-forth, the
  0.35 s gap, the fade when one is cut. Decoding of the joined sprites was checked in headless Chromium only,
  not Safari. Recording: `docs/voices.md`.

The scripts (speaker: line), in table order:

1. Gent: I say, how do you two know each other? / Rootbeer: I married his sister. / HowLau: Best thing that
   ever happened to him. / Rootbeer: He is not wrong. / Gent: Splendid! A family that floats together.
2. HowLau: So, got trails like this back in England? / Gent: We have lanes, old chap. And a great deal of
   mud. / Rootbeer: Mud we can find you, buddy. / Gent: How terribly kind.
3. Rootbeer: How's the weather treating you? / Gent: Sunshine! Twice in one week! I may faint. / HowLau:
   Hang in there, my man. / Gent: At home we would call this a miracle.
4. Gent: I say, when do we stop for tea? / HowLau: Tea? We brought trail mix. / Gent: Trail mix. Good
   heavens. / Rootbeer: There is root beer in the truck, buddy. / Gent: Now you are simply showing off.
5. HowLau: Hey, I am telling my sister you ate it last week. / Rootbeer: That was a controlled dismount. /
   HowLau: You rolled into a bush, my man. / Gent: A controlled bush, surely. / Rootbeer: Thank you. See? He
   gets it.
6. Gent: Remind me. What is the pushback, again? / Rootbeer: The board lifts its nose and says, easy there. /
   HowLau: And then you ease off. Unlike this guy. / Rootbeer: Hey, I ease off. Eventually. / Gent: Rather
   like my old horse.
7. Rootbeer: You keep drifting left, buddy. / Gent: Force of habit. At home we ride on the proper side. /
   HowLau: Out here, the proper side is the one with no tree on it. / Gent: Noted, old bean.
8. Rootbeer: Dinner at our place after this. Your sister is making lasagna. / HowLau: She learned that from
   me, you know. / Rootbeer: She says the opposite, buddy. / Gent: I shall judge for myself. Twice, if I may.
9. Gent: I believe I have the hang of this bonking business. / HowLau: Preload, then pop, right on the rock. /
   Gent: Preload, pop. And if one misses the rock? / Rootbeer: Then you find out how soft the dirt is. / Gent:
   Most reassuring. Thank you both.
10. Rootbeer: So, what do you think of our trails? / Gent: Marvellous! I may never go home. / HowLau: Told
    you. Best dirt in the world. / Gent: I shall write to everyone in England. They will be furious.


## More conversations, by cast (2026-12-02)

The owner: "Ok the conversations are great.  Can you make a bunch more between the different characters.  I don't
have any other backgrounds or relationships for the rest so it is all up to your imagination."

43 more (numbers 11 to 53; 187 lines): one for EVERY pair of the nine riders (36, numbers 11 to 46) and seven
three-way ones (47 to 53). Every rider is in ten or eleven. With the trial's ten the table has 53.

### Cast

Who the nine are when they talk. Later writers: keep to this. **Rootbeer is the owner's own character and HowLau a
friend of the owner's: nothing is invented about them** beyond what the owner said (Rootbeer married HowLau's sister,
who is never named: "my sister", "your sister"; they are showing Gent their trails; Rootbeer's catch phrase; he sings
in the ruts). What is listed for those two is only how they already talk in their recorded lines. The other seven are
made up, as the owner asked ("it is all up to your imagination"). Warm and family-friendly throughout; teasing is
always kind.

- **Rootbeer** (the owner's character; "buddy"). Laid back, a chuckle in everything, proud of a bad pun ("I just go
  with the float", like the catch phrase's "Get it?"). Hums and sings on the trail; calls a fall a "controlled
  dismount"; eases off the pushback "eventually". A root beer float is "a lifestyle". Nothing else about him is ours
  to make up.
- **HowLau** (the owner's friend; "my man", "my friend"). Easygoing, the dry one of the pair, teases Rootbeer and
  everyone else gently, always has trail mix ("mostly extra chocolate"), practical advice in few words ("Wiggle your
  toes, my man"). Nothing else about him is ours to make up.
- **Gent** (visiting from England, shown these trails by Rootbeer and HowLau; "old chap", "old bean", "dear boy").
  Posh, theatrical, delighted by everything American: burritos, cowboys, sunshine. Tea, standards (he irons his
  socks), an old horse at home, letters to England. Translates trail slang into Queen's English ("do proceed with
  vigour"). Polite even when alarmed.
- **Michelle** (upbeat, quick, competitive). The one who organises the ride and keeps count of everything: bonks,
  bets, Rootbeer's controlled dismounts. Always wants burritos after the ride. **Pixie's older cousin** ("little cousin"): proud of
  her, teases her. A standing taco bet with the Mannequin.
- **Pixie** (the youngest, newest to the board; giggles, "silly", "speedy"). Michelle's little cousin, copies
  everything she does, "especially the falling". Asks a hundred questions and loves every answer. Purple is her
  colour (her hair), her board is called Sparkle, she brings star-shaped cookies. Looks up to Ranger.
- **Ranger** (gravelly, unhurried; "partner", "kiddo" for Pixie). Has ridden trails "since before that board of yours
  was invented"; campaign hat, bedroll, camp coffee "strong enough to float a horseshoe"; his knee tells the
  weather. Short dry answers and one-line wisdom ("Everybody falls. Riders get back on."). The group's mentor,
  Pixie's above all. Never owned a cow. (He is not the park ranger who tells riders off: that is a stranger.)
- **Trooper** (deadpan robot; speaks in reports: "Negative.", "Compliment logged.", "Processing."). Claims to have no
  favourites, no smile and no sense of humour, and gives in every time (a little smile, purple, a joke understood a
  minute late). Quotes odds. Insists it is not a race. Bolt's reluctant big brother.
- **Bolt** (the cheerful robot; exclamation marks, "friend", percentages). Loves everything at one hundred percent,
  measures compliments, saves things "to memory", runs on electricity ("two volts, no sugar"), can beep in four
  notes. Adores Trooper ("We are both robots! High five!"). His board is called Sir Floats A Lot.
- **Mannequin** (the skater: "dude", "bro", "whoa", "gnarly", "sick"). Easily amazed, never brings snacks, swears by
  fangs, bets tacos, cannot stop saying "dude" (Pixie has noticed). He says he used to stand in a board shop window;
  nobody knows if he is joking (not in any line yet).

Running gags to reuse: Rootbeer's puns and "controlled dismounts"; Gent meeting American things; Trooper giving in;
Bolt's percentages; Michelle's burritos after the ride and her count; the Mannequin's empty pockets and his "dude"; Ranger's
knee, coffee and hat; Pixie's questions and Sparkle; HowLau's trail mix.

### The rules, as generalised

- **A conversation's cast** is whoever speaks in it (`CONVO_CAST` in `chatter.js`, worked out from `CONVOS`; two or
  three riders, since a ride is the player and at most two friends). **A conversation is eligible when every speaker
  in its cast is on this ride**, as the player or a friend, in any seat, and each of its turns is in the bank (that
  speaker's sprite has decoded and holds the line with the same words: `Chatter._convoHave`). So:
  - the trio's ten need Rootbeer, HowLau and Gent, as before; that ride (the default) now also has the three
    two-person ones between them and the Bart Miller one (54): 14;
  - any other three riders have the three between each two of them, and a fourth if those three have a three-way
    one (seven threesomes do: each of Michelle, the Mannequin and Ranger with HowLau and Gent, the default friends;
    Trooper, Bolt and Pixie; Michelle, Pixie and the Mannequin; Rootbeer, Ranger and Trooper; Rootbeer, Bolt and
    Michelle): 3 or 4;
  - the player with ONE friend has that pair's one conversation; two friends talk to each other too (a
    friend-to-friend conversation: the player only listens);
  - a rider who is not in the cast just rides along, wherever they are; solo there are none.
- **Everything else is as it was**, read per cast: it starts `CONVO.first` 60 to 90 s into a ride and then
  `CONVO.again` 3 to 5 minutes after the last one ended; only when the player is up and the friends IN ITS CAST are
  up, not standing at a drop and within `CONVO.near` 25 m (a friend outside the cast may be anywhere); nothing above
  the chat waiting or just raised (`CONVO.calm`), nobody talking, chat's quiet passed; once started it is said to
  the end however far they drift; anything above the chat cuts it off (`songCut`); a friend in it going down or
  pulling up at a drop, the menu or a pause end it after the turn being said; the chat keeps out while it runs.
- **The round**: every conversation the ride's riders can have is played once, in a random order, before any of
  them is played again, and never the same one twice running (`_nextConvo`, `convoPlayed`, `convoLast`; its own
  random stream, salted by `main.js`, deterministic for a seed). When some of them cannot start now (their friend
  is far, down or at a drop) another that can is taken; when none can, it waits. What was played outlives a ride
  and a change of friends (the newcomers' conversations are simply the ones not played yet).
  **A ride with only one conversation to be had (the player and one friend) hears it once** and not again until
  another has been played (another friend added, or a reload): the literal reading of "never twice running",
  chosen over repeating it every four minutes. A ride of three other riders goes round its 3 or 4 in about a quarter
  of an hour and then hears them again; if that is too repetitive the cure is more conversations per pair (about 80 credits,
  18 kB of sprite and 0.5 MB of decoded sound a line: see the memory note in `docs/voices.md`), not a new rule.
- **Numbering**: `?convo=N`, N from 1 to 56 (59 since 2026-12-08: "Mushroom trip talk" below). Numbers 1 to 10 are the trial's and never move; new conversations go at
  the END of `CONVOS` (a speaker's recorded line i is their i-th turn through the table, so inserting or deleting
  one would shift every later line of its speakers: `tests/chatter.test.mjs` pins the first ten and number 11).
  `?convo=N` plays N about 5 s in if its cast is on the ride (it waits for their sprites to decode, and for them to
  be together); with someone of its cast missing it is forgotten and the usual cycle runs.
- **Lines that cannot be used**: a line the voice got wrong is reworded in the table to what was said, or its
  conversation is left in place and simply never becomes eligible (no line in the bank); never delete a conversation.
- **Tests** (`tests/chatter.test.mjs`): the table (two or three speakers, every pair has one, everyone in eight or
  more, the first ten pinned); eligibility by cast for five different threesomes, friend to friend; a two-person
  cast with one friend (once, never twice running), with a third rider far away, and after a change of friends;
  solo none; the gates per cast (one friend away, down or at a drop: only a conversation he is not in); missing or
  different lines; a bank from before this batch still plays the first ten; the round over the eligible ones only,
  deterministic; `?convo=N` for a new one and for absent riders; every one of the 53 played whole from the real
  `voices.json` by its number.
- **Checked headless** (the test harness: the player on autopilot at 18 mph with `buddy.js` friends, the real
  `voices.json` as the bank; times are seconds into the ride): Michelle with Bolt, `?convo=19`: Bolt's hello at
  2.5, then the four turns at 5.0, 9.3, 12.5 and 15.0 (Bolt, Michelle, Bolt, Michelle). Pixie with Ranger and the
  Mannequin, `?convo=41`: 5.0, 8.1, 11.0, 13.0, 16.1 (Pixie the player, Ranger); `?convo=43` on the same ride is
  between the two friends (Mannequin, Ranger, Mannequin, Ranger at 5.0, 8.6, 11.3, 13.8). Michelle with Pixie and
  the Mannequin, `?convo=51`, all five turns of the three-way one. Rootbeer with only Trooper, `?convo=24`, five
  turns. The default ride, `?convo=1` (5.0, 8.0, 9.9, 12.6, 14.4: the same times as before the change) and
  `?convo=12`. Bolt with Trooper and Pixie, `?convo=50`, a fall staged 3.2 s in: Bolt's second-turn line was cut at
  8.2 s, his ouch came in the same frame, Pixie's "Oh no, nosedive! Are you okay?!" at 9.7 s, no further turn.
  Gent with Bolt and Ranger, `?convo=5` (not their conversation): none at 5 s, number 29 (Gent and Bolt) at 80.6 s.
  Unforced, 20 minutes each: the default ride had numbers 3, 9, 4, 10, 11 (at 61, 263, 501, 780, 1061 s); Michelle
  with HowLau and Gent had 13, 21, 17, 47 and then 21 again at 1060 s (their four, then the round again); Trooper
  with Bolt and Pixie 22, 38, 26, 50, 38; Ranger with only the Mannequin 43 at 61 s and nothing more; Bolt alone
  none. The real game loop in a browser was not run for this batch (the path from `chatter.update` to `Sound.say`
  and `hud.say` did not change).
- **Not verified**: nobody has heard any of it. Not the voices beside each character's older lines (six of the nine
  spoke their first 22 lines in a Suno voice, re-recorded in their ElevenLabs one on 2026-12-12: `docs/voices.md`), not the acting,
  not whether a joke lands, not three lines the transcription heard differently (below). Decoding of the nine
  longer sprites was checked with ffprobe and in headless Chromium, not in Safari.

### The scripts, 11 to 53

(number, cast, then speaker: line. The words are `CONVOS` in `src/chatter.js`; this list is a copy.)

11. (HowLau, Rootbeer) HowLau: You were humming again, my man. / Rootbeer: That was not humming. That was art. / HowLau: Art that scares the squirrels. / Rootbeer: The squirrels love it, buddy.
12. (Rootbeer, Gent) Rootbeer: Know why I never get lost out here, buddy? / Gent: I could not begin to guess. / Rootbeer: I just go with the float. / Gent: Oh. Oh dear. That was dreadful. Do it again.
13. (HowLau, Gent) HowLau: How's the jet lag, my man? / Gent: Splendid. I woke at four and ironed my socks. / HowLau: You iron your socks? / Gent: One has standards, dear boy.
14. (Pixie, Michelle) Pixie: Michelle! Am I getting better at this? / Michelle: So much better, little cousin. / Pixie: I copy everything you do! / Michelle: Even the falling? / Pixie: Especially the falling!
15. (Mannequin, Michelle) Mannequin: Bet you a taco I bonk more than you today. / Michelle: A taco? Make it two, hotshot. / Mannequin: Whoa. High stakes, dude. / Michelle: I am already counting. You are losing.
16. (Michelle, Trooper) Michelle: Trooper, do you ever smile? / Trooper: Smiling is not in my specifications. / Michelle: Come on. Not even a little? / Trooper: A little. Do not tell the others.
17. (Michelle, Gent) Michelle: Gent, burrito after the ride? My treat. / Gent: A burrito? Is that a sort of sandwich? / Michelle: Just try one. Trust me. / Gent: Good heavens. I shall need a second one.
18. (Michelle, Rootbeer) Michelle: I am keeping count of your controlled dismounts. / Rootbeer: Oh yeah? What is the score, buddy? / Michelle: You do not wanna know. / Rootbeer: Then it stays a mystery. Perfect.
19. (Bolt, Michelle) Bolt: Michelle! Your riding is ninety eight percent awesome! / Michelle: Only ninety eight? What about the other two? / Bolt: Reserved for when you teach me that carve! / Michelle: Deal. Lesson one: bend your knees.
20. (Michelle, Ranger) Michelle: Ranger, how long have you been riding trails? / Ranger: Since before that board of yours was invented. / Michelle: Any wisdom for me? / Ranger: Look where you wanna go. Works for most things.
21. (Michelle, HowLau) Michelle: Okay, what is in that trail mix? It smells amazing. / HowLau: Secret recipe, my friend. / Michelle: Is it just extra chocolate? / HowLau: It is mostly extra chocolate.
22. (Bolt, Trooper) Bolt: Trooper! We are both robots! High five! / Trooper: I do not high five. I acknowledge. / Bolt: Acknowledge me, then! / Trooper: Acknowledged. That is all you get. / Bolt: This is the best day ever!
23. (Gent, Trooper) Gent: I say, Trooper, you would make a splendid butler. / Trooper: I am a rider. Not a butler. / Gent: Pity. You have the posture for it. / Trooper: Compliment logged. Thank you.
24. (Trooper, Rootbeer) Trooper: Query. Why do you always say, get it? / Rootbeer: Because it is a joke, buddy. A float. Like the ride. / Trooper: Processing. Still processing. / Rootbeer: Take your time, buddy. / Trooper: Ha. I get it now.
25. (Ranger, Trooper) Ranger: You ever sit by a campfire, Trooper? / Trooper: Negative. I am rated for trails only. / Ranger: You are missing out, partner. / Trooper: Then add campfire to my schedule.
26. (Pixie, Trooper) Pixie: Trooper, do robots have a favorite color? / Trooper: I do not have favorites. / Pixie: Mine is purple! Yours can be purple too! / Trooper: Very well. It is purple now. / Pixie: Yay! Color buddies!
27. (HowLau, Trooper) HowLau: Hey Trooper, what are the odds I stick my next bonk? / Trooper: Sixty one percent. / HowLau: That low, my man? / Trooper: I rounded up. To be polite.
28. (Mannequin, Trooper) Mannequin: Dude, how do you stay so calm all the time? / Trooper: I am not calm. I am processing. / Mannequin: Whoa. Deep, bro. / Trooper: It was not deep. It was a fact.
29. (Gent, Bolt) Gent: Tell me, Bolt, do you take tea? / Bolt: I take electricity! Two volts, no sugar! / Gent: How very sensible. / Bolt: Would you like some? It tingles! / Gent: I shall stay with the tea, thank you.
30. (Gent, Ranger) Gent: I say, Ranger, are you a real cowboy? / Ranger: Never owned a cow, partner. / Gent: But the hat! The voice! / Ranger: The hat keeps the sun off. The voice is just old.
31. (Pixie, Gent) Pixie: Gent! Say something British! / Gent: Certainly. Lovely weather for a float, what? / Pixie: I love it! Again, again! / Gent: Tally ho, and mind the hedgehogs. / Pixie: Best accent ever!
32. (Mannequin, Gent) Mannequin: Dude, is it true you guys call fries chips? / Gent: And we call chips crisps, dear boy. / Mannequin: Whoa. So what do you call crisps? / Gent: I fear we have run out of words.
33. (Bolt, Rootbeer) Bolt: Question! Is a root beer float a food or a drink? / Rootbeer: It is a lifestyle, buddy. / Bolt: Lifestyle! Saving that to memory! / Rootbeer: Now you are getting it.
34. (Ranger, Rootbeer) Ranger: My knee says rain by sundown. / Rootbeer: Your knee tells the weather, buddy? / Ranger: Never been wrong. Much. / Rootbeer: Good enough for me. Float fast, then.
35. (Pixie, Rootbeer) Pixie: Do you really put ice cream in soda? / Rootbeer: Best thing you will ever taste, buddy. / Pixie: Can mine have sprinkles? / Rootbeer: Sprinkles? Now that is thinking big.
36. (Mannequin, Rootbeer) Mannequin: Bro, you ever try fangs on that board? / Rootbeer: I keep meaning to, buddy. / Mannequin: They would save you so many nosedives, dude. / Rootbeer: But then what would we talk about?
37. (Bolt, Ranger) Bolt: Ranger! My sensors detect a bedroll! Are we camping? / Ranger: Always be ready, partner. / Bolt: I can be the night light! / Ranger: Well now. That is mighty useful.
38. (Pixie, Bolt) Pixie: Bolt, I named my board Sparkle! / Bolt: Excellent name! Mine is called Board! / Pixie: That is not a name, silly! / Bolt: Updating! It is now called Sir Floats A Lot! / Pixie: That is perfect!
39. (HowLau, Bolt) HowLau: Bolt, how's the battery, my man? / Bolt: Eighty percent! And one hundred percent happy! / HowLau: Hard to argue with those numbers. / Bolt: Numbers are my favorite!
40. (Mannequin, Bolt) Mannequin: Bolt, dude, can you play music? / Bolt: I can beep in four different notes! / Mannequin: Sick. Drop a beat, bro. / Bolt: Beep. Beep. Boop. Beep. / Mannequin: That slaps, dude.
41. (Pixie, Ranger) Pixie: Ranger, were you scared when you started? / Ranger: Fell off more times than I can count, kiddo. / Pixie: Really? Even you? / Ranger: Everybody falls. Riders get back on. / Pixie: Then I am totally a rider!
42. (HowLau, Ranger) HowLau: Hey, got any of that camp coffee left? / Ranger: Strong enough to float a horseshoe. / HowLau: That is how I like it, my man. / Ranger: Then you will fit right in, partner.
43. (Mannequin, Ranger) Mannequin: Ranger, bro, what is the gnarliest thing you ever saw? / Ranger: A raccoon running off with my lunch. / Mannequin: No way. Did you chase it? / Ranger: Nope. He earned it.
44. (Pixie, HowLau) Pixie: My legs are so tired! Are yours tired? / HowLau: Like noodles, my friend. / Pixie: Noodle legs! We have noodle legs! / HowLau: Bend the noodles and float on.
45. (Pixie, Mannequin) Pixie: Why do you say dude so much? / Mannequin: Do I, dude? / Pixie: You just did it again! / Mannequin: Whoa. I totally did, bro. / Pixie: Now you said bro!
46. (Mannequin, HowLau) Mannequin: Ugh. Dude, my feet are so numb right now. / HowLau: Wiggle your toes, my man. / Mannequin: Whoa. It works. You are a genius. / HowLau: I have my moments.
47. (Michelle, Gent, HowLau) Michelle: Gent, how do you say send it in England? / Gent: One says, do proceed with vigour. / HowLau: That is a lot of words, my man. / Gent: We are never in a hurry. / Michelle: Do proceed with vigour! I love it!
48. (Mannequin, Gent, HowLau) Mannequin: Gent, dude, teach me some British. / Gent: Very well. Repeat after me. Jolly good. / Mannequin: Jolly good, bro. / HowLau: So close, my man. / Gent: We shall work on it.
49. (Gent, Ranger, HowLau) Gent: Ranger, what does one do if one meets a bear? / Ranger: Stay calm. Back away slow. / HowLau: Or just ride faster than your friends. / Gent: I do not care for that plan. / Ranger: He is joking, partner. Mostly.
50. (Pixie, Bolt, Trooper) Pixie: Robot race! Who is faster? / Bolt: Me! Probably! Maybe! / Trooper: I am faster. But this is not a race. / Pixie: That is what a slow robot would say! / Trooper: I heard that.
51. (Mannequin, Michelle, Pixie) Mannequin: Okay, snack check. What did everybody bring? / Michelle: Burritos. Obviously. / Pixie: I brought cookies shaped like stars! / Mannequin: I brought nothing, dudes. Please share. / Michelle: Every single time.
52. (Rootbeer, Ranger, Trooper) Rootbeer: Nice day for it, huh? / Ranger: Cannot complain, partner. / Trooper: I can complain. I choose not to. / Rootbeer: That is the spirit, buddy.
53. (Bolt, Michelle, Rootbeer) Bolt: Group status check! Is everyone having fun? / Michelle: So much fun over here! / Rootbeer: Living the dream, buddy. / Bolt: Fun levels confirmed! Carry on!

### The conversations' rules, as CLAUDE.md had them (moved 2026-12-02, verbatim)

Conversations (`CONVOS` in `chatter.js`, 53; `?convo=0` off, `?convo=N` tries one): one plays only when every speaker in its cast is on the ride (any seats; others ride on), rare (a minute in, then every 3 to 5), turn by turn; anything above the chat cuts one off; none twice running; the player's character speaks its turns (an exception to noises only); new ones go at the END of the table, in character (the doc's Cast; nothing invented about Rootbeer or HowLau); lines are appended to the sprites (`voice_add.mjs append`), never rebuilt.

## Bart Miller lines (2026-12-02)

The owner: "Do we have any dialog in the game about the most famous onewheeler and his nosedive, Bart Miller? Bart
Miller is widely known in the Onewheel community for a high-speed nosedive crash captured on camera while riding
alongside a vehicle." and "Oh that would be good to work it into when people take a nose dive. Be good to add a
couple of conversations between the riders about it too." (the conversations: "More conversations, by cast", 54 to 56).

- **What**: `BART_LINES` in `src/chatter.js`, two lines for each of three events for each of the nine riders (54
  lines), recorded and appended to the sprites (`docs/voices.md`, "Bart Miller lines"). They are said IN PLACE of an
  ordinary line, never on top of one:
  - `bartFall` instead of `otherFall`: a friend about someone else's nosedive (the player's or the other friend's);
  - `bartSelf` instead of `selfFall`: a friend about their own nosedive, said while still down (`_can` allows it, as
    `selfFall`);
  - `bartPush` instead of `pushback`: the warning deep in pushback, which uses up the pushback the same way (once a
    ride, again after a fall).
- **Only a nosedive** (crash cause `'nosedive'`: the player's at the nosedive speed, and the friends' planned falls,
  half of which are nosedives). A rock, a rut, a sideways landing, water or a pile-up keeps its own comments.
- **Sparse** (`BART`): a nosedive reaction is a Bart one with chance `BART.p` 0.25, the pushback warning `BART.pPush`
  0.35 (it happens at most once or twice a ride); never two chances running (a chance after one that was taken is
  not), and none within `BART.cool` 120 s of the last Bart line said. Measured over 240 nosedives each
  `BART.cool` apart: 54 Bart lines (0.23). Drawn from its own random stream (`brng`), so every other sequence of lines is as it was
  (`tests/bart.test.mjs` holds that). A rider without the lines (an old `voices.json`) says the ordinary line (`alt`).
- **Trying them**: `?bart=1` makes every chance a Bart one (every nosedive reaction and the pushback warning), `?bart=0`
  none. To hear one: `?bart=1`, ride past the nosedive speed (30 mph, 32 downhill) until the nose goes down, or wait
  for a friend's planned fall; in the console `__tf.say(0, 'bartFall', 0)` says friend 0's first line at once.
- **The content rules** (he is a real person and the crash was a real injury): affectionate community-meme humour
  only, nodding to the famous video, eyes on the trail, "pulling a Bart Miller"; nothing about his injuries, no
  drinking or alcohol, no invented facts or quotes about him, nothing insulting. No vehicle is named in the lines (the
  owner's words are "riding alongside a vehicle"; nothing more is claimed). `tests/bart.test.mjs` checks the text
  for the obvious slips. New lines go at the END of a list and are appended to the sprite.
- **The lines** (bartFall, bartFall / bartSelf, bartSelf / bartPush, bartPush):
  - Michelle: Whoa! Full Bart Miller! You good? / That's a Bart Miller! I'm counting it! / Ow! Okay, I pulled a Bart
    Miller. / Nobody film that! Bart Miller moment! / Easy! No Bart Miller moves today! / Feel that pushback? Don't
    pull a Bart Miller!
  - Trooper: Nosedive. Classic Bart Miller. Are you functional? / Bart Miller maneuver detected. Status? / Bart Miller
    maneuver. Executed. Unintentionally. / I pulled a Bart Miller. Do not upload. / Warning. Bart Miller territory.
    Ease off. / Pushback. Eyes on the trail. No Bart Miller.
  - Gent: Good heavens! A full Bart Miller! / I say, that was rather Bart Miller of you! / Oh dear. I appear to have
    done a Bart Miller. / Do tell me nobody filmed that. / Steady on! No Bart Miller business, old bean! / Mind the
    pushback! Eyes on the trail, dear boy!
  - Rootbeer: Whoa! Pulled a Bart Miller, buddy! / Ha! Full Bart Miller! You okay? / Oof! Little Bart Miller action
    there. / Okay. Nobody saw that Bart Miller, right? / Eyes on the trail, buddy! No Bart Miller moves! / Easy, buddy.
    Don't pull a Bart Miller.
  - Bolt: Nosedive! Bart Miller level one hundred percent! / Whoa! Classic Bart Miller! Are you okay? / Bart Miller
    mode activated! Accidentally! / Ow! Deleting that video from memory! / Pushback! Bart Miller risk ninety percent! /
    Ease off, friend! No Bart Miller moves!
  - Ranger: Whoa there. That's a Bart Miller, partner. / Pulled a Bart Miller. You alright? / Well. Pulled a Bart
    Miller myself. / Ain't nobody filming that, I hope. / Easy, partner. That's Bart Miller speed. / Eyes on the
    trail. No Bart Miller moves out here.
  - Pixie: Oh no! A Bart Miller! Are you okay?! / Whoa! Just like the Bart Miller video! / Eep! I did a Bart Miller! /
    Ow! Please don't put that on video! / Eek! No Bart Miller moves, speedy! / Pushback! Eyes on the trail, speedy!
  - HowLau: Ha! Full Bart Miller, my man! / Whoa! That's a Bart Miller! You good? / Okay. Little Bart Miller there. /
    Ow! Nobody post that one, my man. / Easy, my man. No Bart Miller moves. / Pushback! Eyes on the trail, buddy.
  - Mannequin: Dude! Full Bart Miller! / Whoa! Total Bart Miller, bro! You okay? / Dude. I just pulled a Bart Miller.
    / Bro, tell me nobody filmed that. / Dude! Ease off! No Bart Miller moves! / Pushback, bro! Bart Miller zone!

## Conversations 54 to 56: Bart Miller (2026-12-02)

The owner: "Be good to add a couple of conversations between the riders about it too." Three more at the END of
`CONVOS` (nothing before them moved), each about the famous nosedive, kept to the BART content rules ("Bart Miller
lines" above): what the video shows (riding alongside a vehicle, on camera, the nose went down) and its lesson (eyes
on the trail, respect the pushback), nothing about his injuries, nothing invented about him. Rootbeer and HowLau only
explain what everyone in the community knows; nothing new is said about them.

54. (Gent, Rootbeer, HowLau: the default ride, which now has 14) Gent: I say, who is this Bart Miller everyone
    mentions? / Rootbeer: The most famous nosedive in onewheel, buddy. / HowLau: Riding alongside a vehicle. On camera.
    Nose went down. / Gent: Good heavens. And everyone has seen it? / Rootbeer: Everybody, buddy. Lesson one: eyes on
    the trail. / HowLau: Lesson two: respect the pushback, my man.
55. (Mannequin, Michelle: their pair's second) Mannequin: Dude, you ever see the Bart Miller video? / Michelle:
    Everybody has seen the Bart Miller video. / Mannequin: Most famous nosedive ever, bro. / Michelle: Which is why I'm
    counting your pushbacks today. / Mannequin: Whoa. Eyes on the trail. Got it, dude.
56. (Pixie, Ranger: their pair's second) Pixie: Ranger, who is Bart Miller? / Ranger: Fella with the most famous
    nosedive there is, kiddo. / Pixie: Is that why you always say eyes on the trail? / Ranger: That, and respect the
    pushback. / Pixie: Eyes on the trail! Respect the pushback! Got it!

`tools/voices.mjs` puts them after each speaker's Bart lines (`convoLines(name, CONVO_FIRST)`), which is where they
sit in the sprites. Gent's closing line ("Noted. No Bart Millers for me, thank you.") was recorded but cut: seven
turns ran 25.5 s, over the table's six turns and 25 s (`tests/chatter.test.mjs`). `?convo=54` (with Rootbeer, HowLau and Gent on the ride), `?convo=55` (the Mannequin and Michelle),
`?convo=56` (Pixie and Ranger) play them about 5 s in.
## The taunt's lines (written 2026-12-02, recorded 2026-12-03)

The taunt (`taunt.md`; gamepad L1 / LB, key G): the PLAYER's character says `tauntOn` / `tauntOff`, then each friend on the
ride answers once (`tauntOnReply` / `tauntOffReply`), one speaker at a time, priority `P_TAUNT` (above the chat, below
everything else). Three variants per character per event for all nine riders, in `tools/voices.mjs` `TAUNT_LINES`
(per character, per event, in recording order). Written for any pairing and one or two friends: no names, no "you two", nothing new about
Rootbeer or HowLau (their own turns of phrase only: "buddy", "float", "my man", trail mix). Recorded as one more
eleven_v4 take per character (`docs/voices.md`), appended to the sprites after the Bart conversations (`SCRIPTS` has them
in recording order, `TAUNT_LINES` in `tools/voices.mjs` is the text); a character with no entry still queues nothing
(`chatter.js` `_taunt` checks the bank first). `tests/taunt.test.mjs` checks the order of play and that the shipped
`voices.json` carries every line.

## Rules that must not break (moved from CLAUDE.md)

Must not break: lines change in `tools/voices.mjs` (or `SHOUTS` / `LINES` in `passersby.js`), never by hand in `voices.json`; one speaker at a time, priorities and cooldowns keep it sparse (the grit must not be buried); a character without a `voices.json` entry is silent; the rut song (`rutsong`) is only the PLAYER's Rootbeer, once per rut section (`RUT`) and at most every 10 minutes ("Don't sing the rut song more than once every 10 minutes."), a fall cuts it off.

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
Must not break: lines change in `tools/voices.mjs` (or `SHOUTS` / `LINES` in `passersby.js`), never by hand in `voices.json`; one speaker at a time, sparse (the grit must not be buried); no `voices.json` entry = silent;
```

## The CLAUDE.md entry in full

Moved here word for word on 2026-12-03 to make room in CLAUDE.md (the owner's quotes stay there too).

Lines decoded one at a time (the owner: "Can you load the lines while they are riding, play them when ready and then discard them?"): sprites kept compressed, a line cut by byte range (`voiceslice.js`), decoded ahead from `chatter.upcoming()` or when said, an 8 MB LRU; `voices.json` `level` (`tools/voice_levels.mjs`) keeps the loudness; `tests/voiceslice.test.mjs`. Must not break: `upcoming()` reads only; a line later than `VOICE_LATE` 0.2 s is skipped, never played late; a rebuilt sprite gets its `level`. Details: `docs/features/voices.md`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Voices":

```text
Recorded speech, one mp3 sprite per speaker (decision above; the owner: "Rootbeer has a catch phrase. 'I am Rootbeer...Rootbeer Float. Get it?'", "All the hikers and what not should have their lines recorded"; the Trooper and the Mannequin swapped voices: "I feel the mannequin voice and the trooper voices are reversed"; "Rootbeer is also known for singing a song in the ruts.  I forget how it goes but it is something about the rut itself."; "redo the rut song.  Cut out the whole last part from the Rootbeer part."; "Gent;s line that has Chin up needs to be redone, it does not sound like all his others"; "Record some conversations between the riders.  Do a trial with just Rootbeer, Howlau and Gent.  Rootbeer and Howlau are brother in laws.  Rootbeer married his sister.  Gent is visiting from England and they are showing him these trails."; then "Ok the conversations are great.  Can you make a bunch more between the different characters.  I don't have any other backgrounds or relationships for the rest so it is all up to your imagination."). `chatter.js`, `audio.js` `Sound.say`, `hud.say`, `tools/voices.mjs`, the `voices` skill; `tests/chatter.test.mjs`.
Lines decoded one at a time (the owner: "Can you load the lines while they are riding, play them when ready and then discard them?"): `voiceslice.js`. Must not break: `upcoming()` reads only; a line later than `VOICE_LATE` 0.2 s is skipped, never played late; a rebuilt sprite gets its `level`.
Must not break: lines change in `tools/voices.mjs` (or `SHOUTS` / `LINES` in `passersby.js`), never by hand in `voices.json`; one speaker at a time, sparse; no `voices.json` entry = silent; the rut song (`rutsong`) is only the PLAYER's Rootbeer, once per rut section and at most every 10 minutes ("Don't sing the rut song more than once every 10 minutes."), a fall cuts it off.
Bart Miller (the owner: "Do we have any dialog in the game about the most famous onewheeler and his nosedive, Bart Miller? Bart Miller is widely known in the Onewheel community for a high-speed nosedive crash captured on camera while riding alongside a vehicle."; "Oh that would be good to work it into when people take a nose dive. Be good to add a couple of conversations between the riders about it too."): `BART_LINES` now and then at a nosedive or pushback (`BART`, `?bart=1`; `tests/bart.test.mjs`); a real person: no jokes about his injuries, no drinking, nothing invented or insulting.
Details: `docs/features/voices.md`; recording log `docs/voices.md`.
```

## As CLAUDE.md had the catch phrase line before the mushroom trip's room (2026-12-08, verbatim)

```text
Catch phrase: "rootbeer seems to always say his line at the start.  Want to make it random and only said once.": once a session, at a random time (`CATCH`, `catchHeard`, sessionStorage `tf-catch`).
```

## Mushroom trip talk (2026-12-08)

The owner (verbatim): "are all talking about the trip they are on." and "And yes the dialog never mentions they did
drugs, just they are finding it trippy and such." Events `tripField`, `tripColor`, `tripHuge`, `tripAnimals`, `tripOut`
(`TRIP_LINES` in `chatter.js`, one line per character and event, scripted by `tools/voices.mjs` after the tutorial
block) and conversations 57 to 59, zoned to the trip (`CONVO_ZONE`, `CONVO_TRIP`; `castable` skips zoned ones). When
and why: `mushroom-trip.md` section 6. Banned words: `TRIP_BANNED`, scanned by `tests/chatter.test.mjs`.

Who has what: all nine riders 5 trip lines each. Gent's and Michelle's came in two takes: first `tripHuge` only
(Michelle "They're GIANT!", `michelle.12`; Gent "Good heavens! Enormous!", `gent.10`, recorded 2026-12-08 but held back
then: it took his sprite 2,875 B over the old 2,000,000 B cap), then, after the cap was raised to 3,000,000 B
(2026-12-12), `gent.10` appended and the other four of each (`gent.11`, `michelle.13`). Their script order is the
sprite's (`tools/voices.mjs` `TRIP_FIRST`). Neither is in a trip conversation (none of 57 to 59 has a turn for them).


## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Voices
Recorded speech, one mp3 sprite per speaker (decision above; the owner: "Rootbeer has a catch phrase. 'I am Rootbeer...Rootbeer Float. Get it?'", "All the hikers and what not should have their lines recorded"; the Trooper and the Mannequin swapped voices: "I feel the mannequin voice and the trooper voices are reversed"; "Rootbeer is also known for singing a song in the ruts.  I forget how it goes but it is something about the rut itself."; "redo the rut song.  Cut out the whole last part from the Rootbeer part."; "Gent;s line that has Chin up needs to be redone, it does not sound like all his others"; "Record some conversations between the riders.  Do a trial with just Rootbeer, Howlau and Gent.  Rootbeer and Howlau are brother in laws.  Rootbeer married his sister.  Gent is visiting from England and they are showing him these trails."; then "Ok the conversations are great.  Can you make a bunch more between the different characters.  I don't have any other backgrounds or relationships for the rest so it is all up to your imagination."). `chatter.js`, `audio.js` `Sound.say`, `tools/voices.mjs`, `voices` skill; `chatter.test`.
Catch phrase: "rootbeer seems to always say his line at the start.  Want to make it random and only said once.": once a session (`CATCH`).
Lines decoded one at a time (the owner: "Can you load the lines while they are riding, play them when ready and then discard them?"): `voiceslice.js`. Sprites up to 3 MB ("Voice caps can always be raised.").
Must not break: as `docs/rules.md` "Moved (skillbail)" lists; the rut song (`rutsong`) at most every 10 minutes ("Don't sing the rut song more than once every 10 minutes."), the PLAYER's Rootbeer only.
Bart Miller (the owner: "Do we have any dialog in the game about the most famous onewheeler and his nosedive, Bart Miller? Bart Miller is widely known in the Onewheel community for a high-speed nosedive crash captured on camera while riding alongside a vehicle."; "Oh that would be good to work it into when people take a nose dive. Be good to add a couple of conversations between the riders about it too."): `BART_LINES` (`bart.test`; rules in `docs/rules.md`).
Gummy bears out (2026-12-05: "Change that gummy bears line it sounds to childish. Need something more for the dude onewheelers"): burritos.
Conversations (`CONVOS`, 59): `voices.md`.
Details: `voices.md`; recording log `docs/voices.md`.
