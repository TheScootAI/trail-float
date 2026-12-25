// Friends' voices (every line now ElevenLabs; the first 22 of six riders were Suno takes until 2026-12-12, then re-recorded in place:
// tools/voice_add.mjs redo, docs/voices.md): cut one speech take per character into its lines and pack them into
// a mono sprite, public/assets/voices/<character>.mp3, indexed by public/assets/voices/voices.json.
//
// How the takes were made (2026-11-28, the Suno connector's speech-create): one generation per
// character, the script below spoken verbatim with a blank line between lines, and a style tag
// for the character. Suno's lyric alignment for the take gives each word's start and end, and a
// word token that holds a blank line ("!\n\nSend") is where one line ends and the next begins.
//
//   node tools/voices.mjs <dir> [speaker ...]   (named speakers only: merged into the voices.json there)
//
// <dir> holds, per character, <character>.mp3 (the downloaded take) and <character>.align.json
// (further takes, if the lines were split over several: <character>.2.mp3 and .2.align.json, ...)
// (the alignment's `words` array, the whole alignment response, or a [start, end] pair per line
// taken from it: a line starts at the token that holds its first word and ends with its last).
// Needs ffmpeg.
// Later takes are ElevenLabs (eleven_v4): Pixie, Ranger and HowLau throughout, and every character's
// continuation take (lines 22 on, MORE below). Their [start, end] pairs come from
// tools/voices_align_el.mjs, which snaps the cuts to the audio.
// To change a line: edit SCRIPTS, generate that character's take again, download it, save its
// alignment, and run this. The order of lines must stay the order of EVENTS.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { LINES, passerScript, SHOUTS } from '../src/world/passersby.js';
import { CONVO_SPEAKERS, convoLines, PILEUP_LINES, pileupLines, BART_LINES, bartLines, CONVO_TRIP, TRIP_LINES, tripLines, CONVO_RING, RING_LINES, ringLines } from '../src/chatter.js';
import { TUTORIAL_VOICE, TUTORIAL_RIDER, tutorialFriends } from '../src/tutorial.js';

/** Event of each line, in script order (chatter.js picks among an event's lines). */
export const EVENTS = [
  'otherFall', 'otherFall', 'otherFall', 'otherFall',
  'otherWater',
  'selfFall', 'selfFall',
  'otherBonk', 'otherBonk', 'otherBonk',
  'otherAir', 'otherAir',
  'passed', 'passed',
  'chase',
  'pushback',
  'start',
  'ouch', 'ouch',
  'hup', 'hup',
  'whoo',
  // --- a continuation take (2026-11-29, ElevenLabs eleven_v4): one generation per character with
  // these six lines, appended after the 22 above so their offsets in the sprite do not move
  'slowpoke', 'slowpoke', // a friend pulled over a long way ahead, and the player has caught up
  'dropWait', 'dropWait', // standing at the lip of a steep drop (the second about 5 s later)
  'dropGo', // rolling in at last, alone
  'dropCheer', // the player dropped in first
];

// ElevenLabs voice of each character's continuation take (lines 22 on). The first 22 lines of
// michelle, trooper, gent, rootbeer, bolt and mannequin were Suno takes until 2026-12-12 (their first lines are now re-recorded
// in this same voice, tools/voice_add.mjs redo); pixie, ranger and howlau are the
// same voice throughout.
export const EL_VOICES = {
  michelle: 'Lana - Young & Lively (0zj1iWvloMkAXydIFsJR)',
  trooper: 'Sigma Centauri - AI Robot (bAq8AI9QURijOtmeFFqT)',
  gent: 'Timothy Pemberton Smythe - British Posh (qkG6pQFWpZTnYnoQZGFs)',
  rootbeer: 'Mason Reed - Warm, Deep, Grounded and Smooth (8PwhAQYisogJcn6egCE6)',
  bolt: 'Retro Robot (ZEcx3Wdpj4EvM8PltzHY)',
  ranger: 'Steven - Calm & Confident (jfFeCDuL9WXiM0ttVy4l)',
  pixie: 'Candy - Girly and Sweet (Nggzl2QAXh3OijoXD116)',
  howlau: 'Mike Deez (Rg4XV3qXKlY47ziGnBjL)',
  mannequin: 'Jerry B. - California Surfer Dude (rHWSYoq8UlV0YIBKMryp)',
  // strangers on the trail (one take each, 2026-11-29)
  parkranger: 'Declan Sage - Wise, Deliberate, Captivating (kqVT88a5QfII1HNAEPTJ)',
  karen: 'Jen Frankie - Entitled & Spoiled (a5zfmqTslZJBP0jutmVY)',
  // the trail traffic (one take each, 2026-11-29): PASSERS below
  hikerf: 'Juliet - Natural Conversations (tsbhFO2bJJJOVV5mYQis)',
  hikerm: 'Mike Mathison - Friendly, Conversational & Engaged (99Lj6J4QCMq84LNHM0Iz)',
  biker: 'Alex - Young American Male (yl2ZDV1MzN4HbQJbMihG)',
  kidgirl: 'Fena (BlgEcC0TfWpBak7FmvHW)',
  kidboy: 'Teddy Twinkle - Cute Cartoon Boy (XjGYkUkzth8BPs29fmcV)',
  wheeler: 'Jeffery S - Cool, Expressive & Excited (xsYWBkbz4Rx81JLaT6yH)',
};

// Strangers on the trail telling the rider off (chatter.js STRANGER_VOICE: voice id -> its one event).
// Their words are SHOUTS in src/world/passersby.js, read from there so the subtitle and the recording
// can never differ; line i of the take is variant i. One ElevenLabs eleven_v4 take each, every line
// preceded by a direction tag ([shouting sternly], [shrill, indignant shouting], ...).
export const STRANGERS = { parkranger: 'ranger', karen: 'karen' };

