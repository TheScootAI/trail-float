// Who says what on the ride: the friends' comments ("Whoa, nosedive! You good?") and everyone's
// own noises (an "oof" at a wipe-out, a "hup" on a bonk, a "whoo" after big air). The owner:
// "dialog voices for things like when people fall to make comments and such, or fun noises
// when people bonk etc. Use all the onewheel lingo."
//
// This only decides; audio.js plays and main.js shows the subtitle. No three.js, no DOM
// (tests/chatter.test.mjs drives it headless). The recorded lines come from
// public/assets/voices/voices.json (made by tools/voices.mjs): per character, per event, a list of
// variants `{ t, d, text }`, `d` being how long the speaker is busy.
//
// Rules, all to keep it sparse: the tyre on dirt is the sound the owner loves, and chatter
// must not bury it.
//   * one speaker at a time: nothing starts while a line is playing
//   * priority: falls > water > bonk / air > steep drops > passed / chase / pushback / start. A new
//     event drops pending ones of lower priority, and is itself dropped if something higher is waiting
//   * a quiet gap after every spoken line, longer for the small stuff, and a cooldown per event
//   * the player's own character only makes noises (ouch / hup / whoo), and its catch phrase if it has one
//     (Rootbeer: see CATCH below); the friends talk. The other exception is a conversation (CONVOS below),
//     in which the player's character takes its turns like the others
//   * a friend more than HEAR_DIST metres away, or lying on the ground, says nothing
//     (except their own ouch and selfFall)
//   * never the same variant twice in a row for one character and event
//   * nothing at all unless riding (menu and pause clear the queue)
//   * everything is decided when the line is due, not when the event happened: who is near,
//     who is down and who is still riding along can change in a second and a half

import { makeRng } from './util.js';

export const HEAR_DIST = 40; // m: a friend further away than this does not comment
export const NONVERBAL = new Set(['ouch', 'hup', 'whoo']);
// Strangers on the trail telling the rider off (world/passersby.js decides when, and its SHOUTS table
// holds the exact words): spoken by 'stranger', not a friend, and only within HEAR_DIST of the player.
// A recording for one is looked up under its own voice id (STRANGER_VOICE: not 'ranger', which is a rider
// character), as bank.parkranger.ranger[variant]; until there is
// one, the line comes back with `synth: true` and main.js plays a synthesised stand-in under the subtitle.
export const STRANGER_EVENTS = ['ranger', 'karen'];
export const STRANGER_VOICE = { ranger: 'parkranger', karen: 'karen' };
// The trail traffic's greetings and hoots (world/passersby.js LINES): each kind's voices, one chosen per
// encounter. A voice's recordings are bank[voice][mode][variant], item i being LINES[kind][mode][i].
export const PASSER_VOICE = { hiker: ['hikerf', 'hikerm'], biker: ['biker'], kids: ['kidgirl', 'kidboy'], onewheel: ['wheeler'] };
// The first of each kind of passer-by in a ride always says its line (world/passersby.js FIRST_KINDS; the owner: "The
// first Karin, Hiker, ranger, etc should all say something the first time. that way people playing for the first time
// know there are voices."): its shout or greeting comes with `first`, waits up to FIRST_WAIT s for a free moment (one
// speaker at a time still: no QUIET gap, no cooldown), and if it is not heard by then its key goes into `missed`, which
// main.js hands back to passersby.js (rearm) so the next one of that kind is first instead.
export const FIRST_WAIT = 4;
export const SHOUT_WAIT = 8; // s a ranger's or Karen's shout waits for a free moment (it is never dropped for a gap or a cooldown)

/** The voice sprites a ride wants: its characters' (player, friends), the strangers' and the passers-by's (always, they turn up on any ride). */
export function rideVoices(characters) {
  return [...characters.filter(Boolean), ...Object.values(STRANGER_VOICE), ...Object.values(PASSER_VOICE).flat()];
}
export const EVENTS = ['otherFall', 'otherWater', 'selfFall', 'otherBonk', 'otherAir', 'passed', 'chase', 'slowpoke', 'pushback', 'start', 'ouch', 'hup', 'whoo', 'dropWait', 'dropGo', 'dropCheer'];
// --- steep drops (buddy.js 'ponder'): what a friend says standing at the lip, rolling in at last,
// and when the player drops in first. Example lines (the real ones are recorded per character, as a
// continuation take: see tools/voices.mjs):
//   dropWait   (two variants)  "Whoa. That is steep."        "Uh... after you?"
//   dropGo     (one)           "Okay okay. Dropping in!"
//   dropCheer  (one)           "Yeah! You sent it!"
// A character with no such lines says nothing (as for any event).
// --- a character's catch phrase (the owner: "Rootbeer has a catch phrase. 'I am Rootbeer...Rootbeer Float.
// Get it?'"). Not in EVENTS: only a character whose bank has a 'catchphrase' line says one (today only
// Rootbeer: tools/voices.mjs SIGNATURE), and nobody raises it: update() schedules it itself, by riding time.
//   * the player's character: CATCH.first s after the board first goes
//     faster than CATCH.go (not on a respawn, not while down), at a random time, once per session (the owner: "rootbeer seems to always say his line at the start.  Want to make it random and only said once.").
//     This is the one line the player's own character speaks.
//   * a friend: when he first catches up (after being behind, beside or ahead within CATCH.catchUp m), or
//     CATCH.friendFirst s into the ride, whichever comes first; once per session. Within
//     HEAR_DIST and not lying down, like every friend's line.
// It is chat (P_CHAT): it waits for a quiet moment, anything higher drops it, and one that could not be said
// is tried again CATCH.retry s later.
export const SIGNATURE_EVENTS = ['catchphrase', 'rutsong'];
// --- Rootbeer's rut song (the owner: "Rootbeer is also known for singing a song in the ruts.  I forget how it
// goes but it is something about the rut itself."). As the PLAYER's character only (a friend never sings it),
// once per rut section: s.inRut (physics `sim.inRuts`: the wheel is in a section's grooves) starts it, the
// quiet it needs is P_CHAT's, anything higher (a fall, a shout) drops it, and it is armed again only after
// RUT.rearm s out of the ruts. Not while down. The line's text is the lyrics and is shown as the subtitle.
export const RUT = { rearm: 15, wait: 6 };
// (the owner, 2026-12-05: "rootbeer seems to always say his line at the start.  Want to make it random and only said once.": a random moment
// of the first minutes riding, and ONCE per character per session, `catchHeard`; no repeat, no `again` ranges any more)
export const CATCH = { go: 2, first: [25, 300], friendFirst: [30, 300], catchUp: 15, retry: 10, wait: 8 };