// The trail traffic's greetings and hoots (2026-11-29): voice id -> its kind in LINES (src/world/passersby.js).
// Each voice's take speaks passerScript(kind) (every line of the kind once), each line preceded by a direction
// tag and followed by [long pause]; cut on the silence (tools/voices_cut_gaps.mjs, hoots do not transcribe as
// words). Its voices.json entry lists, per mode, LINES[kind][mode] with each text's segment, so item i is
// variant i (a line said in two modes points at the same segment twice).
export const PASSERS = { hikerf: 'hiker', hikerm: 'hiker', biker: 'biker', kidgirl: 'kids', kidboy: 'kids', wheeler: 'onewheel' };

/** The six continuation lines of each character, in EVENTS order (slowpoke x2, dropWait x2, dropGo, dropCheer). */
const MORE = {
  michelle: ['Finally! Took you long enough!', 'Hey, I waited forever!', 'Whoa. That is steep.', 'You go first?', 'Okay. Dropping in!', 'Yes! You sent it!'],
  trooper: ['Slow rider detected. Finally.', 'Waiting complete. Resuming ride.', 'Steep drop. Calculating.', 'Calculation says you go first.', 'Dropping in. Goodbye.', 'You sent it. Impressive.'],
  gent: ['Ah, there you are at last!', 'Dawdling again, old sport?', 'Good heavens, that is steep.', 'After you, old bean.', 'Right then. Dropping in!', 'Bravo! Full send, old chap!'],
  rootbeer: ['There you are! Took your time!', 'Hey, nice of you to show up!', "Whoa. That's sketchy.", 'You first, buddy.', 'Okay. Here goes nothing!', 'Yeah! Full send!'],
  bolt: ['Slow rider located! Hello!', "Waiting mode complete! Let's roll!", 'Whoa! Steepness off the charts!', 'You first, friend?', 'Dropping in! Here I go!', 'You sent it! Amazing!'],
  ranger: ['Well, look who finally showed up.', 'Took your sweet time, partner.', "Whoa. That's a steep one.", 'After you, partner.', 'Alright. Here I go.', "Now that's a full send!"],
  pixie: ['Finally! Hi, speedy!', "I've been waiting forever!", "Yikes! That's so steep!", 'You go first? Please?', 'Okay okay. Dropping in!', 'Yay! You sent it!'],
  howlau: ['There you are, my man!', 'Took your time, huh?', "Whoa. That's kinda sketchy.", 'After you, buddy.', 'Alright. Dropping in!', 'Yeah! Full send, my man!'],
  mannequin: ['Dude, finally! You made it!', 'Bro, I grew a beard waiting!', "Whoa. That's gnarly steep.", 'You first, bro.', 'Okay okay. Dropping in!', 'Sick! You sent it, dude!'],
};

/** What each character says, and the style the take was generated with. */
export const SCRIPTS = {
  michelle: {
    style: 'excited young woman, friendly trail buddy, casual, upbeat (vocal_gender female)',
    lines: ['Whoa, nosedive! You good?', 'Yard sale!', 'Ooh. Shake it off, float on.', 'Snail bail! Happens to everybody.', "Splash! The trail's that way!", "Ow! I'm good, I'm good!", 'Ate it! Totally meant to do that.', 'Nice bonk!', 'Ooh, clean bollie!', 'Bonk!', 'Send it!', 'Huge! So floaty!', 'Okay, I see you! Go, go!', 'Look at you sending it!', 'Hey, wait up!', 'Feel that pushback? Ease off!', "Let's float!", 'Oof!', 'Ow!', 'Hup!', 'Hah!', 'Woohoo!'],
  },
  trooper: {
    style: 'deadpan robotic monotone voice, dry, funny',
    lines: ['Nosedive detected. Are you functional?', 'Yard sale. Parts everywhere.', 'Recalibrating. Float on.', 'Snail bail. Velocity insufficient.', 'Splash. Water is not a trail.', 'Ow. Systems nominal.', 'I ate it. This unit is fine.', 'Bonk. Excellent.', 'Bollie. Impressive.', 'Bonk.', 'Send it.', 'Maximum float achieved.', 'You are sending it. Go.', 'You may lead. Following.', 'Please wait. I am catching up.', 'Warning. Pushback.', 'Let us float.', 'Oof.', 'Ow.', 'Hup.', 'Hah.', 'Woo. Hoo.'],
  },
  gent: {
    style: 'posh older british gentleman, cheerful, theatrical (vocal_gender male)',
    lines: ['Good heavens, a nosedive! Are you quite all right?', 'I say, a proper yard sale!', 'Chin up, old sport! Float on!', 'A snail bail. Most undignified.', 'Splash! One does not ride the lake.', 'Oof! Quite all right, quite all right!', "Ate it, I'm afraid. Carry on.", 'Splendid bonk!', 'What a bollie!', 'Bonk!', 'Send it, old chap!', 'Magnificent float!', 'Oh, overtaking, are we? Jolly good!', 'After you, then. Do lead on.', 'I say, do wait for me!', 'Mind the pushback, old bean!', 'Shall we float?', 'Oof!', 'Ooh!', 'Hup!', 'Ha!', 'Tally ho!'],
  },
  rootbeer: {
    style: 'warm laid-back middle-aged man, easygoing, friendly chuckle (vocal_gender male)',
    lines: ['Whoa, nosedive! You all right?', 'Ha! Yard sale!', 'Shake it off, buddy. Float on.', "Snail bail! We've all been there.", 'Splash! Little wet, huh?', "Oof! I'm okay, I'm okay!", 'Ate it! Ran with the devil and lost.', 'Nice bonk!', 'Clean bollie, buddy!', 'Bonk!', 'Send it!', 'Big air! So floaty!', 'Look at you go! Send it!', 'All right, you lead for a bit!', "Wait up, I'm coming!", 'Feel that pushback? Ease off.', "Let's float.", 'Oof!', 'Ugh!', 'Hup!', 'Hah!', 'Woo-hoo!'],
  },
  bolt: {
    style: 'cheerful enthusiastic robot sidekick, bright synthetic voice, brisk short lines with short pauses (the first take was Suno; re-recorded in ElevenLabs 2026-12-12)',
    lines: ['Whoa! Nosedive detected! Are you okay?', 'Yard sale! Parts everywhere!', 'Recalibrate and float on, friend!', 'Snail bail! Velocity was insufficient!', 'Splash! Water is not rated for this board!', "Ow! Sensors say I'm fine!", 'Ate it! Ran with the devil, and lost!', 'Bonk detected! Excellent!', 'Bollie! Perfect execution!', 'Bonk!', 'Send it!', 'Maximum float achieved!', "You're sending it! Go, go, go!", 'You lead! I will follow!', 'Wait for me! Rolling!', 'Pushback! Ease off the nose!', "Let's float!", 'Oof!', 'Bzzt!', 'Hup!', 'Hah!', 'Woo-hoo!'],
  },
  ranger: {
    style: 'gravelly weathered older man, calm western drawl, park ranger (ElevenLabs "Steven - Calm & Confident", eleven_v4)',
    lines: ['Whoa there, nosedive! You alright, partner?', "That's a yard sale if I ever saw one.", 'Dust yourself off. Float on.', 'Snail bail. Happens to the best of us.', "Well, that's a swim. Trail's over thataway.", "Ow. I'm alright, I'm alright.", "Ate it. Should've seen that coming.", 'Nice bonk.', 'Clean bollie, partner.', 'Bonk!', 'Send it.', "Now that's some air.", 'Look at you go. Send it, partner.', "Go on ahead, I'll follow.", "Hold up, I'm coming!", 'Feel that pushback? Ease off.', "Let's ride.", 'Oof.', 'Ugh.', 'Hup!', 'Hah!', 'Yee-haw!'],
  },
  pixie: {
    style: 'bubbly excitable young girl, high pitched, sparkly, giggly (ElevenLabs "Candy - Girly and Sweet", eleven_v4)',
    lines: ['Oh no, nosedive! Are you okay?!', 'Yard sale! Whoopsie!', "Shake it off, float on, you've got this!", 'Snail bail! It happens to everyone!', "Splash! That's not the trail, silly!", "Ow! I'm okay, I'm okay!", 'Ate it! On purpose, totally!', 'Nice bonk!', 'Ooh, so clean! Bollie!', 'Bonk!', 'Send it!', 'So much air! So floaty!', 'Look at you! Go, go, go!', 'Okay, you lead, speedy!', 'Wait for me!', 'Pushback, pushback! Ease off!', "Let's float!", 'Eep!', 'Ow!', 'Hup!', 'Hehe!', 'Wheee!'],
  },
  howlau: {
    style: 'warm friendly easygoing guy, chill (ElevenLabs "Mike Deez", eleven_v4)',
    lines: ['Whoa, nosedive! You good, buddy?', 'Ha! Yard sale!', 'Shake it off, float on.', "Snail bail! We've all done it.", "Splash! Trail's that way, my friend.", 'Ow! All good, all good!', 'Ate it. Totally meant to do that.', 'Nice bonk!', 'Clean bollie, my man!', 'Bonk!', 'Send it!', "Now that's some air!", 'Look at you go! Send it!', 'Alright, you lead for a bit.', "Hold up, I'm coming!", 'Pushback! Ease off the nose.', "Let's float!", 'Oof!', 'Ugh!', 'Hup!', 'Hah!', 'Woo-hoo!'],
  },
  mannequin: {
    style: 'energetic young man, laid-back skater dude, friendly (vocal_gender male)',
    lines: ['Nosedive! Dude, you okay?', 'Total yard sale, bro!', "Ooh, that's gonna leave a mark.", 'Snail bail! Classic.', "Splash! Swimming's not on the menu, man.", "Ugh! I'm good, I'm good!", "Ate it! Fangs would've saved me.", 'Nice bonk, dude!', 'Sick bollie!', 'Bonk!', 'Send it!', 'Huge air, bro!', "Oh, you're sending it! Go!", 'Okay okay, you lead, hotshot!', "Hold up! I'm coming!", 'Pushback, man! Ease off the nose!', "Let's shred!", 'Oof!', 'Agh!', 'Hup!', 'Hyah!', 'Yeeehaw!'],
  },
};
for (const [name, more] of Object.entries(MORE)) SCRIPTS[name].lines.push(...more);