// --- conversations (the owner: "Record some conversations between the riders.  Do a trial with just Rootbeer,
// Howlau and Gent.  Rootbeer and Howlau are brother in laws.  Rootbeer married his sister.  Gent is visiting
// from England and they are showing him these trails."). A conversation is a scripted exchange played turn by
// turn, each turn one speaker's recorded line (bank[speaker].convo[i], i counting that speaker's turns through
// CONVOS in order: tools/voices.mjs reads this table as the end of each one's script, so the words are written
// once). Nothing raises one: update() starts it by riding time, like the catch phrase.
// Then (2026-12-02): "Ok the conversations are great.  Can you make a bunch more between the different characters.
// I don't have any other backgrounds or relationships for the rest so it is all up to your imagination." So the
// table now has conversations between any two or three of the nine riders, and which may play is decided per
// conversation by its CAST (CONVO_CAST: whoever speaks in it):
//   * a conversation is ELIGIBLE when every speaker in its cast is on this ride, as the player or a friend, in any
//     seat, and each of its turns is in the bank (that speaker's sprite has decoded and holds the line, word for
//     word). A two-person one plays with the player and one friend, or between the two friends; a rider who is not
//     in the cast just rides along. Solo: none
//   * the player is not down, and no friend IN THE CAST is down or standing at a drop; it STARTS only when the
//     cast's friends are within CONVO.near m (riding together, well inside HEAR_DIST, not just in earshot).
//     Once started it is said to the end however far they drift (the friends ride ahead and wait: at 13 mph
//     both are within 40 m only a third of the time, and half a conversation is worse than a faint one)
//   * rare: the first CONVO.first s into a ride, the next CONVO.again s after the last one ended
//   * it waits for chat's quiet, and never starts while something above the chat (a fall, water, a bonk, air, a
//     steep drop, a stranger) is waiting or within CONVO.calm s after one
//   * while it runs nothing else speaks: the chat is not said (nor a near miss's whoop, which only wants a quiet
//     moment), and anything higher (a fall, anyone's; water; a bonk or big air that is commented on; steep-drop
//     talk; a stranger) CUTS IT OFF: the line being spoken stops (`songCut`: main.js fades the sound and clears
//     the subtitle), the remaining turns are abandoned and the interrupting line is said at once
//   * every conversation this ride's riders can have is played once, in a random order, before any of them is
//     played again, and never the same one twice running (so a ride whose riders share only one conversation
//     hears it once, not every few minutes); one that was cut off counts as played. What was played outlives a
//     ride (and a change of friends: the others simply become eligible)
//   * the PLAYER's character speaks its turns: with the catch phrase and the rut song, the exceptions to
//     "the player only makes noises" (the owner asked for conversations between the riders)
//   * setConvo('0') turns them off; setConvo('3') plays conversation 3 (1-based; the first ten are the trio's and
//     keep their numbers, new ones are added at the end) CONVO.soon s into the ride if its cast is on the ride
//     (it waits for their sprites; with anyone of its cast missing it is forgotten and the usual cycle runs)
export const CONVO_TRIO = ['rootbeer', 'howlau', 'gent']; // the first ten conversations' cast (the trial)
export const CONVO = { first: [60, 90], again: [180, 300], gap: 0.35, calm: 6, soon: 5, near: 25 };
export const CONVOS = [
  [
    ['gent', 'I say, how do you two know each other?'],
    ['rootbeer', 'I married his sister.'],
    ['howlau', 'Best thing that ever happened to him.'],
    ['rootbeer', 'He is not wrong.'],
    ['gent', 'Splendid! A family that floats together.'],
  ],
  [
    ['howlau', 'So, got trails like this back in England?'],
    ['gent', 'We have lanes, old chap. And a great deal of mud.'],
    ['rootbeer', 'Mud we can find you, buddy.'],
    ['gent', 'How terribly kind.'],
  ],
  [
    ['rootbeer', "How's the weather treating you?"],
    ['gent', 'Sunshine! Twice in one week! I may faint.'],
    ['howlau', 'Hang in there, my man.'],
    ['gent', 'At home we would call this a miracle.'],
  ],
  [
    ['gent', 'I say, when do we stop for tea?'],
    ['howlau', 'Tea? We brought trail mix.'],
    ['gent', 'Trail mix. Good heavens.'],
    ['rootbeer', 'There is root beer in the truck, buddy.'],
    ['gent', 'Now you are simply showing off.'],
  ],
  [
    ['howlau', 'Hey, I am telling my sister you ate it last week.'],
    ['rootbeer', 'That was a controlled dismount.'],
    ['howlau', 'You rolled into a bush, my man.'],
    ['gent', 'A controlled bush, surely.'],
    ['rootbeer', 'Thank you. See? He gets it.'],
  ],
  [
    ['gent', 'Remind me. What is the pushback, again?'],
    ['rootbeer', 'The board lifts its nose and says, easy there.'],
    ['howlau', 'And then you ease off. Unlike this guy.'],
    ['rootbeer', 'Hey, I ease off. Eventually.'],
    ['gent', 'Rather like my old horse.'],
  ],
  [
    ['rootbeer', 'You keep drifting left, buddy.'],
    ['gent', 'Force of habit. At home we ride on the proper side.'],
    ['howlau', 'Out here, the proper side is the one with no tree on it.'],
    ['gent', 'Noted, old bean.'],
  ],
  [
    ['rootbeer', 'Dinner at our place after this. Your sister is making lasagna.'],
    ['howlau', 'She learned that from me, you know.'],
    ['rootbeer', 'She says the opposite, buddy.'],
    ['gent', 'I shall judge for myself. Twice, if I may.'],
  ],
  [
    ['gent', 'I believe I have the hang of this bonking business.'],
    ['howlau', 'Preload, then pop, right on the rock.'],
    ['gent', 'Preload, pop. And if one misses the rock?'],
    ['rootbeer', 'Then you find out how soft the dirt is.'],
    ['gent', 'Most reassuring. Thank you both.'],
  ],
  [
    ['rootbeer', 'So, what do you think of our trails?'],
    ['gent', 'Marvellous! I may never go home.'],
    ['howlau', 'Told you. Best dirt in the world.'],
    ['gent', 'I shall write to everyone in England. They will be furious.'],
  ],
  // --- 11 on (2026-12-02; the owner: "Ok the conversations are great.  Can you make a bunch more between the different
  // characters.  I don't have any other backgrounds or relationships for the rest so it is all up to your imagination."):
  // one for every pair of the nine (11 to 46), then seven three-way ones. Who they are to each other: the Cast in
  // docs/features/voices.md. NEW ONES GO AT THE END: a speaker's recorded line i is their i-th turn through this table.
  [
    ['howlau', 'You were humming again, my man.'],
    ['rootbeer', 'That was not humming. That was art.'],
    ['howlau', 'Art that scares the squirrels.'],
    ['rootbeer', 'The squirrels love it, buddy.'],
  ],
  [
    ['rootbeer', 'Know why I never get lost out here, buddy?'],
    ['gent', 'I could not begin to guess.'],
    ['rootbeer', 'I just go with the float.'],
    ['gent', 'Oh. Oh dear. That was dreadful. Do it again.'],
  ],
  [
    ['howlau', "How's the jet lag, my man?"],
    ['gent', 'Splendid. I woke at four and ironed my socks.'],
    ['howlau', 'You iron your socks?'],
    ['gent', 'One has standards, dear boy.'],
  ],
  [
    ['pixie', 'Michelle! Am I getting better at this?'],
    ['michelle', 'So much better, little cousin.'],
    ['pixie', 'I copy everything you do!'],
    ['michelle', 'Even the falling?'],
    ['pixie', 'Especially the falling!'],
  ],
  [
    ['mannequin', 'Bet you a taco I bonk more than you today.'],
    ['michelle', 'A taco? Make it two, hotshot.'],
    ['mannequin', 'Whoa. High stakes, dude.'],
    ['michelle', 'I am already counting. You are losing.'],
  ],
  [
    ['michelle', 'Trooper, do you ever smile?'],
    ['trooper', 'Smiling is not in my specifications.'],
    ['michelle', 'Come on. Not even a little?'],
    ['trooper', 'A little. Do not tell the others.'],
  ],
  [
    ['michelle', 'Gent, burrito after the ride? My treat.'],
    ['gent', 'A burrito? Is that a sort of sandwich?'],
    ['michelle', 'Just try one. Trust me.'],
    ['gent', 'Good heavens. I shall need a second one.'],
  ],
  [
    ['michelle', 'I am keeping count of your controlled dismounts.'],
    ['rootbeer', 'Oh yeah? What is the score, buddy?'],
    ['michelle', 'You do not wanna know.'],
    ['rootbeer', 'Then it stays a mystery. Perfect.'],
  ],
  [
    ['bolt', 'Michelle! Your riding is ninety eight percent awesome!'],
    ['michelle', 'Only ninety eight? What about the other two?'],
    ['bolt', 'Reserved for when you teach me that carve!'],
    ['michelle', 'Deal. Lesson one: bend your knees.'],
  ],
  [
    ['michelle', 'Ranger, how long have you been riding trails?'],
    ['ranger', 'Since before that board of yours was invented.'],
    ['michelle', 'Any wisdom for me?'],
    ['ranger', 'Look where you wanna go. Works for most things.'],
  ],
  [
    ['michelle', 'Okay, what is in that trail mix? It smells amazing.'],
    ['howlau', 'Secret recipe, my friend.'],
    ['michelle', 'Is it just extra chocolate?'],
    ['howlau', 'It is mostly extra chocolate.'],
  ],
  [
    ['bolt', 'Trooper! We are both robots! High five!'],
    ['trooper', 'I do not high five. I acknowledge.'],
    ['bolt', 'Acknowledge me, then!'],
    ['trooper', 'Acknowledged. That is all you get.'],
    ['bolt', 'This is the best day ever!'],
  ],
  [
    ['gent', 'I say, Trooper, you would make a splendid butler.'],
    ['trooper', 'I am a rider. Not a butler.'],
    ['gent', 'Pity. You have the posture for it.'],
    ['trooper', 'Compliment logged. Thank you.'],
  ],
  [
    ['trooper', 'Query. Why do you always say, get it?'],
    ['rootbeer', 'Because it is a joke, buddy. A float. Like the ride.'],
    ['trooper', 'Processing. Still processing.'],
    ['rootbeer', 'Take your time, buddy.'],
    ['trooper', 'Ha. I get it now.'],
  ],
  [
    ['ranger', 'You ever sit by a campfire, Trooper?'],
    ['trooper', 'Negative. I am rated for trails only.'],
    ['ranger', 'You are missing out, partner.'],
    ['trooper', 'Then add campfire to my schedule.'],
  ],
  [
    ['pixie', 'Trooper, do robots have a favorite color?'],
    ['trooper', 'I do not have favorites.'],
    ['pixie', 'Mine is purple! Yours can be purple too!'],
    ['trooper', 'Very well. It is purple now.'],
    ['pixie', 'Yay! Color buddies!'],
  ],
  [
    ['howlau', 'Hey Trooper, what are the odds I stick my next bonk?'],
    ['trooper', 'Sixty one percent.'],
    ['howlau', 'That low, my man?'],
    ['trooper', 'I rounded up. To be polite.'],
  ],
  [
    ['mannequin', 'Dude, how do you stay so calm all the time?'],
    ['trooper', 'I am not calm. I am processing.'],
    ['mannequin', 'Whoa. Deep, bro.'],
    ['trooper', 'It was not deep. It was a fact.'],
  ],
  [
    ['gent', 'Tell me, Bolt, do you take tea?'],
    ['bolt', 'I take electricity! Two volts, no sugar!'],
    ['gent', 'How very sensible.'],
    ['bolt', 'Would you like some? It tingles!'],
    ['gent', 'I shall stay with the tea, thank you.'],
  ],
  [
    ['gent', 'I say, Ranger, are you a real cowboy?'],
    ['ranger', 'Never owned a cow, partner.'],
    ['gent', 'But the hat! The voice!'],
    ['ranger', 'The hat keeps the sun off. The voice is just old.'],
  ],
  [
    ['pixie', 'Gent! Say something British!'],
    ['gent', 'Certainly. Lovely weather for a float, what?'],
    ['pixie', 'I love it! Again, again!'],
    ['gent', 'Tally ho, and mind the hedgehogs.'],
    ['pixie', 'Best accent ever!'],
  ],
  [
    ['mannequin', 'Dude, is it true you guys call fries chips?'],
    ['gent', 'And we call chips crisps, dear boy.'],
    ['mannequin', 'Whoa. So what do you call crisps?'],
    ['gent', 'I fear we have run out of words.'],
  ],
  [
    ['bolt', 'Question! Is a root beer float a food or a drink?'],
    ['rootbeer', 'It is a lifestyle, buddy.'],
    ['bolt', 'Lifestyle! Saving that to memory!'],
    ['rootbeer', 'Now you are getting it.'],
  ],
  [
    ['ranger', 'My knee says rain by sundown.'],
    ['rootbeer', 'Your knee tells the weather, buddy?'],
    ['ranger', 'Never been wrong. Much.'],
    ['rootbeer', 'Good enough for me. Float fast, then.'],
  ],
  [
    ['pixie', 'Do you really put ice cream in soda?'],
    ['rootbeer', 'Best thing you will ever taste, buddy.'],
    ['pixie', 'Can mine have sprinkles?'],
    ['rootbeer', 'Sprinkles? Now that is thinking big.'],
  ],
  [
    ['mannequin', 'Bro, you ever try fangs on that board?'],
    ['rootbeer', 'I keep meaning to, buddy.'],
    ['mannequin', 'They would save you so many nosedives, dude.'],
    ['rootbeer', 'But then what would we talk about?'],
  ],
  [
    ['bolt', 'Ranger! My sensors detect a bedroll! Are we camping?'],
    ['ranger', 'Always be ready, partner.'],
    ['bolt', 'I can be the night light!'],
    ['ranger', 'Well now. That is mighty useful.'],
  ],
  [
    ['pixie', 'Bolt, I named my board Sparkle!'],
    ['bolt', 'Excellent name! Mine is called Board!'],
    ['pixie', 'That is not a name, silly!'],
    ['bolt', 'Updating! It is now called Sir Floats A Lot!'],
    ['pixie', 'That is perfect!'],
  ],
  [
    ['howlau', "Bolt, how's the battery, my man?"],
    ['bolt', 'Eighty percent! And one hundred percent happy!'],
    ['howlau', 'Hard to argue with those numbers.'],
    ['bolt', 'Numbers are my favorite!'],
  ],
  [
    ['mannequin', 'Bolt, dude, can you play music?'],
    ['bolt', 'I can beep in four different notes!'],
    ['mannequin', 'Sick. Drop a beat, bro.'],
    ['bolt', 'Beep. Beep. Boop. Beep.'],
    ['mannequin', 'That slaps, dude.'],
  ],
  [
    ['pixie', 'Ranger, were you scared when you started?'],
    ['ranger', 'Fell off more times than I can count, kiddo.'],
    ['pixie', 'Really? Even you?'],
    ['ranger', 'Everybody falls. Riders get back on.'],
    ['pixie', 'Then I am totally a rider!'],
  ],
  [
    ['howlau', 'Hey, got any of that camp coffee left?'],
    ['ranger', 'Strong enough to float a horseshoe.'],
    ['howlau', 'That is how I like it, my man.'],
    ['ranger', 'Then you will fit right in, partner.'],
  ],
  [
    ['mannequin', 'Ranger, bro, what is the gnarliest thing you ever saw?'],
    ['ranger', 'A raccoon running off with my lunch.'],
    ['mannequin', 'No way. Did you chase it?'],
    ['ranger', 'Nope. He earned it.'],
  ],
  [
    ['pixie', 'My legs are so tired! Are yours tired?'],
    ['howlau', 'Like noodles, my friend.'],
    ['pixie', 'Noodle legs! We have noodle legs!'],
    ['howlau', 'Bend the noodles and float on.'],
  ],
  [
    ['pixie', 'Why do you say dude so much?'],
    ['mannequin', 'Do I, dude?'],
    ['pixie', 'You just did it again!'],
    ['mannequin', 'Whoa. I totally did, bro.'],
    ['pixie', 'Now you said bro!'],
  ],
  [
    ['mannequin', 'Ugh. Dude, my feet are so numb right now.'],
    ['howlau', 'Wiggle your toes, my man.'],
    ['mannequin', 'Whoa. It works. You are a genius.'],
    ['howlau', 'I have my moments.'],
  ],
  [
    ['michelle', 'Gent, how do you say send it in England?'],
    ['gent', 'One says, do proceed with vigour.'],
    ['howlau', 'That is a lot of words, my man.'],
    ['gent', 'We are never in a hurry.'],
    ['michelle', 'Do proceed with vigour! I love it!'],
  ],
  [
    ['mannequin', 'Gent, dude, teach me some British.'],
    ['gent', 'Very well. Repeat after me. Jolly good.'],
    ['mannequin', 'Jolly good, bro.'],
    ['howlau', 'So close, my man.'],
    ['gent', 'We shall work on it.'],
  ],
  [
    ['gent', 'Ranger, what does one do if one meets a bear?'],
    ['ranger', 'Stay calm. Back away slow.'],
    ['howlau', 'Or just ride faster than your friends.'],
    ['gent', 'I do not care for that plan.'],
    ['ranger', 'He is joking, partner. Mostly.'],
  ],
  [
    ['pixie', 'Robot race! Who is faster?'],
    ['bolt', 'Me! Probably! Maybe!'],
    ['trooper', 'I am faster. But this is not a race.'],
    ['pixie', 'That is what a slow robot would say!'],
    ['trooper', 'I heard that.'],
  ],
  [
    ['mannequin', 'Okay, snack check. What did everybody bring?'],
    ['michelle', 'Burritos. Obviously.'],
    ['pixie', 'I brought cookies shaped like stars!'],
    ['mannequin', 'I brought nothing, dudes. Please share.'],
    ['michelle', 'Every single time.'],
  ],
  [
    ['rootbeer', 'Nice day for it, huh?'],
    ['ranger', 'Cannot complain, partner.'],
    ['trooper', 'I can complain. I choose not to.'],
    ['rootbeer', 'That is the spirit, buddy.'],
  ],
  [
    ['bolt', 'Group status check! Is everyone having fun?'],
    ['michelle', 'So much fun over here!'],
    ['rootbeer', 'Living the dream, buddy.'],
    ['bolt', 'Fun levels confirmed! Carry on!'],
  ],
  // 54 to 56: Bart Miller (2026-12-02; the owner: "Be good to add a couple of conversations between the riders about it
  // too."): affectionate, the famous video and its lesson only (BART's content rules above)
  [
    ['gent', 'I say, who is this Bart Miller everyone mentions?'],
    ['rootbeer', 'The most famous nosedive in onewheel, buddy.'],
    ['howlau', 'Riding alongside a vehicle. On camera. Nose went down.'],
    ['gent', 'Good heavens. And everyone has seen it?'],
    ['rootbeer', 'Everybody, buddy. Lesson one: eyes on the trail.'],
    ['howlau', 'Lesson two: respect the pushback, my man.'],
  ],
  [
    ['mannequin', 'Dude, you ever see the Bart Miller video?'],
    ['michelle', 'Everybody has seen the Bart Miller video.'],
    ['mannequin', 'Most famous nosedive ever, bro.'],
    ['michelle', "Which is why I'm counting your pushbacks today."],
    ['mannequin', 'Whoa. Eyes on the trail. Got it, dude.'],
  ],
  [
    ['pixie', 'Ranger, who is Bart Miller?'],
    ['ranger', 'Fella with the most famous nosedive there is, kiddo.'],
    ['pixie', 'Is that why you always say eyes on the trail?'],
    ['ranger', 'That, and respect the pushback.'],
    ['pixie', 'Eyes on the trail! Respect the pushback! Got it!'],
  ],
  // 57 to 59: the mushroom trip (2026-12-08; the owner: "are all talking about the trip they are on"; "And yes the dialog
  // never mentions they did drugs, just they are finding it trippy and such."). Zoned (CONVO_ZONE): only in the trip's
  // giant grove, never anywhere else. TRIP_BANNED's words never appear. No Gent or Michelle in these three (their sprites were full then)
  [
    ['howlau', 'Is it just me, or is the ground a rainbow?'],
    ['rootbeer', 'Not just you, buddy. Full rainbow.'],
    ['howlau', 'And the mushrooms are as big as trees!'],
    ['rootbeer', 'Best ride ever, buddy. Hands down.'],
  ],
  [
    ['pixie', 'Ranger, are mushrooms supposed to be this big?'],
    ['ranger', 'Not in any guide I ever read, kiddo.'],
    ['bolt', 'Measuring! Mushroom height: very!'],
    ['pixie', 'And the animals are racing us!'],
    ['ranger', 'Strangest ride of my life. Best one too.'],
  ],
  [
    ['mannequin', 'Dude. This is the trippiest ride ever.'],
    ['trooper', 'Agreed. Rainbow ground. Giant mushrooms.'],
    ['rootbeer', 'Just roll with it, buddy. Float on.'],
    ['mannequin', 'Floating on, bro. Totally floating on.'],
  ],
  // 60 to 69: the ring world (2026-12-25; the owner: "Yes, have some reactions to it.  I am thinking they are just trippin again and
  // seeing things."). Zoned (CONVO_ZONE): 60 to 64 with it standing there, 65 to 69 once it is gone; RING_BANNED's words never appear.
  [
    ['howlau', 'Rootbeer, are you seeing this?'],
    ['rootbeer', 'The giant trail going up the sky, buddy?'],
    ['howlau', "Oh, good. It's not just me."],
    ['rootbeer', "Nope. We're both seeing things again."],
  ],
  [
    ['gent', 'Chaps, is that another of your local trails?'],
    ['howlau', 'Never seen it before in my life, my man.'],
    ['gent', 'Ah. Then we are imagining it. Splendid.'],
    ['rootbeer', 'Just keep floating, buddy.'],
  ],
  [
    ['pixie', 'Michelle, the trail goes up into the sky!'],
    ['michelle', 'I see it too! Is this the mushroom thing again?'],
    ['pixie', 'Can we ride it?'],
    ['michelle', "If it's still there when we blink!"],
  ],
  [
    ['trooper', 'Query. Do you see a vertical landscape?'],
    ['bolt', 'Yes! Either it is real, or we both broke!'],
    ['trooper', 'Recommendation. Blink.'],
    ['bolt', 'Blinking! Still there! Beep boop!'],
  ],
  [
    ['mannequin', 'Ranger, dude, is that, like, normal out here?'],
    ['ranger', "Son, nothin' about that is normal."],
    ['mannequin', "So we're seeing things again?"],
    ['ranger', "Reckon so. Don't stare at it."],
  ],
  [
    ['rootbeer', 'Did you see that?'],
    ['howlau', 'See what?'],
    ['rootbeer', 'The... never mind, buddy.'],
    ['howlau', "Kidding. I saw it. We don't speak of it."],
  ],
  [
    ['gent', 'Did anyone else see that enormous thing?'],
    ['rootbeer', 'What enormous thing, buddy?'],
    ['howlau', 'I saw nothing, my man.'],
    ['gent', 'Quite right. Neither did I.'],
  ],
  [
    ['michelle', 'Okay, did you see that?'],
    ['pixie', 'See what?'],
    ['michelle', 'The giant thing! In the sky!'],
    ['pixie', 'Oh, that! I waved at it!'],
  ],
  [
    ['trooper', 'Did you see that?'],
    ['bolt', 'See what? Memory banks empty!'],
    ['trooper', 'Affirmative. I also saw nothing.'],
  ],
  [
    ['mannequin', 'Dude. Did you see that?'],
    ['ranger', 'See what?'],
    ['mannequin', 'Exactly, bro. Exactly.'],
  ],
];
/** Conversations that only play in a place (index -> zone): 'trip' only in the mushroom trip's grove (s.trip === 'grove'), 'ring' with the ring world standing there (s.ring), 'ringGone' once it is gone. */
export const CONVO_ZONE = { 56: 'trip', 57: 'trip', 58: 'trip', 59: 'ring', 60: 'ring', 61: 'ring', 62: 'ring', 63: 'ring', 64: 'ringGone', 65: 'ringGone', 66: 'ringGone', 67: 'ringGone', 68: 'ringGone' };
export const CONVO_RING = 59; // the first ring world conversation (tools/voices.mjs: recorded after everything before it)
export const CONVO_TRIP = 56; // the first trip conversation (tools/voices.mjs: recorded after the tutorial lines)
/** A speaker's conversation lines, in the order of their recording: every turn of theirs through CONVOS (or through conversations `from` to `to` - 1, 0-based). */
export function convoLines(speaker, from = 0, to = CONVOS.length) {
  return CONVOS.slice(from, to).flatMap((turns) => turns.filter(([who]) => who === speaker).map(([, text]) => text));
}
// per conversation, per turn: which of its speaker's lines it is (bank[speaker].convo[i])
const CONVO_COUNT = {};
const CONVO_LINE = CONVOS.map((turns) => turns.map(([who]) => (CONVO_COUNT[who] = (CONVO_COUNT[who] ?? 0) + 1) - 1));
/** Who speaks in each conversation: it may play when all of them are on the ride. */
export const CONVO_CAST = CONVOS.map((turns) => [...new Set(turns.map(([who]) => who))]);
/** Everyone who has conversation lines (tools/voices.mjs: the end of each one's script). */
export const CONVO_SPEAKERS = Object.keys(CONVO_COUNT);