// A character's own signature line, after everything else in its sprite (so no earlier line moves): one
// more ElevenLabs eleven_v4 take, <take>.3.mp3, in the same voice as its continuation take (EL_VOICES).
// The owner: "Rootbeer has a catch phrase. 'I am Rootbeer...Rootbeer Float. Get it?'" Only Rootbeer
// has one; chatter.js says it (event 'catchphrase') for whoever has the line. `keep` is the longest
// pause kept inside the line (tighten): the comic beat after the first "Rootbeer" is the joke.
export const SIGNATURE = {
  rootbeer: { event: 'catchphrase', line: 'I am Rootbeer... Rootbeer Float. Get it?', keep: 0.6 },
};
for (const [name, sig] of Object.entries(SIGNATURE)) {
  SCRIPTS[name].events = [...EVENTS, sig.event];
  SCRIPTS[name].keep = { [SCRIPTS[name].lines.length]: sig.keep };
  SCRIPTS[name].lines.push(sig.line);
}
// Rootbeer's rut song (the owner: "Rootbeer is also known for singing a song in the ruts.  I forget how it
// goes but it is something about the rut itself."): one more line after the catch phrase (take
// rootbeer.4.mp3, a sung eleven_v4 take). `keep` is the longest pause kept inside it (the song breathes).
export const SONGS = {
  rootbeer: { event: 'rutsong', line: "Rut, rut, rutting down the trail! I'm in a rut and I love it!", keep: 0.6 },
};
for (const [name, song] of Object.entries(SONGS)) {
  SCRIPTS[name].events = [...SCRIPTS[name].events, song.event];
  SCRIPTS[name].keep = { ...SCRIPTS[name].keep, [SCRIPTS[name].lines.length]: song.keep };
  SCRIPTS[name].lines.push(song.line);
}
// Conversations (2026-12-02; the owner: "Record some conversations between the riders.  Do a trial with just
// Rootbeer, Howlau and Gent."; then "Can you make a bunch more between the different characters."): each rider's
// turns through CONVOS in src/chatter.js, in order (event 'convo', item i being their i-th turn), so the words are
// written once, there. The trial was one more eleven_v4 take each for the three (rootbeer.5, howlau.3, gent.3), the
// second batch one take for each of the nine (michelle.3, mannequin.4 = the Trooper, gent.4, rootbeer.6, bolt.3,
// ranger.3, pixie.3, howlau.4, trooper.3 = the Mannequin). The sprites were NOT rebuilt from the takes: the lines were
// appended to the mp3 (node tools/voice_add.mjs append: docs/voices.md). THE SCRIPT IS THE SPRITE'S ORDER: what was
// recorded later comes later here, so conversations 1 to CONVO_FIRST come before the pile-up lines, and any written
// after those are recorded later still (below them). EXCEPTION (2026-12-12): the lines re-recorded in place (REDONE below, tools/voice_add.mjs
// redo) keep their script position but sit at the END of the sprite, after everything else.
export const CONVO_FIRST = 53; // conversations recorded before the pile-up lines
const convoEvents = (name, lines) => {
  SCRIPTS[name].events = [...(SCRIPTS[name].events ?? EVENTS), ...lines.map(() => 'convo')];
  SCRIPTS[name].lines.push(...lines);
};
for (const name of CONVO_SPEAKERS) convoEvents(name, convoLines(name, 0, CONVO_FIRST));
// Pile-ups (2026-12-02; the owner: "Should have dialogs for it as well"): PILEUP_LINES in src/chatter.js, per character
// [event, text] in recording order (pileHit x3, pileHurt x3, pileLook x3), after the conversations above. Recorded as one
// more eleven_v4 take per character (michelle.4, mannequin.5 = the Trooper, gent.5, rootbeer.7, bolt.4, ranger.4,
// pixie.4, howlau.5, trooper.4 = the Mannequin) and appended to the sprites (docs/voices.md).
for (const c of Object.keys(PILEUP_LINES)) {
  const more = pileupLines(c);
  SCRIPTS[c].events = [...(SCRIPTS[c].events ?? EVENTS), ...more.map(([e]) => e)];
  SCRIPTS[c].lines.push(...more.map(([, text]) => text));
}
// Bart Miller (2026-12-02; the owner: "Oh that would be good to work it into when people take a nose dive"): BART_LINES
// in src/chatter.js, per character [event, text] (bartFall x2, bartSelf x2, bartPush x2), after the pile-up lines. One
// more eleven_v4 take per character (michelle.5, mannequin.6 = the Trooper, gent.6, rootbeer.8, bolt.5, ranger.5,
// pixie.5, howlau.6, trooper.5 = the Mannequin), appended to the sprites (docs/voices.md).
for (const c of Object.keys(BART_LINES)) {
  const more = bartLines(c);
  SCRIPTS[c].events = [...(SCRIPTS[c].events ?? EVENTS), ...more.map(([e]) => e)];
  SCRIPTS[c].lines.push(...more.map(([, text]) => text));
}
// Conversations from CONVO_FIRST on (54 to 56, 2026-12-02: Bart Miller), recorded after the Bart lines: one more take for
// each speaker in them (gent.7, rootbeer.9, howlau.7, michelle.6, trooper.6 = the Mannequin, pixie.6, ranger.6).
for (const name of CONVO_SPEAKERS) {
  const more = convoLines(name, CONVO_FIRST, CONVO_TRIP);
  if (more.length) convoEvents(name, more);
}
// Lines RE-RECORDED in place (2026-12-12, tools/voice_add.mjs redo; docs/voices.md): the first 22 lines of the six riders whose
// oldest takes were Suno (Gent's "Chin up" line 2 was already ElevenLabs), and the gummy-bear lines (Michelle's taunt and snack-check
// lines, her and Gent's conversation 17). Script indices per speaker. Their audio is at the END of the sprite, after every other
// line, so tests that read the sprite's order (tests/chatter.test.mjs) leave these out.
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
export const REDONE = {
  michelle: [...range(0, 21), 34, 46, 67, 74],
  gent: [0, 1, ...range(3, 21), 52, 53],
  rootbeer: range(0, 21),
  trooper: range(0, 21),
  bolt: range(0, 21),
  mannequin: range(0, 21),
};
/** The voices.json slots (`event#k`) of a speaker's re-recorded lines. */
export function redoneSlots(name) {
  const seen = {};
  const out = new Set();
  (SCRIPTS[name].events ?? EVENTS).forEach((e, i) => {
    const k = (seen[e] = (seen[e] ?? -1) + 1);
    if (REDONE[name]?.includes(i)) out.add(`${e}#${k}`);
  });
  return out;
}
SCRIPTS.parkranger = { style: 'stern American park ranger shouting at a rider, firm, not cruel (ElevenLabs "Declan Sage", eleven_v4)', lines: SHOUTS.ranger };
SCRIPTS.karen = { style: 'shrill indignant entitled hiker, comedic, over the top (ElevenLabs "Jen Frankie - Entitled & Spoiled", eleven_v4)', lines: SHOUTS.karen };
const PASSER_STYLE = {
  hikerf: 'friendly woman hiker, normal speaking voice, warm',
  hikerm: 'friendly man hiker, normal speaking voice, easygoing',
  biker: 'sporty young mountain biker, upbeat, called out in passing',
  kidgirl: 'excited little girl on a bike, bright (the youngest-sounding voice on offer)',
  kidboy: 'excited little boy on a bike, bright, cartoonish',
  wheeler: 'hyped onewheeler flying past, whooping and hollering',
};
for (const [id, kind] of Object.entries(PASSERS)) SCRIPTS[id] = { style: `${PASSER_STYLE[id]} (ElevenLabs "${EL_VOICES[id]}", eleven_v4)`, lines: passerScript(kind) };

// The owner: "I feel the mannequin voice and the trooper voices are reversed. Switch them." The
// takes were recorded under the other name, so the Trooper now speaks the deadpan robot's lines (take
// files mannequin.*) and the Mannequin the skater's (take files trooper.*).
const TAKES = { trooper: 'mannequin', mannequin: 'trooper' };