// --- pile-ups (pileup.js; the owner: "Build it on the main game and it is if anyone falls and anyone else hits that player or
// board, they go down too. Anyone could hit anyone...it can be funny actually. Should have dialogs for it as well."). Not in
// EVENTS (every character must have a recording of each of those): three roles, each said only by a character whose bank
// has the line. Recorded 2026-12-02 for all nine; a character without them says nothing of them (no subtitle without a
// recording, `_can`) and the pile-up falls back to the older comments (`alt`: the one who rode in says a selfFall line;
// the bystander an otherFall).
//   pileHit   the one who rode in, lying on top of them: a yelp, an apology       (said while down, like selfFall)
//   pileHurt  the one who was already down and got hit                          (said while down)
//   pileLook  a friend still up, neither of the two: comments on the heap
// Who speaks: a friend rode in: they say pileHit, then (P_PILE_TWO) the one they hit says pileHurt if a friend, else a
// bystander friend says pileLook. The player rode in: the friend they hit says pileHurt, then a bystander friend pileLook
// (P_PILE_TWO; otherwise an ordinary otherFall about the player). The player's own character only makes its noise (ouch).
// PILEUP_LINES is each character's script after its first conversations (tools/voices.mjs) and what was recorded: variant
// i of an event is its i-th line here (Ranger's pileLook in the order his take said them). Changing a line means
// recording it again; new ones go at the END of a list and are appended to the sprite.
export const PILEUP_EVENTS = ['pileHit', 'pileHurt', 'pileLook'];
export const PILEUP_LINES = {
  michelle: {
    pileHit: ["Sorry! Sorry! Couldn't stop!", 'Incoming! Oh no, sorry!', "Oops! That's one for the count!"],
    pileHurt: ['Hey! I was already down!', 'Ow! Watch where you float!', "Seriously? I'm lying right here!"],
    pileLook: ["Pile-up! I'm counting that!", 'Ha! Rider sandwich!', 'Two for one! Everybody okay?'],
  },
  trooper: {
    pileHit: ['Collision. My fault. Apologies.', 'Obstacle was a friend. Regrettable.', 'Braking. Too late. Sorry.'],
    pileHurt: ['Impact from behind. Noted.', 'I was already down. Unnecessary.', 'Second impact. Filing complaint.'],
    pileLook: ['Pile-up detected. Two units down.', 'Rider stack. The odds were high.', 'Multiple riders down. All functional?'],
  },
  gent: {
    pileHit: ["Terribly sorry! Couldn't stop, old chap!", 'I say! Do forgive me!', 'Oh dear. I appear to have landed on you.'],
    pileHurt: ['I say! I was already down here!', 'Good heavens, must you?', 'Do mind the gentleman on the ground!'],
    pileLook: ['Good heavens, a pile-up!', 'I say! A proper heap of riders!', 'Is everybody quite all right down there?'],
  },
  rootbeer: {
    pileHit: ["Whoa, sorry buddy! Couldn't stop!", 'My bad, buddy! You okay?', 'Ha! Controlled dismount. Right on you.'],
    pileHurt: ['Oof! Thanks for dropping in, buddy.', 'Hey! I was already down, buddy!', 'Ugh! Ow! Little help here, buddy?'],
    pileLook: ['Ha! Pile-up! You guys okay?', 'Whoa! Everybody okay down there?', 'Ha! Look at that pile, buddy!'],
  },
  bolt: {
    pileHit: ['Collision! Sorry, friend! So sorry!', 'Brakes at zero percent! Sorry!', 'Oops! I landed on a friend!'],
    pileHurt: ['Ow! Double impact detected!', 'Hey! I was already down, friend!', 'Impact! Friendship still at one hundred percent!'],
    pileLook: ['Pile-up! Two riders! New record!', 'Whoa! Rider stack detected!', 'Is everyone okay? Scanning!'],
  },
  ranger: {
    pileHit: ["Sorry, partner. Couldn't stop in time.", 'Whoa there! My fault, partner.', 'Well. I sure found you.'],
    pileHurt: ['Easy, partner. I was already down.', "Ow. Look where you're riding, partner.", 'Two of us in the dirt now.'],
    pileLook: ['Riders stacked like cordwood.', "Now that's a pile-up.", 'Everybody alright down there?'],
  },
  pixie: {
    pileHit: ['Eep! Sorry sorry sorry!', "Oopsie! I couldn't stop!", 'Whoops! Are you okay?!'],
    pileHurt: ['Ow! Hey, I was already down, silly!', 'Eep! Watch out!', 'Ow! Not on me!'],
    pileLook: ['Pile-up! Are you okay?!', 'Whoa! A rider sandwich!', 'Oh no! Everybody okay?!'],
  },
  howlau: {
    pileHit: ["My bad, my man! Couldn't stop!", 'Whoa, sorry buddy!', "Oops. Didn't see you there, my friend."],
    pileHurt: ['Hey! I was already down, my man!', 'Ow! Really, buddy?', 'Thanks a lot, my friend.'],
    pileLook: ['Ha! Pile-up!', 'Whoa! You two okay?', 'Nice stack, my man.'],
  },
  mannequin: {
    pileHit: ["Dude! Sorry! Couldn't stop!", 'Bro, my bad!', 'Whoa! Incoming! Sorry, dude!'],
    pileHurt: ['Dude! I was already down!', 'Bro! Seriously?', 'Gnarly. Get off me, dude.'],
    pileLook: ['Whoa! Total pile-up, dude!', 'Gnarly stack, bro!', 'Dude! You guys okay?'],
  },
};
/** A character's pile-up lines in the order they are to be recorded: [event, text], pileHit's, pileHurt's, pileLook's. */
export function pileupLines(character) {
  const t = PILEUP_LINES[character];
  return t ? PILEUP_EVENTS.flatMap((e) => (t[e] || []).map((text) => [e, text])) : [];
}
const P_PILE_TWO = 0.6; // a second line after a pile-up's first (the victim's, or a bystander's)