// The taunt's lines (2026-12-02, the taunt: docs/features/taunt.md; the owner: "L1 on the controller should give them a
// verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again to verbally move back
// to a friendly pattern."). Per character, per event (src/chatter.js TAUNT_EVENTS), the variants in recording order: tauntOn and
// tauntOff are said by the PLAYER's character as they press, tauntOnReply and tauntOffReply by each friend on the ride. Any
// pairing and one or two friends: no names, no "you two". Recorded (2026-12-03) as one more eleven_v4 take per character, after
// the Bart conversations, and appended to the sprites (node tools/voice_add.mjs append; docs/voices.md): they are in SCRIPTS below.
export const TAUNT_LINES = {
  rootbeer: {
    tauntOn: ['Race you, buddy! Last one down buys the floats!', 'Nose down, buddy. Try and keep up!', 'Ha! You call that sending it?'],
    tauntOff: ['Okay, okay. Back to floating.', "All right, buddy. Let's just cruise.", "Truce! Let's go with the float."],
    tauntOnReply: ["Oh, it's on, buddy!", 'You asked for it, buddy!', 'Ha! Catch me if you can!'],
    tauntOffReply: ["Ha! Fine, let's cruise.", 'Truce, buddy. Float on.', 'All right, all right. Easy does it.'],
  },
  howlau: {
    tauntOn: ['Try to keep up, my friend.', 'Last one down carries the trail mix.', "Let's see some pushback, my man."],
    tauntOff: ['Okay. Snack break pace, my man.', "Alright, let's chill, my friend.", 'Fine. Back to cruising.'],
    tauntOnReply: ["Oh, you're on, my man.", 'Bold talk, my friend.', "Hope you packed snacks. I'm gone."],
    tauntOffReply: ['Smart choice, my man.', 'Alright. Chill mode.', 'Good. My legs say thanks.'],
  },
  gent: {
    tauntOn: ['I say, care for a spot of racing?', 'Tally ho! Do try to keep up!', 'Last one down makes the tea!'],
    tauntOff: ["Right. Let's be civilised again.", 'Enough sport, old chap. Gently now.', 'A truce! Do let us cruise.'],
    tauntOnReply: ['A challenge? Tally ho!', 'Oh, it is on, old bean!', 'Do proceed with vigour, then!'],
    tauntOffReply: ['Splendid. Civilised once more.', 'Quite right. Gently does it.', 'Phew. My hat nearly flew off.'],
  },
  michelle: {
    tauntOn: ["Race you! I'm keeping count!", 'Loser buys the burritos after the ride!', "Come on, let's see you send it!"],
    tauntOff: ["Okay, okay. Friendly ride again.", "Fine, I'll stop counting. For now.", "Truce! Let's just float."],
    tauntOnReply: ["Oh, it's on! I'm counting!", "You're going down!", 'Burritos say I win!'],
    tauntOffReply: ['Okay! But I was winning.', 'Truce! For now.', 'Fine. Back to fun mode!'],
  },
  pixie: {
    tauntOn: ['Race you! Sparkle is super fast!', 'Catch me if you can, silly!', "Wheee! Bet you can't keep up!"],
    tauntOff: ['Okay, no more racing! Hehe!', "Let's float together again!", 'Truce! Sparkle needs a rest!'],
    tauntOnReply: ['Ooh, a race? Yay!', 'Sparkle and I are coming for you!', 'Hehe! Catch me, speedy!'],
    tauntOffReply: ['Aww, okay! Friends again!', 'Yay! Floaty time!', 'Okay! Sparkle says phew!'],
  },
  ranger: {
    tauntOn: ["Let's see what you've got, partner.", 'Race you. Loser makes the coffee.', "Hold onto your hats. I'm sending it."],
    tauntOff: ['Alright. Easy riding from here.', "That's enough racing for my knee.", "Let's just ride, partner."],
    tauntOnReply: ['Alright, partner. Hold onto your hat.', 'You asked for it.', "I've raced since before that board was invented."],
    tauntOffReply: ['Smart. My knee thanks you.', 'Easy does it, partner.', 'Good. Coffee pace it is.'],
  },
  trooper: {
    tauntOn: ['Challenge issued. Commence racing.', 'Racing mode engaged. Odds favour me.', 'This is a race. I admit it.'],
    tauntOff: ['Racing mode disengaged.', 'It was never a race. Officially.', 'Returning to friendly protocol.'],
    tauntOnReply: ['It is not a race. Racing anyway.', 'Challenge accepted. Odds: excellent.', 'Competitive subroutine engaged.'],
    tauntOffReply: ['Friendly protocol restored.', 'Acknowledged. It was not a race.', 'Standing down. I was winning.'],
  },
  bolt: {
    tauntOn: ['Race mode! One hundred percent speed!', 'Catch me if you can, friend!', 'Nose down! Turbo engaged! Beep beep!'],
    tauntOff: ['Friendly mode restored! Hugs!', 'Race over! Everyone wins!', 'Speed back to fun percent!'],
    tauntOnReply: ['A race? Excitement at one hundred percent!', 'Turbo engaged, friend!', 'Beep! You are on!'],
    tauntOffReply: ['Friendly mode! Yay!', 'Race saved to memory! Good game!', 'Cooling down to fifty percent!'],
  },
  mannequin: {
    tauntOn: ['Race you, dude! Loser buys tacos!', "Let's shred, bro! Try and keep up!", "Dude, I'm about to send it!"],
    tauntOff: ['Okay, chill, dude. Just cruising.', "Bro, truce. Let's float.", 'Alright, no more racing, dude.'],
    tauntOnReply: ["Dude! It's on!", "Bro, you're gonna eat my dust!", 'Sick! Tacos are mine, dude!'],
    tauntOffReply: ['Chill. Cool, dude.', 'Truce, bro. Good race.', 'Dude, my legs are jelly.'],
  },
};