// --- Bart Miller (the owner: "Do we have any dialog in the game about the most famous onewheeler and his nosedive, Bart
// Miller? Bart Miller is widely known in the Onewheel community for a high-speed nosedive crash captured on camera while
// riding alongside a vehicle." and "Oh that would be good to work it into when people take a nose dive. Be good to add a
// couple of conversations between the riders about it too."). A nod to the famous video now and then, in place of an
// ordinary line, only for a NOSEDIVE (cause 'nosedive') and the pushback warning:
//   bartFall  a friend about someone else's nosedive (the player's or the other friend's), instead of otherFall
//   bartSelf  a friend about their own nosedive (said while down), instead of selfFall
//   bartPush  a friend warning the player deep in pushback, instead of pushback (still once a ride and after a fall)
// Sparse: about one chance in four (BART.p; BART.pPush for the rarer pushback line), never two chances running, and
// none within BART.cool s of the last Bart line said. Decided on its own random stream (brng), so no other sequence
// moved. A character without the line says the ordinary one (`alt`). setBart('1') (main.js ?bart=1) makes every chance
// a Bart one, for trying them; setBart('0') none.
// THE CONTENT RULES (he is a real person and the crash was a real injury): affectionate community-meme humour only (the
// famous video, eyes on the trail, "pulling a Bart Miller"); nothing about his injuries, no drinking or alcohol, no
// invented facts or quotes about him, nothing insulting. BART_LINES is each rider's script after the pile-up lines
// (tools/voices.mjs); NEW ONES GO AT THE END of a list.
export const BART_EVENTS = ['bartFall', 'bartSelf', 'bartPush'];
export const BART = { p: 0.25, pPush: 0.35, cool: 120 };
export const BART_LINES = {
  michelle: {
    bartFall: ['Whoa! Full Bart Miller! You good?', "That's a Bart Miller! I'm counting it!"],
    bartSelf: ['Ow! Okay, I pulled a Bart Miller.', 'Nobody film that! Bart Miller moment!'],
    bartPush: ['Easy! No Bart Miller moves today!', "Feel that pushback? Don't pull a Bart Miller!"],
  },
  trooper: {
    bartFall: ['Nosedive. Classic Bart Miller. Are you functional?', 'Bart Miller maneuver detected. Status?'],
    bartSelf: ['Bart Miller maneuver. Executed. Unintentionally.', 'I pulled a Bart Miller. Do not upload.'],
    bartPush: ['Warning. Bart Miller territory. Ease off.', 'Pushback. Eyes on the trail. No Bart Miller.'],
  },
  gent: {
    bartFall: ['Good heavens! A full Bart Miller!', 'I say, that was rather Bart Miller of you!'],
    bartSelf: ['Oh dear. I appear to have done a Bart Miller.', 'Do tell me nobody filmed that.'],
    bartPush: ['Steady on! No Bart Miller business, old bean!', 'Mind the pushback! Eyes on the trail, dear boy!'],
  },
  rootbeer: {
    bartFall: ['Whoa! Pulled a Bart Miller, buddy!', 'Ha! Full Bart Miller! You okay?'],
    bartSelf: ['Oof! Little Bart Miller action there.', 'Okay. Nobody saw that Bart Miller, right?'],
    bartPush: ['Eyes on the trail, buddy! No Bart Miller moves!', "Easy, buddy. Don't pull a Bart Miller."],
  },
  bolt: {
    bartFall: ['Nosedive! Bart Miller level one hundred percent!', 'Whoa! Classic Bart Miller! Are you okay?'],
    bartSelf: ['Bart Miller mode activated! Accidentally!', 'Ow! Deleting that video from memory!'],
    bartPush: ['Pushback! Bart Miller risk ninety percent!', 'Ease off, friend! No Bart Miller moves!'],
  },
  ranger: {
    bartFall: ["Whoa there. That's a Bart Miller, partner.", 'Pulled a Bart Miller. You alright?'],
    bartSelf: ['Well. Pulled a Bart Miller myself.', "Ain't nobody filming that, I hope."],
    bartPush: ["Easy, partner. That's Bart Miller speed.", 'Eyes on the trail. No Bart Miller moves out here.'],
  },
  pixie: {
    bartFall: ['Oh no! A Bart Miller! Are you okay?!', 'Whoa! Just like the Bart Miller video!'],
    bartSelf: ['Eep! I did a Bart Miller!', "Ow! Please don't put that on video!"],
    bartPush: ['Eek! No Bart Miller moves, speedy!', 'Pushback! Eyes on the trail, speedy!'],
  },
  howlau: {
    bartFall: ['Ha! Full Bart Miller, my man!', "Whoa! That's a Bart Miller! You good?"],
    bartSelf: ['Okay. Little Bart Miller there.', 'Ow! Nobody post that one, my man.'],
    bartPush: ['Easy, my man. No Bart Miller moves.', 'Pushback! Eyes on the trail, buddy.'],
  },
  mannequin: {
    bartFall: ['Dude! Full Bart Miller!', 'Whoa! Total Bart Miller, bro! You okay?'],
    bartSelf: ['Dude. I just pulled a Bart Miller.', 'Bro, tell me nobody filmed that.'],
    bartPush: ['Dude! Ease off! No Bart Miller moves!', 'Pushback, bro! Bart Miller zone!'],
  },
};
/** A character's Bart Miller lines in the order they are recorded: [event, text], bartFall's, bartSelf's, bartPush's. */
export function bartLines(character) {
  const t = BART_LINES[character];
  return t ? BART_EVENTS.flatMap((e) => (t[e] || []).map((text) => [e, text])) : [];
}

// --- the mushroom trip (2026-12-08, docs/features/mushroom-trip.md; the owner: "they ride through the mushroom field ...
// and are all talking about the trip they are on." and "And yes the dialog never mentions they did drugs, just they are
// finding it trippy and such."). main.js passes the PLAYER's phase as s.trip (world/tripplan.js tripState: 'out',
// 'field', 'band', 'grove', 'exit', 'tail'); this file never imports tripplan.js. On each edge, once per trip:
//   tripField    in the field once it is whole (s.tripThick >= TRIP.thick, tripplan.js fieldAlong)  a friend
//   tripColor    the entry band, the ground all colours                   a friend
//   tripHuge     the grove: the giant mushrooms (solo: the player's own rider, the one line a solo ride hears)
//   tripAnimals  in the grove, TRIP.animals s after the giants; with a trip conversation (CONVO_ZONE) to be had, only
//                if it has not started TRIP.fallback s after it was due: one or the other, never both
//   tripOut      past the field's end (phase back to 'out'), the world back to normal   a friend
// One speaker at a time and the chat's quiet as ever (P_CHAT); anything above the chat outranks it. Inside the trip
// the ordinary conversations wait; the zoned ones play only in the grove, one a trip. Its own draws (trng): with no
// s.trip nothing changes. THE CONTENT RULE: wonder at a world gone strange (the colours, the huge mushrooms, the animals
// running along), never drugs, eating or tasting anything, being high, "tripping" on anything, anything kicking in or
// wearing off: TRIP_BANNED (tests/chatter.test.mjs scans every trip line and conversation, and voices.json's text).
// Gent's and Michelle's tripHuge came first (their sprites were then at a 2,000,000 B cap), the other four after
// (2026-12-12, cap 3,000,000 B: tools/voices.mjs TRIP_FIRST, docs/voices.md).
export const TRIP_EVENTS = ['tripField', 'tripColor', 'tripHuge', 'tripAnimals', 'tripOut'];
export const TRIP_PHASES = ['field', 'band', 'grove', 'exit']; // in the trip: no ordinary conversation starts
export const TRIP = { thick: 0.9, field: [1, 4], color: [1, 4], huge: [1, 3], convo: [6, 12], animals: [10, 18], fallback: 25, out: [1, 4], wait: 12 };
export const TRIP_BANNED = [/\bdrugs?\b/i, /\bhigh\b/i, /\bstoned\b/i, /\bshrooms?\b/i, /\b(eat|eats|eating|ate|eaten)\b/i, /\btast(e|ed|es|ing|y)\b/i, /\bdosed?\b/i, /\btrip\b/i, /\btripping\b/i, /\btrips\b/i, /\bmagic\b/i, /\bhallucinat/i, /\bsober\b/i, /\blick(ed|s)?\b/i, /\btea\b/i, /\bbrownies?\b/i, /\bpsychedelic/i, /\bacid\b/i, /\bkick(s|ed|ing)? in\b/i, /\btak(e|es|ing) effect\b/i, /\b(wear|wears|wearing|wore) off\b/i, /\bcom(e|ing) down\b/i, /\bseeing things\b/i, /\bsubstances?\b/i, /\bbuzz(ed)?\b/i, /\bfungi\b/i];
export const TRIP_LINES = {
  rootbeer: {
    tripField: ['Whoa. Mushrooms everywhere, buddy.'],
    tripColor: ['Buddy, the ground is a rainbow!'],
    tripHuge: ['Okay, those mushrooms are HUGE!'],
    tripAnimals: ['The critters are riding with us, buddy!'],
    tripOut: ['Aw. Back to normal. That was wild.'],
  },
  howlau: {
    tripField: ['Check out all these mushrooms, my man!'],
    tripColor: ['The trail went full rainbow, my man!'],
    tripHuge: ['That mushroom is bigger than my house!'],
    tripAnimals: ["Look! They're running right with us!"],
    tripOut: ["And we're back. Nobody's gonna believe us."],
  },
  gent: {
    tripField: ['I say! Mushrooms as far as the eye can see!'],
    tripColor: ["Good gracious, the ground's gone all rainbow!"],
    tripHuge: ['Good heavens! Enormous!'],
    tripAnimals: ['Splendid! The wildlife has joined the ride!'],
    tripOut: ['Back to normal. Rather a shame, old bean.'],
  },
  michelle: {
    tripField: ['Whoa! Mushrooms everywhere!'],
    tripColor: ['The ground is every color! So pretty!'],
    tripHuge: ["They're GIANT!"],
    tripAnimals: ['The animals are running with us! Hi, guys!'],
    tripOut: ["Aww, it's over? That was so wild!"],
  },
  pixie: {
    tripField: ['Mushrooms! So many tiny mushrooms!'],
    tripColor: ['The ground is all rainbows! Sparkle loves it!'],
    tripHuge: ["They're SO big! We're so tiny!"],
    tripAnimals: ['The animals are racing us! Hi, friends!'],
    tripOut: ['Bye, giant mushrooms! Bye!'],
  },
  trooper: {
    tripField: ['Mushroom density. Increasing.'],
    tripColor: ['Ground color. Rainbow. Unexpected.'],
    tripHuge: ['Scale error. Mushrooms. Enormous.'],
    tripAnimals: ['Wildlife escort. Acquired.'],
    tripOut: ['Normal parameters. Restored. Disappointing.'],
  },
  mannequin: {
    tripField: ['Dude. Mushroom city.'],
    tripColor: ["Bro, the trail's a rainbow. So trippy."],
    tripHuge: ["Dude! That mushroom's, like, a building!"],
    tripAnimals: ['Bro, the animals are cruising with us!'],
    tripOut: ["Aw, dude. Everything's normal again."],
  },
  ranger: {
    tripField: ['Well now. Never seen that many in one spot.'],
    tripColor: ['Rainbow dirt. Never saw that before.'],
    tripHuge: ["Those ain't regulation size, partner."],
    tripAnimals: ["Critters are runnin' right alongside us."],
    tripOut: ["Back to normal. I ain't writin' that up."],
  },
  bolt: {
    tripField: ['Mushroom count rising! Beep boop!'],
    tripColor: ['Rainbow ground detected! Colors one hundred percent!'],
    tripHuge: ['Giant mushrooms! Size off the charts!'],
    tripAnimals: ['Animal escort! Running beside us, friend!'],
    tripOut: ['Normal world restored! That was wild!'],
  },
};
/** A character's trip lines in the order they are recorded: [event, text], in TRIP_EVENTS order. */
export function tripLines(character) {
  const t = TRIP_LINES[character];
  return t ? TRIP_EVENTS.flatMap((e) => (t[e] || []).map((text) => [e, text])) : [];
}