// Appended to every rider's script after the Bart conversations (recording order: tauntOn x3, tauntOff x3, tauntOnReply x3,
// tauntOffReply x3), one more take each (docs/voices.md). The events are src/chatter.js TAUNT_EVENTS.
for (const [c, ev] of Object.entries(TAUNT_LINES)) {
  const events = [];
  const lines = [];
  for (const [e, list] of Object.entries(ev)) for (const t of list) { events.push(e); lines.push(t); }
  SCRIPTS[c].events = [...(SCRIPTS[c].events ?? EVENTS), ...events];
  SCRIPTS[c].lines.push(...lines);
}

// Steep faces (2026-12-03, the tail drag: docs/features/tail-drag.md; the owner: "The riders should be saying something about
// that as well on these steeps. Most of my falls are going down these and also the most satisfying moments of riding one
// out."). Per character, per event (src/chatter.js STEEP_EVENTS): steepScrape (a friend, as the player's tail drags: lean
// forward), steepCommit (the player's own rider as they commit, else a friend: send it), steepClear (a friend, the player rode
// the face out), steepFall (a friend, the player went down on it: never about injuries). Recorded (2026-12-03) as one more
// eleven_v4 take per character, after the taunt lines, and appended to the sprites (node tools/voice_add.mjs append;
// docs/voices.md): they are in SCRIPTS below. Gent has fewer (his sprite is the one near the 2 MB limit). Each under about
// 2.5 s spoken. NEW ONES GO AT THE END of a list.
export const STEEP_LINES = {
  rootbeer: {
    steepScrape: ["Tail's draggin', buddy! Lean forward!", 'Commit, buddy! Nose down!', "Hearing that scrape? Lean into it!"],
    steepCommit: ['Nose down. Send it!', "Here we go, buddy! Committing!", 'Float on down!'],
    steepClear: ['Stuck it, buddy! Clean!', 'Ha! That was a root beer float!', 'Rode it out! Beautiful!'],
    steepFall: ["Tail caught it, buddy. Gotta commit!", "Ooh. You sat back on that one."],
  },
  howlau: {
    steepScrape: ["You're scraping, my man! Lean forward!", 'Weight on the nose, my friend!', 'Tail down! Commit!'],
    steepCommit: ['Committing, my man!', 'Nose down, here we go!', 'Trust the board. Send it!'],
    steepClear: ['Clean line, my man!', "That's how you ride a steep!", 'Smooth! Rode it all the way out!'],
    steepFall: ['Sat back on it, my man.', 'Tail grabbed you. Commit next time!'],
  },
  gent: {
    steepScrape: ["I say, you're dragging your tail!", 'Lean forward, old chap!'],
    steepCommit: ['Right. Committing. Tally ho!', 'Nose down, and off we go!'],
    steepClear: ['Bravo! Clean as a whistle!', 'Splendid! Ridden out beautifully!'],
    steepFall: ['Oh dear. Sat back on that one.'],
  },
  michelle: {
    steepScrape: ['Your tail is scraping! Lean forward!', 'Commit! Nose down!', "Don't sit back! Go go go!"],
    steepCommit: ['Okay, committing! Send it!', 'Nose down! Here I go!', 'No brakes! Send it!'],
    steepClear: ['Yes! You stuck it!', 'That was so clean! Counting it!', 'Rode it out! Amazing!'],
    steepFall: ['Oof! You sat back!', "Tail caught! That one's tricky!"],
  },
  trooper: {
    steepScrape: ['Tail contact detected. Lean forward.', 'Scraping. Shift weight to the nose.', 'Commit. That is an order.'],
    steepCommit: ['Committing. Nose down.', 'Descent mode. Sending it.', 'Weight forward. Executing.'],
    steepClear: ['Descent complete. Flawless.', 'Clean run. Impressive.', 'Face cleared. No tail contact.'],
    steepFall: ['Tail contact. Rider down.', 'Insufficient commitment detected.'],
  },
  bolt: {
    steepScrape: ['Tail scraping! Lean forward, friend!', 'Commit! Nose down one hundred percent!', 'Scrape alert! Weight forward!'],
    steepCommit: ['Commit mode engaged! Send it!', 'Nose down! Turbo descent!', 'Beep beep! Sending it!'],
    steepClear: ['Clean run! One hundred percent!', 'You stuck it, friend!', 'Steep cleared! Excitement maximum!'],
    steepFall: ['Tail scrape! Rider down!', 'Commitment at zero percent, friend!'],
  },
  ranger: {
    steepScrape: ["You're draggin' tail, partner!", 'Lean forward! Commit to it!', "Don't sit back on a steep, partner!"],
    steepCommit: ['Alright. Nose down. Here goes.', 'Committing, partner.', 'Lean in and let her run.'],
    steepClear: ['Rode it clean, partner.', "Now that's how you take a steep.", 'Stuck it. Nicely done.'],
    steepFall: ['Sat back on it, partner.', 'Tail bit you. Gotta commit.'],
  },
  pixie: {
    steepScrape: ['Eek! Your tail is scraping!', 'Lean forward, speedy!', 'Nose down! Commit!'],
    steepCommit: ['Wheee! Nose down!', 'Sparkle and I are committing!', 'Here we go! Send it!'],
    steepClear: ['Yay! You stuck it!', 'So clean! Sparkle is impressed!', 'You rode it all the way!'],
    steepFall: ['Oh no! You sat back!', 'The tail got you, speedy!'],
  },
  mannequin: {
    steepScrape: ["Dude! You're scraping! Lean forward!", 'Commit, bro! Nose down!', "Bro, don't sit back!"],
    steepCommit: ['Nose down, dude! Sending it!', "Committing, bro! Let's go!", 'Full send, dude!'],
    steepClear: ['Dude! You stuck it!', 'So clean, bro!', 'Sick line, dude! Rode it out!'],
    steepFall: ['Dude, you sat back on it.', 'Tail caught you, bro. Commit!'],
  },
};

// Appended to every rider's script after the taunt lines (recording order: steepScrape, steepCommit, steepClear, steepFall),
// one more take each (docs/voices.md). The events are src/chatter.js STEEP_EVENTS.
for (const [c, ev] of Object.entries(STEEP_LINES)) {
  const events = [];
  const lines = [];
  for (const [e, list] of Object.entries(ev)) for (const t of list) { events.push(e); lines.push(t); }
  SCRIPTS[c].events = [...(SCRIPTS[c].events ?? EVENTS), ...events];
  SCRIPTS[c].lines.push(...lines);
}