// --- the ring world (docs/features/ringworld.md; the owner: "Yes, have some reactions to it.  I am thinking they are just trippin
// again and seeing things."). main.js passes s.ring, only on a ride that picked it (else '' and nothing here runs or draws): 'there'
// all of it in view, 'edge' coming or going, 'gone' none of it. Once a visit (a visit is over when s.ring is '' again, or a new ride):
//   ringSee    RING.see s after the player first has it before them    a friend (solo, or no friend with the line: the player)
//   ... then, RING.talk s after that, a 'ring' conversation if this ride can have one
//   ringGone   once it is gone, a 'ringGone' conversation if this ride can have one; else (or if it has not started RING.fallback s
//              on) the line, a friend or the player alone
// The chat's priority and quiet: a crash, a bonk or a shout always comes first. THE CONTENT RULE is the trip's (never drugs), but for
// "seeing things", which are the owner's own words for this one: RING_BANNED.
export const RING_EVENTS = ['ringSee', 'ringGone'];
export const RING = { see: [1, 2.2], talk: [10, 14], gone: [1, 3], open: 25, fallback: 5, wait: 14 };
export const RING_BANNED = TRIP_BANNED.filter((re) => !re.test('seeing things'));
export const RING_LINES = {
  rootbeer: {
    ringSee: ["Uh, buddy? It's happening again. We're seeing things.", 'The trail goes up the sky now. Cool. Cool, cool, cool.'],
    ringGone: ["And it's gone. Nobody's gonna believe this one, buddy."],
  },
  howlau: {
    ringSee: ['My man, please tell me you see that too.', "First giant mushrooms, now this? We're seeing things again!"],
    ringGone: ["It's gone! Okay. We keep this one to ourselves."],
  },
  gent: {
    ringSee: ['I say! Is the countryside supposed to stand on end?', "Oh dear. We're seeing things again, aren't we?"],
    ringGone: ['Vanished! I believe I need a quiet sit-down.'],
  },
  michelle: {
    ringSee: ['Um, guys? The ground is going up into the sky!', 'Okay, we are SO seeing things again!'],
    ringGone: ['Wait, where did it go? It was right there!'],
  },
  pixie: {
    ringSee: ['Whoa! The world is bending up! Is that allowed?', "It's happening again! Hi, big planet!"],
    ringGone: ['Aww. Bye bye, sky trail! Come back!'],
  },
  trooper: {
    ringSee: ['Visual error. Landscape. Vertical.', 'Seeing things. Again. Running diagnostics.'],
    ringGone: ['Anomaly. Gone. Deleting from report.'],
  },
  mannequin: {
    ringSee: ['Dude. The trail goes, like, up. Forever.', "Bro, it's happening again. So trippy."],
    ringGone: ["Dude, it's gone. Was it ever there, bro?"],
  },
  ranger: {
    ringSee: ["Well now. That ain't on any map of mine.", "Partner, I reckon we're seein' things again."],
    ringGone: ["It's gone. I ain't writin' that up neither."],
  },
  bolt: {
    ringSee: ['Horizon error! The world is going up, friend!', 'Seeing things again! Eyes malfunctioning! Beep boop!'],
    ringGone: ['Object missing! Did we imagine that, friend?'],
  },
};
/** A character's ring world lines in the order they are recorded: [event, text], in RING_EVENTS order. */
export function ringLines(character) {
  const t = RING_LINES[character];
  return t ? RING_EVENTS.flatMap((e) => (t[e] || []).map((text) => [e, text])) : [];
}

const P_DROP = 1.5; // above the chat, below a trick: a bonk or big air is commented on first
const DROP_AGAIN = 5; // s after a dropWait line that the same friend, still standing there, says the other one

const P_FALL = 4;
const P_WATER = 3;
const P_TRICK = 2;
const P_CHAT = 1;

const REACT_DELAY = 1.5; // s after a crash before someone comments
const OUCH_WINDOW = 0.5; // s an ouch may wait for a free moment; later than that it is dropped
const QUIET = { [P_FALL]: 0.3, [P_WATER]: 0.3, [P_TRICK]: 5, [P_DROP]: 2.5, [P_CHAT]: 7 }; // s of silence a spoken line needs after the last one
const AIR_MIN = 0.6; // s of air that counts as big
// per event: probability an occurrence is commented on, and s before that event may be said again
const P_HUP = 0.35;
const P_OTHER_BONK = 0.3;
const P_WHOO = 0.55;
const P_OTHER_AIR = 0.5;
const P_SELF_FALL = 0.45; // a fallen friend comments on it themselves...
const P_NOBODY = 0.2; // ... or nobody does
const P_NEAR = 0.4; // a friend whoops at the player's near miss ...
const NEAR_COOL = 40; // ... at most once in this many seconds (the whoo's own cooldown is shared too)
const COOLDOWN = { ranger: 20, karen: 12, hup: 5, otherBonk: 8, whoo: 5, otherAir: 10, passed: 30, chase: 25, slowpoke: 40, pushback: 10, start: 0, ouch: 0, selfFall: 0, otherFall: 0, otherWater: 0, dropWait: 3.5, dropGo: 4, dropCheer: 15, catchphrase: 90, rutsong: 600, pileHit: 0, pileHurt: 0, pileLook: 8, bartFall: 0, bartSelf: 0, bartPush: 10, tripField: 0, tripColor: 0, tripHuge: 0, tripAnimals: 0, tripOut: 0, ringSee: 0, ringGone: 0 };

// --- the taunt (docs/features/taunt.md; the owner: "L1 on the controller should give them a verbal taunt and then they will
// ride more aggressively and it will feel more like a race. Press it again to verbally move back to a friendly pattern.").
// main.js raises { type: 'taunt', on } on each toggle: the PLAYER's character says tauntOn (to race) or tauntOff (back to
// friendly), then each friend on the ride answers once (tauntOnReply / tauntOffReply), TAUNT_REPLY s apart, one speaker at a
// time. Not in EVENTS: each is said only by a character whose bank has the line (the text is TAUNT_LINES in tools/voices.mjs,
// recorded 2026-12-03); a bank without them queues nothing at all (no subtitle, no conversation cut off).
export const TAUNT_EVENTS = ['tauntOn', 'tauntOff', 'tauntOnReply', 'tauntOffReply'];

// --- steep faces (docs/features/tail-drag.md; the owner: "The riders should be saying something about that as well on these
// steeps. Most of my falls are going down these and also the most satisfying moments of riding one out."). main.js raises
// { type: 'steep', phase, who: 'player' } from physics.js onTail: 'dropin' (a face begins and the tail is not dragging yet:
// the player's own rider shouts steepCommit), 'scrape' (the player's tail started dragging on a face: a friend calls it,
// steepScrape), 'clear' (rode a face out to the bottom without a fall: a friend cheers, steepClear); and a fall with cause
// 'tail' is a friend's steepFall instead of the ordinary otherFall (which it falls back to).
// The commit line (the owner, 2026-12-03: "ANd the commit line is someone yelling it as you start the downhill or
// commenting after your fall that you didn't commit, so before is ok and after a fall is over and a bit of a delay is ok as
// well"): steepCommit only at the drop-in, never while the tail drags (main.js chatState.scraping; a scrape event drops a
// shout still waiting) nor while down; the old mid-face 'commit' phase says nothing. A tail fall's steepFall ("Gotta
// commit!") is held until the player is up again (chatState.crashed false), then said STEEP_AFTER s later by a friend near
// enough, never during the fall (no ordinary line then either: one remark a fall); a new fall or ride drops it. Not in EVENTS:
// each is said only by a character whose bank has the line. The text is STEEP_LINES in tools/voices.mjs, recorded 2026-12-03
// for all nine (Gent fewer); a bank without them queues nothing (no subtitle, no conversation cut off) and a 'tail' fall gets
// the ordinary line.
export const STEEP_EVENTS = ['steepScrape', 'steepCommit', 'steepClear', 'steepFall'];
const STEEP = { scrape: [0.3, 2.5], dropin: [0.1, 1.5], clear: [0.5, 3] }; // s after the event that the line may start, and until
Object.assign(COOLDOWN, { steepScrape: 20, steepCommit: 20, steepClear: 25, steepFall: 0 });
const STEEP_AFTER = 2; // s after the player is up again (the fall over) that a friend's steepFall is due ...
const STEEP_AFTER_WAIT = 2.5; // ... and how long it may wait its turn after that
const P_TAUNT = 1.2; // above the chat (it cuts a conversation off), under a steep drop's talk and everything else
const TAUNT_REPLY = [0.6, 1.4]; // s after the toggle that the first and the second friend's answers are due (each waits its turn)
QUIET[P_TAUNT] = 0.3;
Object.assign(COOLDOWN, { tauntOn: 0, tauntOff: 0, tauntOnReply: 0, tauntOffReply: 0 });

export class Chatter {
  /**
   * @param bank { character: { event: [{ t, d, text }] } }: the lines that can be played now
   *   (audio.js adds a character once its sprite has decoded). Gaps mean "no line".
   */
  constructor(bank = {}, seed = 1) {
    this.bank = bank;
    this.rng = makeRng(seed);
    this.now = 0;
    this.busyUntil = 0; // nobody starts before this
    this.quietFrom = -Infinity; // when the last spoken line ended
    this.queue = [];
    this.last = new Map(); // character:event -> last variant
    this.said = new Map(); // event -> time last said (cooldowns)
    this.ctx = null;
    this.crng = makeRng((seed ^ 0x5eed) >>> 0 || 1); // the catch phrase's own draws (the other sequences do not move)
    // conversations (CONVOS): their own draws too; the bag and the last one played outlive a ride
    this.vrng = makeRng((seed ^ 0xc0170) >>> 0 || 1);
    this.convoOn = true;
    this.convoForce = null; // a conversation to play CONVO.soon s in (setConvo)
    this.convoPlayed = new Set(); // played in this round (see _nextConvo)
    this.convoLast = -1;
    this.hotUntil = -Infinity; // something above the chat was raised: no conversation starts before this
    // Bart Miller lines (BART): their own draws; the last chance taken or not, and when one was last said
    this.brng = makeRng((seed ^ 0xba27) >>> 0 || 1);
    this.bartMode = null; // null: now and then; true: every chance (?bart=1); false: never (?bart=0)
    this.bartLast = false;
    this.bartAt = -Infinity;
    this.trng = makeRng((seed ^ 0x7219) >>> 0 || 1); // the mushroom trip's own draws (TRIP): none without s.trip
    this.grng = makeRng((seed ^ 0x3217) >>> 0 || 1); // the ring world's own draws (RING): none without s.ring
    this.firstDue = new Map(); // first lines waiting (FIRST_WAIT): key -> until
    this.missed = []; // first lines given up on (keys): main.js drains it
    // characters who have said their catch phrase this session (CATCH: once): outlives every ride (not in _newRide), and main.js
    // keeps it across a reload (sessionStorage 'tf-catch'); onCatch(character) tells main.js when one is said
    this.catchHeard = new Set();
    this.onCatch = null;
    this._newRide();
  }

  _newRide() {
    this.rideTime = 0; // s of riding this ride (not menu, not paused)
    this.moved = false; // the player has got going this ride
    this.catch = new Map(); // 'who:character' -> { due } (s of rideTime)
    this.rutArmed = true; // the rut song may be sung (once per rut section: re-armed after RUT.rearm s out of the ruts)
    this.rutOut = 0; // s since the wheel was last in ruts
    this.songUntil = 0; // the rut song is being sung until this time
    this.songCut = false; // a fall cut it (or a conversation's line) off: main.js stops the sound and clears this
    this.pushbackArmed = true; // the friends mind the pushback once a ride, never again (the owner: "only getting one push back comment from any friend per ride")
    this.steepAfter = null; // a tail fall's steepFall, held until the player is up: { upAt: s or null }
    this.convo = null; // the conversation being played: { id, turn }
    this.convoUntil = 0; // its line being spoken ends at this time
    this.convoDue = this.convoForce != null ? CONVO.soon : this._range(CONVO.first); // s of rideTime
    this.tripSt = { phase: 'out' }; // the mushroom trip (TRIP): its phase and what was said on this one
    this.ringSt = {}; // the ring world (RING): what was said on this visit
  }
  _range([a, b]) {
    return a + (b - a) * this.vrng();
  }

  /**
   * The `?convo=` switch (main.js): '0' no conversations; '1'.. that conversation (1-based) CONVO.soon s into the
   * ride, then the usual cycle. `salt` (optional) reseeds their draws, so each visit starts on another one.
   */
  setConvo(mode, salt) {
    if (salt != null) this.vrng = makeRng(salt >>> 0 || 1);
    const n = Math.floor(+mode);
    this.convoOn = !(mode === '0' || mode === 0 || mode === 'off');
    this.convoForce = this.convoOn && n >= 1 && n <= CONVOS.length ? n - 1 : null;
    this.convoDue = this.convoForce != null ? CONVO.soon : this._range(CONVO.first);
  }

  /** Reseed the catch phrase's own draws (main.js passes the clock), so its moment differs each visit; tests leave it on the fixed seed. */
  reseedCatch(salt) {
    this.crng = makeRng((salt ^ 0x5eed) >>> 0 || 1);
  }

  /** The `?bart=` switch (main.js): '1' every nosedive and pushback reaction is a Bart Miller one, '0' none, else now and then. */
  setBart(mode) {
    this.bartMode = mode === '1' || mode === 1 || mode === true ? true : mode === '0' || mode === 0 || mode === false ? false : null;
  }

  /** A nosedive or pushback reaction: a Bart Miller one this time? (BART: about one in four, never twice running, not within BART.cool s.) */
  _bart(p) {
    if (this.bartMode != null) return this.bartMode;
    const x = this.brng();
    const yes = !this.bartLast && this.now - this.bartAt >= BART.cool && x < p;
    this.bartLast = yes;
    return yes;
  }