// Learn to ride (2026-12-04, docs/features/tutorial.md; the owner: "you can also start recording the lines"): the lesson's
// spoken lines, src/tutorial.js TUTORIAL_VOICE (who, event, words), one more eleven_v4 take for Michelle (the friend who
// teaches, michelle.9; the finish card michelle.10; the playground's "Now play!" michelle.11) and Pixie (the player's rider, pixie.9), appended to the sprites (docs/voices.md). Not chatter
// events (only the tutorial says them). New lines go at the END of TUTORIAL_VOICE.
{
  const ids = [tutorialFriends()[0], TUTORIAL_RIDER];
  for (const [who, event, text] of Object.values(TUTORIAL_VOICE)) {
    const c = ids[who];
    SCRIPTS[c].events = [...(SCRIPTS[c].events ?? EVENTS), event];
    SCRIPTS[c].lines.push(text);
  }
}

// The mushroom trip (2026-12-08, docs/features/mushroom-trip.md; the owner: "are all talking about the trip they are on"):
// TRIP_LINES in src/chatter.js (tripLines: TRIP_EVENTS order), then each speaker's turns of the trip conversations
// (CONVOS from CONVO_TRIP), after the tutorial lines. One more eleven_v4 take per rider (docs/voices.md), appended.
// Gent's and Michelle's first trip take (gent.10, michelle.12) held only tripHuge (their sprites were then at a
// 2,000,000 B cap); their other four trip lines are a later take (2026-12-12, gent.11, michelle.13), after everything else.
export const TRIP_FIRST = { gent: ['tripHuge'], michelle: ['tripHuge'] };
const pushTrip = (c, more) => {
  SCRIPTS[c].events = [...(SCRIPTS[c].events ?? EVENTS), ...more.map(([e]) => e)];
  SCRIPTS[c].lines.push(...more.map(([, text]) => text));
};
for (const c of Object.keys(TRIP_LINES)) pushTrip(c, tripLines(c).filter(([e]) => !TRIP_FIRST[c] || TRIP_FIRST[c].includes(e)));
for (const name of CONVO_SPEAKERS) {
  const more = convoLines(name, CONVO_TRIP, CONVO_RING);
  if (more.length) convoEvents(name, more);
}
for (const [c, first] of Object.entries(TRIP_FIRST)) pushTrip(c, tripLines(c).filter(([e]) => !first.includes(e)));

// The ring world (2026-12-25, docs/features/ringworld.md "What they say"; the owner: "Yes, have some reactions to it.  I am thinking they
// are just trippin again and seeing things."): RING_LINES in src/chatter.js, then each speaker's turns of its conversations (CONVOS from
// CONVO_RING). One more eleven_v4 take per rider (docs/voices.md), appended after everything else.
for (const c of Object.keys(RING_LINES)) {
  pushTrip(c, ringLines(c));
  convoEvents(c, convoLines(c, CONVO_RING));
}

export const SR = 44100;
export const GAP = 0.2; // s of silence between lines in the sprite
export const PRE = 0.06; // s kept before a line's first word
export const POST = 0.22; // ... and after its last (the tail of a shout rings on)
export const TARGET_RMS = 0.16; // every line about as loud as the others...
export const PEAK = 0.89; // ...but never over -1 dBFS

const PAUSE_MAX = 0.22; // s: Suno leaves a second or more between a line's phrases; shorten that

/** Shorten every pause inside a line (a stretch 30 dB under the line's peak) to `pauseMax` (PAUSE_MAX). */
export function tighten(seg, pauseMax = PAUSE_MAX) {
  const win = Math.floor(0.01 * SR);
  let peak = 0;
  for (const v of seg) peak = Math.max(peak, Math.abs(v));
  const floor = (peak * 0.0316) ** 2; // -30 dB
  const quiet = [];
  for (let i = 0; i < seg.length; i += win) {
    let e = 0;
    for (let k = i; k < Math.min(seg.length, i + win); k++) e += seg[k] * seg[k];
    quiet.push(e / win < floor);
  }
  const keep = Math.round(pauseMax / 0.01);
  const out = [];
  let run = 0;
  quiet.forEach((q, w) => {
    run = q ? run + 1 : 0;
    // keep the start and the end of a run (half each side), drop its middle
    if (q && run > keep / 2) {
      let len = 0;
      while (w + len < quiet.length && quiet[w + len]) len++;
      if (len > keep / 2 && w + len < quiet.length) return;
    }
    out.push(seg.subarray(w * win, Math.min(seg.length, (w + 1) * win)));
  });
  const n = out.reduce((a, b) => a + b.length, 0);
  const res = new Float32Array(n);
  let o = 0;
  for (const p of out) {
    res.set(p, o);
    o += p.length;
  }
  return res;
}

/** Split the alignment's word tokens into lines: [{start, end, text}]. */
export function splitLines(words) {
  const lines = [];
  let cur = null;
  for (const w of words) {
    const parts = w.word.split(/\n\s*\n/);
    // the first part closes the line in progress (a "!" or "?"), the others open new ones
    if (cur) cur.text += parts[0];
    else if (parts[0].trim()) lines.push((cur = { start: w.start_s, end: w.end_s, text: parts[0] }));
    if (parts.length === 1) {
      if (cur) cur.end = w.end_s;
      continue;
    }
    cur = null;
    const last = parts[parts.length - 1];
    if (last.trim()) lines.push((cur = { start: w.start_s, end: w.end_s, text: last }));
  }
  return lines.map((l) => ({ ...l, text: l.text.trim() })).filter((l) => l.text);
}

export function decode(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
}

/**
 * A finished sprite's loudness as a browser decodes it, at the two rates a context runs at: { "44100": { rms, peak },
 * "48000": ... } (rms of the samples over 0.01, as audio.js measures). voices.json `level`: audio.js sets every speaker
 * to one loudness from it without decoding the whole sprite (src/voiceslice.js; resampling moves the peak a little).
 */