  /**
   * Something happened. `who` is 'player' or a friend slot (0, 1).
   *   { type: 'crash', who, cause, into }  (into: cause 'pileup', who they ran into)  { type: 'bonk', who }  { type: 'air', who, airTime }
   *   { type: 'passed', who }  { type: 'chase', who }  { type: 'pushback' }  { type: 'start' }
   *   { type: 'dropWait', who }  a friend has pulled up at the lip of a steep drop
   *   { type: 'dropGo', who }    that friend rolls in at last, alone
   *   { type: 'dropCheer' }      the player dropped in while friends stood looking at it
   *   { type: 'nearMiss', who }  the player shaved past a trunk or a boulder (a friend's own 'whoo', sometimes)
   */
  event(ev) {
    const r = this.rng;
    const t = this.now;
    switch (ev.type) {
      case 'crash': {
        if (ev.who === 'player') {
          // a fall cuts the rut song off (the ouch must not wait behind a 9 s line); main.js stops the sound
          if (this.now < this.songUntil) {
            this.songUntil = 0;
            this.busyUntil = this.now;
            this.quietFrom = -Infinity;
            this.songCut = true;
          }
        }
        const water = ev.cause === 'water';
        const prio = water ? P_WATER : P_FALL;
        this._drop(P_TRICK + 1); // whatever trick was about to be cheered no longer happened
        this._add({ at: t, until: t + OUCH_WINDOW, prio, speaker: ev.who, event: 'ouch' });
        if (ev.who === 'player') this.steepAfter = null; // (a new fall, a pile-up too: the last one's remark is moot)
        if (ev.cause === 'pileup' && ev.into != null && ev.into !== ev.who) {
          this._pileup(ev, prio);
          break;
        }
        // a nosedive: now and then a Bart Miller line instead of the ordinary one (BART; the ordinary one is the `alt`)
        const bart = ev.cause === 'nosedive' && this._bart(BART.p);
        // (a tail drag's fall on a steep face: steepFall, or the ordinary line for a friend who has not recorded it)
        // (said once the fall is over, below in update(): STEEP_AFTER; a friend who has not recorded it: the ordinary line now)
        const steep = ev.cause === 'tail' && !ev.slam && ev.who === 'player' && this._has('friend', 'steepFall'); // (ev.slam: turned in a quick stop's slam, not a steep face: the ordinary line)
        const other = (about) => ({ at: t + REACT_DELAY, until: t + REACT_DELAY + 3, prio, speaker: 'friend', event: water ? 'otherWater' : bart ? 'bartFall' : 'otherFall', alt: bart ? 'otherFall' : undefined, about });
        if (steep) this.steepAfter = { upAt: null };
        else if (ev.who === 'player') this._add(other('player'));
        else {
          const x = r();
          if (x < P_SELF_FALL) this._add({ at: t + REACT_DELAY, until: t + REACT_DELAY + 3, prio, speaker: ev.who, event: bart ? 'bartSelf' : 'selfFall', alt: bart ? 'selfFall' : undefined });
          else if (x < 1 - P_NOBODY) this._add(other(ev.who));
        }
        break;
      }
      case 'bonk':
        if (r() < P_HUP) this._add({ at: t, until: t + 0.4, prio: P_TRICK, speaker: ev.who, event: 'hup' });
        if (r() < P_OTHER_BONK) this._add({ at: t + 0.6, until: t + 2, prio: P_TRICK, speaker: 'friend', event: 'otherBonk', about: ev.who });
        break;
      case 'air':
        if (!(ev.airTime >= AIR_MIN)) break;
        if (r() < P_WHOO) this._add({ at: t, until: t + 0.5, prio: P_TRICK, speaker: ev.who, event: 'whoo' });
        if (r() < P_OTHER_AIR) this._add({ at: t + 0.5, until: t + 2.5, prio: P_TRICK, speaker: 'friend', event: 'otherAir', about: ev.who });
        break;
      case 'nearMiss':
        // { type: 'nearMiss', who: 'player' } (physics.js onNearMiss): a friend's own hoot (their 'whoo'), now and then,
        // and only in a quiet moment (like chat): it is a cheer, it must not crowd the grit
        if (this.now - (this.said.get('nearMiss') ?? -Infinity) < NEAR_COOL || r() >= P_NEAR) break;
        this._add({ at: t + 0.3, until: t + 1.5, prio: P_TRICK, speaker: 'friend', event: 'whoo', about: ev.who, quiet: true, tag: 'nearMiss' });
        break;
      case 'passed':
      case 'chase':
      case 'slowpoke': // a friend pulled over a long way ahead, and the player has just arrived
        this._add({ at: t, until: t + 3, prio: P_CHAT, speaker: ev.who, event: ev.type });
        break;
      case 'pushback': {
        if (!this.pushbackArmed) break;
        const bart = this._bart(BART.pPush); // (now and then a Bart Miller warning: BART)
        this._add({ at: t, until: t + 3, prio: P_CHAT, speaker: 'friend', event: bart ? 'bartPush' : 'pushback', alt: bart ? 'pushback' : undefined, about: 'player' });
        break;
      }
      case 'shout':
        // { type: 'shout', event: 'ranger' | 'karen', variant, text, label, from: {x, z}, dist: m or () => m from the player }
        if (!STRANGER_EVENTS.includes(ev.event)) break;
        // (a ranger's or a Karen's shout is never left out: the owner, "The rangers should always speak. i would rather have less of them if we need than have them be quiet. Same with Karins.": no QUIET gap, no cooldown, it waits up to SHOUT_WAIT s for a free moment)
        this._add({ at: t, until: t + (ev.first ? FIRST_WAIT : SHOUT_WAIT), always: true, prio: P_TRICK, speaker: 'stranger', event: ev.event, variant: ev.variant | 0, text: ev.text || '', label: ev.label || '', from: ev.from || null, dist: ev.dist, first: ev.first ? ev.event : undefined });
        if (ev.first) this.firstDue.set(ev.event, t + FIRST_WAIT);
        break;
      case 'greet':
        // { type: 'greet', kind, voice, mode, variant, text, label, from, dist }: the first passer-by of its kind this ride
        // (passersby.js cue with `first`), which waits its turn where any other greeting is dropped (see greet)
        // (quiet: it never cuts a conversation off, as greet() never did; it waits, and is handed back if the talk outlasts FIRST_WAIT)
        this._add({ at: t, until: t + FIRST_WAIT, prio: P_TRICK, quiet: true, speaker: 'passer', event: 'greet', g: ev, label: ev.label || '', from: ev.from || null, dist: ev.dist, first: ev.kind });
        this.firstDue.set(ev.kind, t + FIRST_WAIT);
        break;
      case 'dropWait':
        // said as they stop, and once more (the other variant) if they are still standing there
        this._add({ at: t + 0.5, until: t + 3.5, prio: P_DROP, speaker: ev.who, event: 'dropWait', again: DROP_AGAIN });
        break;
      case 'dropGo':
        this._add({ at: t, until: t + 1.5, prio: P_DROP, speaker: ev.who, event: 'dropGo' });
        break;
      case 'dropCheer':
        this.queue = this.queue.filter((q) => q.event !== 'dropWait'); // nobody is wondering any more
        this._add({ at: t + 0.7, until: t + 3.2, prio: P_DROP, speaker: 'friend', event: 'dropCheer', about: 'player' });
        break;
      case 'taunt':
        this._taunt(!!ev.on);
        break;
      case 'steep': {
        // (STEEP_EVENTS: only queued when somebody on this ride has the line, so unrecorded they change nothing)
        // ('commit', a scrape cleared mid-face, is no longer raised and says nothing: the commit line is the drop-in's)
        const event = { dropin: 'steepCommit', scrape: 'steepScrape', clear: 'steepClear' }[ev.phase];
        const when = STEEP[ev.phase];
        if (!event) break;
        if (event === 'steepScrape') this.queue = this.queue.filter((q) => q.event !== 'steepCommit'); // (never during the scrape)
        const own = event === 'steepCommit' && this._has('player', event);
        const speaker = own ? 'player' : 'friend';
        if (!own && !this._has('friend', event)) break;
        this._add({ at: t + when[0], until: t + when[1], prio: P_DROP, speaker, event, about: own ? undefined : 'player' }); // (a steep's talk, like a steep drop's: P_DROP)
        break;
      }
      case 'start':
        this._newRide();
        // late enough for the sprite to have decoded after the Ride tap
        this._add({ at: t + 2.5, until: t + 8, prio: P_CHAT, speaker: 'friend', event: 'start' });
        break;
    }
  }

  /**
   * Advance by dt seconds of game time and return the line to play now, or null.
   * @param s { riding, player: character id, friends: [id or ''] per slot, dist: [m] per slot, down: [bool] per slot,
   *   ponder: [bool] per slot (standing at the lip of a steep drop; optional),
   *   speed: the player's m/s, crashed: the player is down, gap: [m ahead of the player along the trail] per slot
   *   (the last three for the catch phrase; optional), inRut: the player's wheel is in ruts (the rut song; optional),
   *   scraping: the player's tail is dragging on a face (no commit shout then; optional) }
   * @returns { character, event, variant, who, t, d, text } or null
   */
  update(dt, s) {
    this.now += dt;
    this.ctx = s;
    for (const [key, until] of this.firstDue) if (this.now > until) {
      this.firstDue.delete(key);
      this.missed.push(key);
    }
    if (!s.riding) {
      this.queue.length = 0;
      this.steepAfter = null;
      if (this.convo) this._convoEnd(false);
      return null;
    }
    const now = this.now;
    this.rideTime += dt;
    this._catchphrase(s);
    this._rutsong(s, dt);
    this._steepAfter(s);
    this._trip(s);
    this._ring(s);
    this.queue = this.queue.filter((q) => q.until >= now);
    const turn = this._convo(s);
    if (turn || this.convo) return turn; // (while a conversation runs, nothing else is said)
    if (now < this.busyUntil) return null;
    for (let i = 0; i < this.queue.length; i++) {
      const q = this.queue[i];
      if (q.at > now) continue;
      const verbal = !NONVERBAL.has(q.event);
      if ((verbal || q.quiet) && !q.first && !q.always && now - this.quietFrom < QUIET[q.prio]) continue;
      if (!q.first && !q.always && now - (this.said.get(q.event) ?? -Infinity) < COOLDOWN[q.event]) {
        this.queue.splice(i--, 1);
        continue;
      }
      const pick = (event) => (q.speaker === 'stranger' ? (strangerNear(q) ? 'stranger' : null) : q.speaker === 'passer' ? (strangerNear(q) && this._greetLine(q.g) ? 'passer' : null) : q.speaker === 'friend' ? this._pickFriend(q, event) : this._can(q.speaker, event) ? q.speaker : null);
      let event = q.event;
      let who = pick(event);
      // (a line its speaker has no recording of, a pile-up's: the older line instead, if it has one; `alt`)
      if (who == null && q.alt && now - (this.said.get(q.alt) ?? -Infinity) >= COOLDOWN[q.alt]) who = pick((event = q.alt));
      if (who == null || (event === 'catchphrase' && this.catchHeard.has(this._character(who)))) {
        this.queue.splice(i--, 1); // (a catch phrase already said this session: never again, CATCH)
        continue;
      }
      this.queue.splice(i, 1);
      if (q.first) this.firstDue.delete(q.first);
      if (who === 'stranger') return this._stranger(q, now);
      if (who === 'passer') return { ...this._greetPlay(q.g), label: q.label, from: q.from };
      const character = this._character(who);
      const list = this.bank[character][event];
      const variant = this._variant(character, event, list.length);
      const line = list[variant];
      const d = Math.max(0.2, +line.d || 1);
      this.said.set(event, now);
      if (q.tag) this.said.set(q.tag, now);
      if (q.event === 'pushback' || q.event === 'bartPush') this.pushbackArmed = false;
      if (BART_EVENTS.includes(event)) this.bartAt = now;
      if (q.event === 'rutsong') {
        this.rutArmed = false;
        this.songUntil = now + d;
      }
      this.busyUntil = now + d + 0.25;
      if (verbal) this.quietFrom = now + d;
      if (q.again) this._add({ ...q, at: now + d + q.again, until: now + d + q.again + 2.5, again: 0 });
      if (q.event === 'catchphrase') {
        const st = this.catch.get(who + ':' + character);
        if (st) {
          st.due = Infinity; // once only (CATCH): never again this session
          st.said = true;
        }
        this.catchHeard.add(character);
        if (this.onCatch) this.onCatch(character);
      }
      return { character, event, variant, who, t: +line.t || 0, d, text: verbal ? line.text || '' : '' };
    }
    return null;
  }

  /** The mushroom trip's lines (TRIP above): one of each on its edge, once a trip, from the phase main.js passes as s.trip. */
  _trip(s) {
    const ph = s.trip || 'out';
    const st = this.tripSt;
    const range = ([a, b]) => this.now + a + (b - a) * this.trng();
    const say = (event, at) => this._has('friend', event) && this._add({ at, until: at + TRIP.wait, prio: P_CHAT, speaker: 'friend', event });
    // the field: once it is whole around the player (s.tripThick, tripplan.js fieldAlong), not at its first few mushrooms
    if (ph === 'field' && !st.field && s.tripThick >= TRIP.thick) say('tripField', range(TRIP.field)), (st.field = true);
    if (ph === st.phase) {
      // in the grove: the animals running along, unless a trip conversation was had here (one or the other)
      if (ph === 'grove' && st.animalsAt != null && this.now >= st.animalsAt) {
        st.animalsAt = null;
        if (!st.convoHad) say('tripAnimals', this.now), (st.convoHad = true);
      }
      return;
    }
    const was = st.phase;
    st.phase = ph;
    if (ph === 'out') {
      // the field behind, the world back to normal: the way out (only after a trip's giants)
      if (TRIP_PHASES.includes(was) || was === 'tail') if (st.huge && !st.out) say('tripOut', range(TRIP.out));
      this.tripSt = { phase: 'out' }; // (the next trip is a new one)
      return;
    }
    if (ph === 'band' && !st.color) say('tripColor', range(TRIP.color)), (st.color = true);
    else if (ph === 'grove' && !st.huge) {
      st.huge = true;
      const at = range(TRIP.huge);
      // (solo, or no friend with the line: the player's own rider says it, the one trip line a solo ride hears)
      if (this._has('friend', 'tripHuge')) say('tripHuge', at);
      else if (this._has('player', 'tripHuge')) this._add({ at, until: at + TRIP.wait, prio: P_CHAT, speaker: 'player', event: 'tripHuge' });
      st.convoAt = range(TRIP.convo);
      // (a trip conversation this ride can have: the animals line only if it has not started by then, TRIP.fallback s on)
      const zoned = Object.keys(CONVO_ZONE).some((i) => this._convoHave(s, +i));
      st.animalsAt = zoned ? st.convoAt + TRIP.fallback : range(TRIP.animals);
    }
  }

  /** The ring world's lines (RING above): first sight and gone, once a visit, from what main.js passes as s.ring. */
  _ring(s) {
    const st = this.ringSt;
    if (!s.ring) {
      if (st.seen) this.ringSt = {}; // (the place is behind: the next visit is a new one)
      return;
    }
    const range = ([a, b]) => this.now + a + (b - a) * this.grng();
    const whose = (event) => (this._has('friend', event) ? 'friend' : this._has('player', event) ? 'player' : null);
    const say = (event, at) => whose(event) && this._add({ at, until: at + RING.wait, prio: P_CHAT, speaker: whose(event), event });
    // (a ride may start with it right there, before its voices have loaded: first sight waits for them)
    if (s.ring === 'there' && !st.seen && !s.crashed && whose('ringSee')) {
      st.seen = true;
      say('ringSee', range(RING.see));
      Object.assign(st, { zone: 'ring', talkAt: range(RING.talk) });
    } else if (s.ring === 'gone' && st.seen && !st.gone && !s.crashed) {
      st.gone = true;
      const at = range(RING.gone);
      Object.assign(st, { zone: 'ringGone', talkAt: at });
      st.lineAt = Object.keys(CONVO_ZONE).some((i) => CONVO_ZONE[i] === 'ringGone' && this._convoHave(s, +i)) ? at + RING.fallback : at;
    }
    if (st.lineAt != null && this.now >= st.lineAt) {
      st.lineAt = null;
      if (st.zone) say('ringGone', this.now); // (else the conversation was had: one or the other)
      st.zone = null;
    }
  }

  /** A tail fall's remark (STEEP_AFTER): queued STEEP_AFTER s after the player is up again, by a friend, about the player. */
  _steepAfter(s) {
    const p = this.steepAfter;
    if (!p) return;
    // (no conversation starts while it is pending: it would be cut off one line in)
    this.hotUntil = Math.max(this.hotUntil, this.now + STEEP_AFTER + STEEP_AFTER_WAIT);
    if (s.crashed) p.upAt = null;
    else if (p.upAt == null) p.upAt = this.now;
    else if (this.now - p.upAt >= STEEP_AFTER && !s.scraping) { // (back on a face and dragging again: it waits)
      this.steepAfter = null;
      const at = this.now;
      this._add({ at, until: at + STEEP_AFTER_WAIT, prio: P_DROP, speaker: 'friend', event: 'steepFall', alt: 'otherFall', about: 'player' });
    }
  }

  /**
   * A taunt (TAUNT_EVENTS above): the player's line, then each friend's answer. A new toggle replaces any taunt lines still
   * waiting. Only lines that are in the bank are queued, and nothing random is drawn: with no recording in the bank a toggle changes nothing here.
   */
  _taunt(on) {
    const s = this.ctx;
    if (!s) return;
    if (this.queue.some((q) => TAUNT_EVENTS.includes(q.event))) this.queue = this.queue.filter((q) => !TAUNT_EVENTS.includes(q.event));
    const has = (c, e) => !!(c && this.bank[c] && Array.isArray(this.bank[c][e]) && this.bank[c][e].length);
    const mine = on ? 'tauntOn' : 'tauntOff';
    const reply = on ? 'tauntOnReply' : 'tauntOffReply';
    const t = this.now;
    if (has(s.player, mine)) this._add({ at: t, until: t + 1.5, prio: P_TAUNT, speaker: 'player', event: mine });
    let k = 0;
    (s.friends || []).forEach((c, i) => {
      if (!has(c, reply)) return;
      const at = t + TAUNT_REPLY[Math.min(k++, TAUNT_REPLY.length - 1)];
      this._add({ at, until: at + 6, prio: P_TAUNT, speaker: i, event: reply });
    });
  }

  /** A pile-up's lines (PILEUP_EVENTS above): `ev.who` rode into `ev.into`, who was down (`ev.bump`: who was up). */
  _pileup(ev, prio) {
    const at = this.now + REACT_DELAY;
    const two = this.rng() < P_PILE_TWO;
    if (ev.struck) return; // (riders collide, knocked down by `into` who rode in: its own crash event has the words; this one only its ouch)
    if (ev.bump) {
      // riders collide (pileup.js collide): `into` was UP, so never pileHurt ("I was already down"). A friend who rode in
      // says pileHit; the player who rode in gets a friend's ordinary comment on a fall (otherFall: pileLook's are of two down)
      if (ev.who !== 'player') this._add({ at, until: at + 3, prio, speaker: ev.who, event: 'pileHit', alt: 'selfFall' });
      else this._add({ at, until: at + 4, prio, speaker: 'friend', event: 'otherFall', about: 'player' });
      return;
    }
    if (ev.who !== 'player') {
      this._add({ at, until: at + 3, prio, speaker: ev.who, event: 'pileHit', alt: 'selfFall' });
      if (!two) return;
      if (ev.into !== 'player') this._add({ at: at + 0.4, until: at + 5, prio, speaker: ev.into, event: 'pileHurt' });
      else this._add({ at: at + 0.4, until: at + 5, prio, speaker: 'friend', event: 'pileLook', about: ev.who, not: [ev.who] });
    } else {
      this._add({ at, until: at + 3, prio, speaker: ev.into, event: 'pileHurt' });
      this._add({ at: at + 0.4, until: at + 5, prio, speaker: 'friend', event: two ? 'pileLook' : 'otherFall', about: ev.into, not: [ev.into], alt: two ? 'otherFall' : undefined });
    }
  }

  /** Every speaker of conversation `id` is on this ride (the player or a friend, any seat). */
  _convoCast(s, id) {
    const friends = s.friends || [];
    return CONVO_CAST[id].every((c) => c === s.player || friends.includes(c));
  }

  /** Conversation `id` can be had on this ride: its cast is here and every one of its turns is in the bank, word for word. */
  _convoHave(s, id) {
    if (!this._convoCast(s, id)) return false;
    const turns = CONVOS[id];
    for (let k = 0; k < turns.length; k++) {
      const list = this.bank[turns[k][0]] && this.bank[turns[k][0]].convo;
      const line = Array.isArray(list) && list[CONVO_LINE[id][k]];
      if (!line || (line.text != null && line.text !== turns[k][1])) return false;
    }
    return true;
  }

  /** ... and now: the player is up, and the friends in its cast are up, not at a drop and (to start one) within `reach` m. */
  _convoOk(s, id, reach = Infinity) {
    if (s.crashed || !this._convoHave(s, id)) return false;
    const friends = s.friends || [];
    for (const c of CONVO_CAST[id]) {
      if (c === s.player) continue;
      const i = friends.indexOf(c);
      if (!((s.dist && s.dist[i]) <= reach || reach === Infinity) || (s.down && s.down[i]) || (s.ponder && s.ponder[i])) return false;
    }
    return true;
  }

  /**
   * The next conversation, or null (none can start now): one of those this ride can have that was not played in this
   * round, at random among the ones whose cast is together now; when all were played the round starts again. Never
   * the same one twice running (with only one to be had, it is not said again).
   */
  _nextConvo(s, zone = null) {
    const have = CONVOS.map((_, i) => i).filter((i) => (CONVO_ZONE[i] || null) === zone && this._convoHave(s, i));
    let left = have.filter((i) => !this.convoPlayed.has(i));
    if (!left.length) {
      for (const i of have) this.convoPlayed.delete(i);
      left = have;
    }
    const now = left.filter((i) => i !== this.convoLast && this._convoOk(s, i, CONVO.near));
    if (!now.length) return null;
    return now[Math.floor(this.vrng() * now.length) % now.length];
  }

  /** Conversations (see CONVOS): start one when it is due and the moment is right, or say the next turn of the one running. */
  _convo(s) {
    const now = this.now;
    const high = this.queue.some((q) => q.prio > P_CHAT && !q.quiet);
    if (this.convo) {
      // a line above the chat that will really be said cuts it off; somebody in it is down or stands at a drop, or it
      // was switched off: the turn being said is the last
      const cut = high && this.queue.some((q) => q.prio > P_CHAT && !q.quiet && this._willSay(q));
      if (cut || !this.convoOn || !this._convoOk(s, this.convo.id)) {
        this._convoEnd(cut);
        return null;
      }
      return now < this.busyUntil ? null : this._turn(s);
    }
    // (the mushroom trip: no ordinary conversation inside it; in its grove, once, one of the zoned ones: CONVO_ZONE)
    const st = this.tripSt;
    const inTrip = TRIP_PHASES.includes(s.trip);
    const tripDue = s.trip === 'grove' && !st.convoHad && st.convoAt != null && now >= st.convoAt;
    // (the ring world: its own, once with it there and once with it gone, whatever else is due)
    const rs = this.ringSt;
    const ringDue = rs.zone && s.ring === (rs.zone === 'ring' ? 'there' : 'gone') && now >= rs.talkAt && now < rs.talkAt + RING.open ? rs.zone : null;
    if (!this.convoOn || (ringDue ? false : inTrip ? !tripDue && !(s.trip === 'grove' && this.convoForce != null && CONVO_ZONE[this.convoForce]) : this.rideTime < this.convoDue) || high || now < this.hotUntil || now < this.busyUntil || s.crashed) return null;
    let forced = this.convoForce;
    const here = { trip: s.trip === 'grove', ring: s.ring === 'there', ringGone: s.ring === 'gone' };
    if (forced != null && (CONVO_ZONE[forced] ? !here[CONVO_ZONE[forced]] : here.trip)) return null; // (a zoned one waits for its zone; an ordinary one for the way out of it)
    if (forced != null && !this._convoCast(s, forced)) {
      // (?convo=N for riders who are not here: forget it, the usual cycle)
      this.convoForce = forced = null;
      this.convoDue = Math.max(this.rideTime, this._range(CONVO.first));
      return null;
    }
    // (a forced one, for trying it, only waits for whoever is talking; the others wait for chat's quiet, behind any chat line)
    if (forced == null && (this.queue.length || now - this.quietFrom < QUIET[P_CHAT])) return null;
    const id = forced == null ? this._nextConvo(s, ringDue || (inTrip ? 'trip' : null)) : this._convoOk(s, forced, CONVO.near) ? forced : null;
    if (id == null) return null;
    if (CONVO_ZONE[id] === 'trip') st.convoHad = true;
    else if (CONVO_ZONE[id]) rs.zone = null;
    this.convoForce = null;
    this.convoPlayed.add(id);
    this.convoLast = id;
    this.convo = { id, turn: 0 };
    this.queue.length = 0;
    return this._turn(s);
  }