export function spriteLevels(file) {
  const out = {};
  for (const rate of [44100, 48000]) {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { maxBuffer: 1 << 29 });
    const d = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    let sum = 0;
    let cnt = 0;
    let peak = 0;
    for (const v of d) {
      const a = Math.abs(v);
      if (a > peak) peak = a;
      if (a > 0.01) {
        sum += a * a;
        cnt++;
      }
    }
    out[rate] = { rms: +(cnt ? Math.sqrt(sum / cnt) : 0).toFixed(6), peak: +peak.toFixed(6) };
  }
  return out;
}

/** One line as it goes into a sprite: as loud as the others (TARGET_RMS, never over PEAK), 6 ms fades. In place. */
export function level(seg) {
  let sum = 0;
  let peak = 0;
  for (const v of seg) {
    sum += v * v;
    peak = Math.max(peak, Math.abs(v));
  }
  const rms = Math.sqrt(sum / seg.length) || 1;
  const g = Math.min(TARGET_RMS / rms, PEAK / (peak || 1));
  const fade = Math.floor(0.006 * SR);
  for (let k = 0; k < seg.length; k++) {
    const e = Math.min(1, k / fade, (seg.length - 1 - k) / fade);
    seg[k] *= g * e;
  }
  return seg;
}

function build(dir, name, out) {
  const s = SCRIPTS[name];
  const take = TAKES[name] ?? name; // the take files' prefix
  // A character's lines may come from several takes, in order: <name>.mp3, <name>.2.mp3, ...
  // (a slow voice can run past the length Suno allows, and the rest is generated again)
  const lines = [];
  for (let k = 1, base = take; existsSync(join(dir, base + '.mp3')); base = `${take}.${++k}`) {
    let align = JSON.parse(readFileSync(join(dir, base + '.align.json'), 'utf8'));
    if (!Array.isArray(align)) align = align.words;
    const pcm = decode(join(dir, base + '.mp3'));
    // either the alignment's word tokens, or already a [start, end] per line (copied from them)
    const got = Array.isArray(align[0]) ? align.map(([start, end]) => ({ start, end })) : splitLines(align);
    got.forEach((l, i) => {
      // never reach into the neighbours' words
      const lo = Math.max(l.start - PRE, i ? (got[i - 1].end + l.start) / 2 : 0);
      const hi = Math.min(l.end + POST, i < got.length - 1 ? (l.end + got[i + 1].start) / 2 : pcm.length / SR);
      lines.push(tighten(pcm.slice(Math.floor(lo * SR), Math.ceil(hi * SR)), s.keep?.[lines.length]));
    });
  }
  // A single line can be redone without touching the rest: <name>.patch<i>.mp3 and
  // <name>.patch<i>.align.json (a [start, end] pair, or word tokens) replace line i of the script.
  for (let i = 0; i < lines.length; i++) {
    const pf = join(dir, `${take}.patch${i}`);
    if (!existsSync(pf + '.mp3')) continue;
    let align = JSON.parse(readFileSync(pf + '.align.json', 'utf8'));
    if (!Array.isArray(align)) align = align.words;
    const l = Array.isArray(align[0]) ? { start: align[0][0], end: align[0][1] } : splitLines(align)[0];
    const pcm = decode(pf + '.mp3');
    lines[i] = tighten(pcm.slice(Math.floor(Math.max(0, l.start - PRE) * SR), Math.ceil(Math.min(pcm.length / SR, l.end + POST) * SR)));
  }
  if (lines.length !== s.lines.length) throw new Error(`${name}: the takes have ${lines.length} lines, the script ${s.lines.length}`);
  const pieces = [];
  const index = {};
  const segs = {};
  let at = GAP;
  lines.forEach((seg, i) => {
    level(seg);
    pieces.push(new Float32Array(Math.floor(GAP * SR)), seg);
    const entry = { t: +at.toFixed(3), d: +(seg.length / SR).toFixed(3), text: s.lines[i] };
    if (PASSERS[name]) segs[s.lines[i]] = entry;
    else (index[STRANGERS[name] ?? (s.events ?? EVENTS)[i]] ||= []).push(entry);
    at += seg.length / SR + GAP;
  });
  // a passer-by's lines, per mode in LINES order (item i is variant i)
  if (PASSERS[name]) for (const [mode, list] of Object.entries(LINES[PASSERS[name]])) index[mode] = list.map((text) => ({ ...segs[text] }));
  pieces.push(new Float32Array(Math.floor(GAP * SR)));
  const total = pieces.reduce((n, p) => n + p.length, 0);
  const all = new Float32Array(total);
  let o = 0;
  for (const p of pieces) {
    all.set(p, o);
    o += p.length;
  }
  const file = join(out, name + '.mp3');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '56k', file], { input: Buffer.from(all.buffer) });
  return { file: `voices/${name}.mp3`, level: spriteLevels(file), lines: index };
}

// (importing this file for SCRIPTS / EVENTS must not build anything)
const dir = process.argv[1]?.endsWith('voices.mjs') ? process.argv[2] : null;
if (dir) {
  const out = 'public/assets/voices';
  mkdirSync(out, { recursive: true });
  // Named speakers only (node tools/voices.mjs <dir> parkranger karen): those are built and merged into
  // the voices.json already there, so the others' entries stay byte for byte as they were (their takes
  // need not be in <dir>).
  const only = process.argv.slice(3);
  const index = join(out, 'voices.json');
  const all = only.length && existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) : {};
  for (const name of only.length ? only : Object.keys(SCRIPTS)) {
    if (!SCRIPTS[name]) throw new Error(`${name}: no such speaker`);
    if (!existsSync(join(dir, (TAKES[name] ?? name) + '.mp3'))) {
      console.warn(`${name}: no take in ${dir}, skipped`);
      continue;
    }
    all[name] = build(dir, name, out);
    const n = Object.values(all[name].lines).flat().length;
    console.log(`${name}: ${n} lines`);
  }
  writeFileSync(join(out, 'voices.json'), JSON.stringify(all, null, 1) + '\n');
}