  _turn(s) {
    const c = this.convo;
    const turns = CONVOS[c.id];
    const [character, text] = turns[c.turn];
    const variant = CONVO_LINE[c.id][c.turn];
    const line = this.bank[character].convo[variant];
    const d = Math.max(0.2, +line.d || 1);
    const out = { character, event: 'convo', variant, who: s.player === character ? 'player' : s.friends.indexOf(character), t: +line.t || 0, d, text, convo: c.id, turn: c.turn };
    this.convoUntil = this.now + d;
    this.busyUntil = this.now + d + CONVO.gap;
    this.quietFrom = this.now + d;
    if (++c.turn >= turns.length) this._convoEnd(false);
    return out;
  }

  /** The conversation is over (or abandoned). `cut`: the line being spoken stops now (main.js reads `songCut`). */
  _convoEnd(cut) {
    if (this.convo) this.convoDue = this.rideTime + this._range(CONVO.again);
    this.convo = null;
    if (cut && this.now < this.convoUntil) {
      this.convoUntil = 0;
      this.busyUntil = this.now;
      this.quietFrom = -Infinity; // (what cut it off is said now)
      this.songCut = true;
    }
  }

  /** Rootbeer, the player, is in a rut section's grooves and has not sung there yet: queue the song (see RUT). */
  _rutsong(s, dt) {
    if (s.inRut) this.rutOut = 0;
    else {
      this.rutOut += dt;
      if (this.rutOut > RUT.rearm) this.rutArmed = true;
    }
    const ring = this.ringSt;
    if (s.ring && ring.seen && !(ring.gone && !ring.zone)) return; // (the wood it goes in has ruts: the song waits until that is talked about)
    const c = s.player;
    const has = !!(c && this.bank[c] && Array.isArray(this.bank[c].rutsong) && this.bank[c].rutsong.length);
    if (!has || !s.inRut || !this.rutArmed || s.crashed || this.queue.some((q) => q.event === 'rutsong')) return;
    this._add({ at: this.now, until: this.now + RUT.wait, prio: P_CHAT, speaker: 'player', event: 'rutsong' });
  }

  /** Schedule the catch phrase for whoever on this ride has one (see CATCH). */
  _catchphrase(s) {
    const T = this.rideTime;
    const has = (c) => !!(c && !this.catchHeard.has(c) && this.bank[c] && Array.isArray(this.bank[c].catchphrase) && this.bank[c].catchphrase.length);
    const range = ([a, b]) => a + (b - a) * this.crng();
    const due = (who, st) => {
      if (T < st.due) return;
      st.due = T + CATCH.retry; // (put back to its long wait once it is said)
      this._add({ at: this.now, until: this.now + CATCH.wait, prio: P_CHAT, speaker: who, event: 'catchphrase' });
    };
    if (has(s.player)) {
      const key = 'player:' + s.player;
      if (!this.catch.has(key)) this.catch.set(key, { due: Infinity });
      const st = this.catch.get(key);
      if (!this.moved && (s.speed ?? 0) > CATCH.go && !s.crashed) {
        this.moved = true;
        st.due = T + range(CATCH.first);
      }
      due('player', st);
    }
    (s.friends || []).forEach((c, i) => {
      if (!has(c)) return;
      const key = i + ':' + c;
      if (!this.catch.has(key)) this.catch.set(key, { due: T + range(CATCH.friendFirst), behind: false, caught: false, said: false });
      const st = this.catch.get(key);
      const gap = s.gap ? s.gap[i] : NaN;
      if (gap < -2) st.behind = true;
      // first catching up with the player after being behind, before he has said it this ride: say it now
      // (afterwards he drops behind and catches up all the time: yielding, chasing; the long wait holds)
      else if (st.behind && !st.caught && !st.said && gap >= 0 && (s.dist && s.dist[i]) <= CATCH.catchUp) {
        st.caught = true;
        st.due = Math.min(st.due, T);
      }
      due(i, st);
    });
  }

  /** A stranger's line: their recording if there is one, or the text for a synthesised stand-in. */
  _stranger(q, now) {
    const id = STRANGER_VOICE[q.event];
    const rec = this.bank[id] && this.bank[id][q.event];
    const line = Array.isArray(rec) && rec.length ? rec[q.variant % rec.length] : null;
    const d = line ? Math.max(0.2, +line.d || 1) : Math.min(3.2, 0.45 + 0.06 * q.text.length);
    this.said.set(q.event, now);
    this.busyUntil = now + d + 0.25;
    this.quietFrom = now + d;
    return { character: id, event: q.event, variant: q.variant, who: 'stranger', t: line ? +line.t || 0 : 0, d, text: q.text, label: q.label, from: q.from, synth: !line };
  }

  /**
   * A passer-by's greeting or hoot, which cannot wait its turn (they are gone in a second or two): its
   * recording, if `bank[voice][mode][variant]` is there with the same text and nobody is talking, and then
   * the speaker is busy for its length (the friends wait). Otherwise null: main.js plays the synthesised
   * cue as before. @param g { voice, mode, variant, text } (a passersby.js 'cue')
   */
  greet(g) {
    if (!this.ctx || !this.ctx.riding || this.now < this.busyUntil || !g.text) return null;
    if (!this._greetLine(g)) return null;
    return this._greetPlay(g);
  }
  /** The recording of greeting g (bank[voice][mode][variant], its text word for word), or null. */
  _greetLine(g) {
    const list = g && g.text && this.bank[g.voice] && this.bank[g.voice][g.mode];
    const line = Array.isArray(list) ? list[g.variant] : null;
    return line && line.text === g.text ? line : null;
  }
  _greetPlay(g) {
    const line = this._greetLine(g);
    const d = Math.max(0.2, +line.d || 1);
    this.busyUntil = this.now + d + 0.25;
    this.quietFrom = this.now + d;
    return { character: g.voice, event: g.mode, variant: g.variant, who: 'passer', t: +line.t || 0, d, text: line.text };
  }
  /**
   * Whether the first line of a FIRST_KINDS key can be heard as a recording: 'ranger' / 'karen' their shouts' voice,
   * a passer-by kind `voice` (the encounter's, PASSER_VOICE) has decoded. passersby.js asks this (its `voiced`).
   */
  hasVoice(key, voice) {
    const id = STRANGER_VOICE[key] || voice;
    const v = id && this.bank[id];
    if (!v) return false;
    return STRANGER_VOICE[key] ? Array.isArray(v[key]) && v[key].length > 0 : Object.keys(v).length > 0;
  }

  /**
   * Who may speak which line soon, for audio.js to decode ahead (Sound.prepare; voiceslice.js planLines): the
   * queued lines due within `look` s (their speaker, every friend who could say it, and its `alt`), most urgent
   * first, and the running conversation's next turn. Read only: it draws nothing and changes nothing, so what is
   * said and when is exactly as without it. @returns [{ character, event, variant? }]
   */
  upcoming(look = 1.5) {
    const s = this.ctx;
    const out = [];
    if (!s || !s.riding) return out;
    if (this.convo) {
      const c = this.convo;
      const turn = CONVOS[c.id] && CONVOS[c.id][c.turn];
      if (turn) out.push({ character: turn[0], event: 'convo', variant: CONVO_LINE[c.id][c.turn] });
      return out;
    }
    for (const q of this.queue) {
      if (q.at > this.now + look) continue;
      if (q.speaker === 'stranger') out.push({ character: STRANGER_VOICE[q.event], event: q.event, variant: q.variant | 0 });
      else if (q.speaker === 'passer') q.g && out.push({ character: q.g.voice, event: q.g.mode, variant: q.g.variant });
      else {
        const who = q.speaker === 'friend' ? (s.friends || []).map((_, i) => i).filter((i) => i !== q.about && !(q.not && q.not.includes(i))) : [q.speaker];
        for (const w of who) {
          const character = this._character(w);
          if (!character) continue;
          out.push({ character, event: q.event });
          if (q.alt) out.push({ character, event: q.alt });
        }
      }
    }
    return out;
  }

  /** The speaker is busy talking right now. */
  get speaking() {
    return this.now < this.busyUntil;
  }

  _add(item) {
    // something above the chat (a near miss's whoop, which waits for quiet, does not count): no conversation
    // starts on top of it, and one that is running is cut off (below: only by a line that will really be said)
    const hot = item.prio > P_CHAT && !item.quiet;
    if (hot) this.hotUntil = Math.max(this.hotUntil, item.until + CONVO.calm);
    // a higher priority waiting: this one would never get its turn
    if (this.queue.some((q) => q.prio > item.prio)) return;
    this._drop(item.prio);
    // only one of each event waits at a time
    if (this.queue.some((q) => q.event === item.event && q.speaker === item.speaker)) return;
    this.queue.push(item);
    this.queue.sort((a, b) => b.prio - a.prio || a.at - b.at);
    // (a line on its cooldown, or one nobody near can say, would cut the talk and then say nothing: _convo cuts for it if that changes)
    if (hot && (this.convo || this.now < this.convoUntil) && this._willSay(item)) this._convoEnd(true);
  }
  /**
   * Will queued line q really be said when its turn comes, as update() decides it: off its cooldown when due, and
   * somebody can say it (or its `alt`). Read only: draws nothing, so asking changes no decision. No ride yet: yes.
   */
  _willSay(q) {
    if (!this.ctx) return true;
    const at = Math.max(this.now, q.at);
    const cool = (e) => at - (this.said.get(e) ?? -Infinity) < COOLDOWN[e];
    if (!q.first && !q.always && cool(q.event)) return false;
    // the quiet it needs (QUIET) before its window closes: a cut mid-line makes that room (_convoEnd), a gap between turns does not
    if ((!NONVERBAL.has(q.event) || q.quiet) && !q.first && !q.always && this.now >= this.convoUntil && q.until - this.quietFrom < QUIET[q.prio]) return false;
    const can = (e) =>
      q.speaker === 'stranger' ? strangerNear(q) : q.speaker === 'passer' ? strangerNear(q) && !!this._greetLine(q.g) : q.speaker === 'friend' ? this._friendCan(q, e) : this._can(q.speaker, e);
    return can(q.event) || (!!q.alt && !cool(q.alt) && can(q.alt));
  }
  /** Some friend could comment on `q.about` (as _pickFriend, without drawing). */
  _friendCan(q, event) {
    const n = (this.ctx.friends || []).length;
    for (let i = 0; i < n; i++) if (i !== q.about && !(q.not && q.not.includes(i)) && this._can(i, event)) return true;
    return false;
  }
  _drop(below) {
    this.queue = this.queue.filter((q) => q.prio >= below);
  }

  _character(who) {
    const s = this.ctx;
    return who === 'player' ? s.player : (s.friends && s.friends[who]) || '';
  }

  /** Can `who` say `event` now: they exist, have the line, are near enough and, unless it is about their own fall, up. */
  _can(who, event) {
    const s = this.ctx;
    const character = this._character(who);
    const list = character && this.bank[character] && this.bank[character][event];
    if (!Array.isArray(list) || !list.length) return false;
    // the player's own character only makes noises, and says its catch phrase (not while down)
    if (who === 'player') return NONVERBAL.has(event) || ((event === 'catchphrase' || event === 'rutsong' || event === 'tauntOn' || event === 'tauntOff' || event === 'steepCommit' || event === 'tripHuge' || RING_EVENTS.includes(event)) && !s.crashed && !(event === 'steepCommit' && s.scraping));
    if (!((s.dist && s.dist[who]) <= HEAR_DIST)) return false;
    if (event === 'dropWait' && !(s.ponder && s.ponder[who])) return false; // only while still standing at the lip
    return event === 'ouch' || event === 'selfFall' || event === 'bartSelf' || event === 'pileHit' || event === 'pileHurt' || !(s.down && s.down[who]);
  }

  /** Does the bank hold `event` for `who` ('player', or 'friend': any friend on this ride)? Nothing known yet: no. */
  _has(who, event) {
    const s = this.ctx;
    if (!s) return false;
    const has = (c) => !!(c && this.bank[c] && Array.isArray(this.bank[c][event]) && this.bank[c][event].length);
    return who === 'player' ? has(s.player) : (s.friends || []).some(has);
  }

  /** A friend to comment on `q.about`: any who can, never the one it is about (nor one in `q.not`). */
  _pickFriend(q, event = q.event) {
    const n = (this.ctx.friends || []).length;
    const ok = [];
    for (let i = 0; i < n; i++) if (i !== q.about && !(q.not && q.not.includes(i)) && this._can(i, event)) ok.push(i);
    if (!ok.length) return null;
    return ok[Math.floor(this.rng() * ok.length) % ok.length];
  }

  _variant(character, event, n) {
    const key = character + ':' + event;
    const prev = this.last.get(key);
    let v = Math.floor(this.rng() * n) % n;
    if (n > 1 && v === prev) v = (v + 1 + Math.floor(this.rng() * (n - 1))) % n;
    this.last.set(key, v);
    return v;
  }
}

/** A stranger is heard only within HEAR_DIST of the player, measured when the line is due. */
function strangerNear(q) {
  const d = typeof q.dist === 'function' ? q.dist() : q.dist;
  return d <= HEAR_DIST;
}
