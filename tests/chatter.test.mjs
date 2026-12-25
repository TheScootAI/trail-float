// Who says what on the ride (src/chatter.js). The owner asked for comments when people fall and
// fun noises on a bonk, but the tyre on dirt is the sound they love: chatter has to stay sparse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CATCH, Chatter, STEEP_EVENTS, FIRST_WAIT, CONVO, CONVOS, CONVO_CAST, CONVO_SPEAKERS, CONVO_TRIO, CONVO_ZONE, EVENTS, HEAR_DIST, NONVERBAL, PASSER_VOICE, SIGNATURE_EVENTS, STRANGER_VOICE, convoLines, rideVoices } from '../src/chatter.js';
import { LINES, passerScript, SHOUTS } from '../src/world/passersby.js';
import { Sound } from '../src/audio.js';

const CHARS = ['michelle', 'trooper', 'gent', 'rootbeer', 'mannequin'];
/** Every character has every event, three variants each, `d` seconds long. */
function bank(d = 1.2) {
  const b = {};
  for (const c of CHARS) {
    b[c] = {};
    for (const e of EVENTS) b[c][e] = [0, 1, 2].map((v) => ({ t: v * 2, d: NONVERBAL.has(e) ? 0.4 : d, text: `${c} ${e} ${v}` }));
  }
  return b;
}
const riding = (over = {}) => ({ riding: true, player: 'michelle', friends: ['trooper', 'gent'], dist: [6, 9], down: [false, false], ...over });
const DT = 1 / 60;
/** Step `seconds`, collecting every line said, with the time it started. */
function run(ch, seconds, state = riding(), out = []) {
  for (let t = 0; t < seconds; t += DT) {
    const line = ch.update(DT, typeof state === 'function' ? state(ch.now) : state);
    if (line) out.push({ ...line, at: ch.now });
  }
  return out;
}

test('player crash: their own ouch at once, then a friend comments', () => {
  const ch = new Chatter(bank(), 3);
  ch.event({ type: 'crash', who: 'player', cause: 'rock' });
  const said = run(ch, 4);
  assert.equal(said[0].event, 'ouch');
  assert.equal(said[0].who, 'player');
  assert.equal(said[0].character, 'michelle');
  assert.equal(said[0].text, '', 'noises have no subtitle');
  assert.ok(said[0].at < 0.05);
  assert.equal(said[1].event, 'otherFall');
  assert.ok(said[1].who === 0 || said[1].who === 1);
  assert.ok(said[1].at > 1.4 && said[1].at < 1.7, `comment at ${said[1].at}`);
  assert.ok(said[1].text.startsWith(said[1].character + ' otherFall'));
  assert.equal(said.length, 2);
});

test('riding into water is commented on as water', () => {
  const ch = new Chatter(bank(), 5);
  ch.event({ type: 'crash', who: 'player', cause: 'water' });
  const said = run(ch, 4);
  assert.deepEqual(said.map((l) => l.event), ['ouch', 'otherWater']);
});

test("a friend's fall: their ouch, then they or the other friend (or nobody) comment, never the player", () => {
  const counts = { selfFall: 0, otherFall: 0, none: 0 };
  for (let seed = 1; seed < 200; seed++) {
    const ch = new Chatter(bank(), seed);
    ch.event({ type: 'crash', who: 0, cause: 'nosedive' });
    const said = run(ch, 5);
    assert.equal(said[0].event, 'ouch');
    assert.equal(said[0].who, 0);
    if (said.length === 1) counts.none++;
    else {
      assert.equal(said.length, 2);
      counts[said[1].event]++;
      if (said[1].event === 'selfFall') assert.equal(said[1].who, 0);
      else assert.equal(said[1].who, 1, 'the other friend comments, not the one who fell');
    }
  }
  assert.ok(counts.selfFall > 40 && counts.otherFall > 40 && counts.none > 15, JSON.stringify(counts));
});

test('one speaker at a time: nothing starts while a line plays', () => {
  const ch = new Chatter(bank(3), 7); // long lines
  ch.event({ type: 'crash', who: 'player', cause: 'rock' });
  ch.event({ type: 'crash', who: 1, cause: 'rock' });
  const said = run(ch, 12);
  for (let i = 1; i < said.length; i++) assert.ok(said[i].at >= said[i - 1].at + said[i - 1].d, `line ${i} at ${said[i].at} talks over ${said[i - 1].at}+${said[i - 1].d}`);
  assert.ok(said.length >= 2);
});

test('priority: a fall drops a pending bonk comment, and small stuff waits behind a fall', () => {
  // a bonk comment is due 0.6 s after the bonk; the crash comes first
  for (let seed = 1; seed < 60; seed++) {
    const ch = new Chatter(bank(), seed);
    ch.event({ type: 'bonk', who: 'player' });
    ch.event({ type: 'air', who: 'player', airTime: 1 });
    ch.event({ type: 'crash', who: 'player', cause: 'rock' });
    const said = run(ch, 6);
    assert.ok(!said.some((l) => ['otherBonk', 'hup', 'whoo', 'otherAir'].includes(l.event)), said.map((l) => l.event).join());
  }
  const ch = new Chatter(bank(), 2);
  ch.event({ type: 'crash', who: 0, cause: 'rock' });
  ch.event({ type: 'passed', who: 1 }); // lower than the fall waiting: dropped
  const said = run(ch, 8);
  assert.ok(!said.some((l) => l.event === 'passed'));
});

test('bonks are commented on rarely, and never within 8 s of the last comment', () => {
  const ch = new Chatter(bank(), 11);
  const said = [];
  // a bonk every 2 s for ten minutes
  for (let k = 0; k < 300; k++) {
    ch.event({ type: 'bonk', who: 'player' });
    run(ch, 2, riding(), said);
  }
  const comments = said.filter((l) => l.event === 'otherBonk');
  const hups = said.filter((l) => l.event === 'hup');
  assert.ok(comments.length > 20 && comments.length < 300 / 3, `${comments.length} bonk comments in 300 bonks`);
  for (let i = 1; i < comments.length; i++) assert.ok(comments[i].at - comments[i - 1].at >= 8 - 1e-9);
  assert.ok(hups.length > 20 && hups.length < 300 / 2, `${hups.length} hups`);
  for (const l of comments) assert.notEqual(l.who, 'player');
});

test('never the same variant twice in a row for one character and event', () => {
  const ch = new Chatter(bank(), 13);
  const said = [];
  for (let k = 0; k < 200; k++) {
    ch.event({ type: 'crash', who: 'player', cause: 'rock' });
    run(ch, 6, riding(), said);
  }
  const last = new Map();
  let n = 0;
  for (const l of said) {
    const key = l.character + ':' + l.event;
    assert.notEqual(last.get(key), l.variant, key);
    last.set(key, l.variant);
    n++;
  }
  assert.ok(n > 300);
  // every variant gets used
  assert.equal(new Set(said.filter((l) => l.event === 'otherFall').map((l) => l.variant)).size, 3);
});

test('distance gate: a friend too far away says nothing', () => {
  const ch = new Chatter(bank(), 17);
  ch.event({ type: 'crash', who: 'player', cause: 'rock' });
  let said = run(ch, 4, riding({ dist: [HEAR_DIST + 5, HEAR_DIST + 20] }));
  assert.deepEqual(said.map((l) => l.event), ['ouch']);
  // only the near one may answer
  for (let seed = 1; seed < 30; seed++) {
    const c = new Chatter(bank(), seed);
    c.event({ type: 'crash', who: 'player', cause: 'rock' });
    said = run(c, 4, riding({ dist: [HEAR_DIST + 5, 12] }));
    assert.equal(said[1].who, 1);
  }
  // nor does one lying on the ground
  const c = new Chatter(bank(), 19);
  c.event({ type: 'crash', who: 'player', cause: 'rock' });
  said = run(c, 4, riding({ down: [true, true] }));
  assert.deepEqual(said.map((l) => l.event), ['ouch']);
});

test('solo: only the player\'s own noises, still sparse', () => {
  const ch = new Chatter(bank(), 23);
  const solo = riding({ friends: [], dist: [], down: [] });
  const said = [];
  for (let k = 0; k < 100; k++) {
    ch.event([{ type: 'bonk', who: 'player' }, { type: 'air', who: 'player', airTime: 0.9 }, { type: 'pushback' }, { type: 'start' }][k % 4]);
    run(ch, 3, solo, said);
  }
  ch.event({ type: 'crash', who: 'player', cause: 'rock' });
  run(ch, 4, solo, said);
  assert.ok(said.length > 10);
  for (const l of said) {
    assert.ok(NONVERBAL.has(l.event), l.event);
    assert.equal(l.who, 'player');
  }
  assert.equal(said.at(-1).event, 'ouch');
  // small air says nothing
  const c = new Chatter(bank(), 1);
  for (let k = 0; k < 50; k++) {
    c.event({ type: 'air', who: 'player', airTime: 0.4 });
    assert.equal(run(c, 1, solo).length, 0);
  }
});

test('nothing on the title screen or while paused, and the queue is cleared', () => {
  const ch = new Chatter(bank(), 29);
  ch.event({ type: 'crash', who: 'player', cause: 'rock' });
  assert.equal(run(ch, 4, riding({ riding: false })).length, 0);
  assert.equal(run(ch, 4).length, 0, 'what happened in the menu is not said later');
  ch.event({ type: 'start' });
  assert.equal(run(ch, 0.5).length, 0);
  assert.equal(run(ch, 10, riding({ riding: false })).length, 0);
  assert.equal(run(ch, 10).length, 0);
});

test('the ride start, a pass and a chase are each said once, by the friend concerned', () => {
  const ch = new Chatter(bank(), 31);
  ch.event({ type: 'start' });
  let said = run(ch, 6);
  assert.equal(said.length, 1);
  assert.equal(said[0].event, 'start');
  assert.ok(said[0].at > 2);
  run(ch, 10);
  ch.event({ type: 'passed', who: 1 });
  said = run(ch, 3);
  assert.deepEqual(said.map((l) => [l.event, l.who]), [['passed', 1]]);
  ch.event({ type: 'passed', who: 1 }); // within its cooldown
  assert.equal(run(ch, 3).length, 0);
  run(ch, 10);
  ch.event({ type: 'chase', who: 0 });
  said = run(ch, 3);
  assert.deepEqual(said.map((l) => [l.event, l.who]), [['chase', 0]]);
});

test('gaps in the voice file mean silence, never a throw', () => {
  const b = { michelle: { ouch: [] }, trooper: { otherFall: [{ t: 1, d: 1 }] }, gent: {} };
  const ch = new Chatter(b, 37);
  ch.event({ type: 'crash', who: 'player', cause: 'rock' });
  const said = run(ch, 4, riding({ friends: ['trooper', 'gent'] }));
  assert.deepEqual(said.map((l) => [l.event, l.character, l.text]), [['otherFall', 'trooper', '']]);
  const empty = new Chatter({}, 1);
  empty.event({ type: 'crash', who: 0, cause: 'rock' });
  empty.event({ type: 'bonk', who: 'player' });
  assert.equal(run(empty, 5).length, 0);
});

// --- steep drops: a friend standing at the lip (buddy.js 'ponder'), rolling in, cheering the player down
const atLip = (who, over = {}) => riding({ ponder: [who === 0, who === 1], ...over });

test('a friend who pulls up at a steep drop says so, and again (the other line) if still standing there', () => {
  for (let seed = 1; seed < 40; seed++) {
    const ch = new Chatter(bank(), seed);
    ch.event({ type: 'dropWait', who: 1 });
    const said = run(ch, 12, atLip(1));
    assert.deepEqual(said.map((l) => l.event), ['dropWait', 'dropWait']);
    assert.ok(said.every((l) => l.who === 1 && l.character === 'gent'));
    assert.ok(said[0].at > 0.4 && said[0].at < 0.7, `first at ${said[0].at}`);
    const gap = said[1].at - (said[0].at + said[0].d);
    assert.ok(gap > 4.9 && gap < 5.4, `again ${gap.toFixed(2)} s after the first ended`);
    assert.notEqual(said[0].variant, said[1].variant, 'never the same line twice running');
    assert.ok(said[0].text.startsWith('gent dropWait'));
  }
});

test('the second line is dropped if they have gone by then; a friend who rolls in alone says so', () => {
  const ch = new Chatter(bank(), 9);
  ch.event({ type: 'dropWait', who: 0 });
  const said = run(ch, 3, atLip(0));
  assert.equal(said.length, 1);
  ch.event({ type: 'dropGo', who: 0 }); // off they go, 3 s in
  run(ch, 10, riding(), said);
  assert.deepEqual(said.map((l) => l.event), ['dropWait', 'dropGo']);
  assert.equal(said[1].who, 0);
  assert.ok(said[1].at < 4.5, `dropGo at ${said[1].at}`); // (after the quiet gap a spoken line is owed)
});

test('when the player drops in first a friend cheers, and nobody is left wondering aloud', () => {
  const ch = new Chatter(bank(), 4);
  ch.event({ type: 'dropWait', who: 0 });
  const said = run(ch, 2.5, atLip(0));
  ch.event({ type: 'dropCheer' });
  run(ch, 12, riding(), said);
  assert.deepEqual(said.map((l) => l.event), ['dropWait', 'dropCheer']);
  assert.ok(said[1].who === 0 || said[1].who === 1);
  // and with nothing said yet: the cheer alone
  const ch2 = new Chatter(bank(), 4);
  ch2.event({ type: 'dropWait', who: 0 });
  ch2.event({ type: 'dropCheer' });
  assert.deepEqual(run(ch2, 10, atLip(0)).map((l) => l.event), ['dropCheer']);
});

test('steep-drop talk ranks above the chat and below a fall or a trick, and keeps its distance', () => {
  // above chat: a pending "passed" is dropped
  let ch = new Chatter(bank(), 2);
  ch.event({ type: 'passed', who: 1 });
  ch.event({ type: 'dropWait', who: 0 });
  assert.deepEqual(run(ch, 4, atLip(0)).map((l) => l.event), ['dropWait']);
  // below a fall: the crash wins, and the wondering is not said over it
  ch = new Chatter(bank(), 2);
  ch.event({ type: 'dropWait', who: 0 });
  ch.event({ type: 'crash', who: 'player', cause: 'landing' });
  const said = run(ch, 4, atLip(0));
  assert.deepEqual(said.map((l) => l.event), ['ouch', 'otherFall']);
  // below a trick: a waiting whoo / otherAir keeps a new dropCheer out
  ch = new Chatter(bank(), 2);
  for (let i = 0; i < 20 && !ch.queue.length; i++) ch.event({ type: 'air', who: 'player', airTime: 0.9 });
  ch.event({ type: 'dropCheer' });
  assert.ok(run(ch, 4).every((l) => l.event !== 'dropCheer'));
  // too far away to hear: silence
  ch = new Chatter(bank(), 2);
  ch.event({ type: 'dropWait', who: 0 });
  assert.equal(run(ch, 8, atLip(0, { dist: [HEAR_DIST + 5, 9] })).length, 0);
  // two friends pulling up within a moment of each other: one line, not two on top of each other
  ch = new Chatter(bank(), 2);
  ch.event({ type: 'dropWait', who: 1 });
  ch.event({ type: 'dropWait', who: 0 });
  const both = run(ch, 4, riding({ ponder: [true, true] }));
  assert.equal(both.length, 1);
});

test('a character with no steep-drop lines (every voice file until they are recorded) is silent, never a throw', () => {
  const b = bank();
  for (const c of CHARS) for (const e of ['dropWait', 'dropGo', 'dropCheer']) delete b[c][e];
  const ch = new Chatter(b, 6);
  ch.event({ type: 'dropWait', who: 0 });
  ch.event({ type: 'dropGo', who: 0 });
  ch.event({ type: 'dropCheer' });
  assert.equal(run(ch, 12, atLip(0)).length, 0);
  // the rest still works afterwards
  ch.event({ type: 'crash', who: 'player', cause: 'rock' });
  assert.deepEqual(run(ch, 4).map((l) => l.event), ['ouch', 'otherFall']);
});

test('a friend who waited a long way ahead says something when the player arrives, once', () => {
  const ch = new Chatter(bank(), 5);
  ch.event({ type: 'slowpoke', who: 1 });
  const said = run(ch, 5);
  assert.equal(said.length, 1);
  assert.equal(said[0].event, 'slowpoke');
  assert.equal(said[0].who, 1);
  assert.equal(said[0].character, 'gent');
  // too far to hear: nothing
  const far = new Chatter(bank(), 5);
  far.event({ type: 'slowpoke', who: 0 });
  assert.equal(run(far, 5, riding({ dist: [HEAR_DIST + 5, 9] })).length, 0);
});

test('a stranger telling you off (ranger, karen): in earshot only, one at a time, now and then', () => {
  const shout = (ch, event, dist = 12) => ch.event({ type: 'shout', event, variant: 1, text: `${event} line`, label: 'Ranger', from: { x: 0, z: 0 }, dist: () => dist });
  // no recording loaded (not decoded yet, or failed): the subtitle's text and a stand-in
  const ch = new Chatter(bank(), 7);
  shout(ch, 'ranger');
  let said = run(ch, 3);
  assert.equal(said.length, 1);
  assert.equal(said[0].who, 'stranger');
  assert.equal(said[0].text, 'ranger line');
  assert.equal(said[0].synth, true);
  // ... and again straight after: said too (the owner: "The rangers should always speak"; no cooldown, no quiet gap)
  shout(ch, 'ranger');
  assert.equal(run(ch, 3).length, 1);
  // out of earshot when it is due: dropped
  const far = new Chatter(bank(), 7);
  shout(far, 'karen', HEAR_DIST + 1);
  assert.equal(run(far, 3).length, 0);
  // never over somebody else's line: the friend's comment first, the shout after it
  const busy = new Chatter(bank(2), 7);
  busy.event({ type: 'crash', who: 0, cause: 'rock' });
  run(busy, 0.1);
  shout(busy, 'karen');
  said = run(busy, 6);
  const k = said.find((l) => l.event === 'karen');
  assert.ok(!k || said.every((l) => l === k || l.at + l.d <= k.at || l.at >= k.at + k.d), 'two at once');
  // a recording, once there is one, is used by variant
  const b = bank();
  b.parkranger = { ranger: [0, 1, 2].map((v) => ({ t: v * 3, d: 1.5, text: 'x' })) };
  const rec = new Chatter(b, 7);
  shout(rec, 'ranger');
  said = run(rec, 3);
  assert.equal(said[0].synth, false);
  assert.equal(said[0].t, 3);
});

test('the recorded voices: every character has lines for every event, slow poke and steep drops included', () => {
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  const ALL = ['michelle', 'trooper', 'gent', 'rootbeer', 'bolt', 'ranger', 'pixie', 'howlau', 'mannequin'];
  // how many variants chatter.js uses (dropWait: one as they stop, the other about 5 s later)
  const AT_LEAST = { slowpoke: 2, dropWait: 2 };
  for (const id of ALL) {
    const v = voices[id];
    assert.ok(v, `${id} has voices`);
    const seen = [];
    for (const e of EVENTS) {
      const list = v.lines[e];
      assert.ok(Array.isArray(list) && list.length >= (AT_LEAST[e] ?? 1), `${id}: ${e}`);
      for (const l of list) {
        assert.ok(l.t > 0 && l.d > 0.15 && l.d < 4, `${id} ${e}: t ${l.t} d ${l.d}`);
        if (!NONVERBAL.has(e)) assert.ok(l.text, `${id} ${e}: a subtitle`);
        seen.push([l.t, l.t + l.d]);
      }
    }
    // the lines do not overlap in the sprite
    seen.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < seen.length; i++) assert.ok(seen[i][0] >= seen[i - 1][1], `${id}: lines overlap at ${seen[i][0]}`);
  }
});

test('the strangers are recorded: every SHOUTS variant has its line, in its own voice, and the sprites load on any ride', async () => {
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  for (const [event, id] of Object.entries(STRANGER_VOICE)) {
    const v = voices[id];
    assert.ok(v, `${id} has voices`);
    assert.equal(v.file, `voices/${id}.mp3`);
    assert.ok(readFileSync(new URL('../public/assets/' + v.file, import.meta.url)).length > 20000, `${v.file} exists`);
    assert.deepEqual(Object.keys(v.lines), [event]);
    const list = v.lines[event];
    // line i is variant i, word for word the subtitle's text
    assert.deepEqual(list.map((l) => l.text), SHOUTS[event]);
    let end = 0;
    for (const l of list) {
      assert.ok(l.t >= end && l.d > 0.5 && l.d < 4, `${id}: t ${l.t} d ${l.d}`);
      end = l.t + l.d;
    }
    // chatter plays the recording by variant, not the stand-in
    const ch = new Chatter({ [id]: v.lines }, 3);
    ch.event({ type: 'shout', event, variant: 2, text: SHOUTS[event][2], label: 'x', from: { x: 0, z: 0 }, dist: () => 10 });
    const said = run(ch, 3);
    assert.equal(said.length, 1);
    assert.equal(said[0].synth, false);
    assert.equal(said[0].character, id);
    assert.equal(said[0].t, list[2].t);
    assert.equal(said[0].d, list[2].d);
  }
  // the loader: a ride wants its characters' sprites, the strangers' and the passers-by's, even solo
  const PASSERS = Object.values(PASSER_VOICE).flat();
  assert.deepEqual(rideVoices(['michelle', null]), ['michelle', 'parkranger', 'karen', ...PASSERS]);
  const fetched = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    fetched.push(url);
    if (url.endsWith('voices.json')) return { ok: true, json: async () => voices };
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  };
  try {
    const sound = new Sound();
    sound.useVoices(rideVoices(['michelle']));
    await sound.loadVoices('/a/');
    for (const id of ['michelle', 'parkranger', 'karen', ...PASSERS]) assert.ok(fetched.includes(`/a/voices/${id}.mp3`), `${id} fetched`);
    assert.equal(fetched.length, 4 + PASSERS.length, 'nobody else fetched');
    // once there is a context they decode, and their lines become playable
    const buf = { duration: 15, getChannelData: () => Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i) * 0.3) };
    sound.ctx = { decodeAudioData: (ab, ok) => ok(buf) };
    await new Promise((r) => setTimeout(r, 10));
    sound._decodeVoices();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(sound.voiceLines.parkranger.ranger.length, SHOUTS.ranger.length);
    assert.equal(sound.voiceLines.karen.karen.length, SHOUTS.karen.length);
    assert.ok(sound.voiceBufs.get('karen').gain > 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('the trail traffic is recorded: every LINES variant of every kind, in each of its voices, word for word', () => {
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  let bytes = 0;
  for (const [kind, ids] of Object.entries(PASSER_VOICE)) {
    assert.ok(LINES[kind], kind);
    for (const id of ids) {
      const v = voices[id];
      assert.ok(v, `${id} has voices`);
      assert.equal(v.file, `voices/${id}.mp3`);
      const size = readFileSync(new URL('../public/assets/' + v.file, import.meta.url)).length;
      assert.ok(size > 20000, `${v.file} exists`);
      bytes += size;
      assert.deepEqual(Object.keys(v.lines).sort(), Object.keys(LINES[kind]).sort(), `${id}: one list per mode`);
      for (const [mode, list] of Object.entries(LINES[kind])) {
        // item i is variant i, with the subtitle's exact text
        assert.deepEqual(v.lines[mode].map((l) => l.text), list, `${id} ${mode}`);
        for (const l of v.lines[mode]) assert.ok(l.t > 0 && l.d > 0.3 && l.d < 3.5, `${id} ${mode} "${l.text}": t ${l.t} d ${l.d}`);
      }
      // the segments, one per line of the script, do not overlap
      const segs = [...new Map(Object.values(v.lines).flat().map((l) => [l.text, l])).values()].sort((a, b) => a.t - b.t);
      assert.equal(segs.length, passerScript(kind).length, `${id}: every line once`);
      for (let i = 1; i < segs.length; i++) assert.ok(segs[i].t >= segs[i - 1].t + segs[i - 1].d, `${id}: overlap at ${segs[i].t}`);
    }
  }
  assert.ok(bytes < 720e3, `the passers-by's sprites are ${(bytes / 1e3).toFixed(0)} kB`);
  // the onlookers' comments the owner has heard: hikers all three, kids two, bikers one; other onewheelers none
  const said = (kind) => passerScript(kind);
  for (const l of ['Are you from the future?', 'That looks so fun!', 'How are you controlling that?']) assert.ok(said('hiker').includes(l), `hiker: ${l}`);
  for (const l of ['Are you from the future?', 'That looks so fun!']) assert.ok(said('kids').includes(l), `kids: ${l}`);
  assert.ok(said('biker').includes('That looks so fun!'));
  for (const l of said('onewheel')) assert.ok(!/future|controlling|fun|electric|what is/i.test(l), `onewheeler: ${l}`);
  for (const kind of Object.keys(LINES)) for (const l of said(kind)) assert.ok(l.split(/\s+/).length <= 8, `${kind}: "${l}" is short`);
});

test('a passer-by greeting: its recording when there is one and nobody is talking, else the stand-in', () => {
  const b = bank();
  b.hikerf = { oncoming: LINES.hiker.oncoming.map((text, i) => ({ t: 1 + i * 2, d: 1.1, text })), ahead: [] };
  const g = { voice: 'hikerf', mode: 'oncoming', variant: 5, text: LINES.hiker.oncoming[5] };
  const ch = new Chatter(b, 9);
  assert.equal(ch.greet(g), null, 'not riding yet: nothing');
  run(ch, 0.1);
  const at = ch.now;
  const line = ch.greet(g);
  assert.ok(line);
  assert.equal(line.character, 'hikerf');
  assert.equal(line.t, 11);
  assert.equal(line.d, 1.1);
  assert.equal(line.text, 'Are you from the future?');
  assert.ok(ch.speaking, 'the friends wait for it');
  assert.equal(ch.greet(g), null, 'one at a time');
  // a friend's comment that was due waits until the hello is over
  ch.event({ type: 'crash', who: 'player', cause: 'rock' });
  const after = run(ch, 6);
  assert.ok(after.length && after.every((l) => l.at >= at + 1.1), 'nothing over the hello');
  // and a hello never starts over a friend's line
  const busy = new Chatter(b, 9);
  busy.event({ type: 'passed', who: 0 });
  run(busy, 0.2);
  assert.ok(busy.speaking);
  assert.equal(busy.greet(g), null);
  // no recording (not decoded, wrong text, no such variant): null, and main.js plays the synthesised cue
  const bare = new Chatter(bank(), 9);
  run(bare, 0.1);
  assert.equal(bare.greet(g), null);
  const wrong = new Chatter(b, 9);
  run(wrong, 0.1);
  assert.equal(wrong.greet({ ...g, text: 'Something else' }), null);
  assert.equal(wrong.greet({ ...g, variant: 99 }), null);
});

test("the first passer-by of a kind (passersby.js FIRST_KINDS) waits its turn instead of being dropped, and is given back if never heard", () => {
  // the owner: "The first Karin, Hiker, ranger, etc should all say something the first time. that way people playing for the first time know there are voices."
  const b = bank(2);
  b.hikerf = { oncoming: LINES.hiker.oncoming.map((text, i) => ({ t: 1 + i * 2, d: 1.1, text })) };
  b.parkranger = { ranger: [0, 1, 2].map((v) => ({ t: v * 3, d: 1.5, text: 'x' })) };
  assert.ok(Chatter.prototype.hasVoice.call({ bank: b }, 'hiker', 'hikerf') && !Chatter.prototype.hasVoice.call({ bank: b }, 'hiker', 'hikerm'));
  assert.ok(Chatter.prototype.hasVoice.call({ bank: b }, 'ranger', '') && !Chatter.prototype.hasVoice.call({ bank: b }, 'karen', ''));
  const g = { type: 'greet', kind: 'hiker', voice: 'hikerf', mode: 'oncoming', variant: 2, text: LINES.hiker.oncoming[2], label: 'Hiker', from: { x: 0, z: 0 }, dist: () => 10 };
  // a friend is talking (a 2 s line): the hello is not dropped (greet() would be), it follows, with no QUIET gap
  const ch = new Chatter(b, 9);
  ch.event({ type: 'passed', who: 0 });
  run(ch, 0.2);
  assert.ok(ch.speaking);
  ch.event(g);
  let said = run(ch, 5);
  const hello = said.find((l) => l.who === 'passer');
  assert.ok(hello, 'the first hiker said hello');
  assert.equal(hello.text, LINES.hiker.oncoming[2]);
  assert.equal(hello.character, 'hikerf');
  assert.equal(hello.label, 'Hiker');
  assert.ok(hello.at >= 2 && hello.at < FIRST_WAIT, `after the friend's line, at ${hello.at.toFixed(2)} s`);
  assert.deepEqual(ch.missed, []);
  // a first ranger: no cooldown (one was just said), and a longer wait
  const r = new Chatter(b, 9);
  run(r, 0.1);
  r.event({ type: 'shout', event: 'ranger', variant: 0, text: 'a', label: 'Park ranger', dist: () => 10 });
  run(r, 2);
  r.event({ type: 'shout', event: 'ranger', variant: 1, text: 'b', label: 'Park ranger', dist: () => 10 });
  assert.equal(run(r, 3).length, 1, 'a shout is never dropped for a cooldown (rangers and Karens always speak)');
  r.event({ type: 'shout', event: 'ranger', variant: 1, text: 'b', label: 'Park ranger', dist: () => 10, first: true });
  said = run(r, 3);
  assert.equal(said.length, 1);
  assert.equal(said[0].who, 'stranger');
  // never heard (out of earshot all along, or no recording): its key comes back in `missed`
  const far = new Chatter(b, 9);
  run(far, 0.1);
  far.event({ ...g, dist: () => HEAR_DIST + 5 });
  assert.equal(run(far, FIRST_WAIT + 1).length, 0);
  assert.deepEqual(far.missed, ['hiker']);
  const bare = new Chatter(bank(), 9);
  run(bare, 0.1);
  bare.event(g);
  assert.equal(run(bare, FIRST_WAIT + 1).length, 0);
  assert.deepEqual(bare.missed, ['hiker']);
});

// --- Rootbeer's catch phrase (the owner: "Rootbeer has a catch phrase. 'I am Rootbeer...Rootbeer Float. Get it?'")
const CATCH_TEXT = 'I am Rootbeer... Rootbeer Float. Get it?';
/** The fake bank, with the catch phrase for Rootbeer only. */
function catchBank() {
  const b = bank();
  b.rootbeer.catchphrase = [{ t: 60, d: 4.1, text: CATCH_TEXT }];
  return b;
}
const phrases = (said) => said.filter((l) => l.event === 'catchphrase');

test('the catch phrase is recorded for Rootbeer only, after every other line of his sprite', async () => {
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  const { SIGNATURE, redoneSlots } = await import('../tools/voices.mjs');
  assert.deepEqual(Object.keys(SIGNATURE), ['rootbeer']);
  assert.equal(SIGNATURE.rootbeer.line, CATCH_TEXT);
  assert.ok(SIGNATURE_EVENTS.includes(SIGNATURE.rootbeer.event) && !EVENTS.includes('catchphrase'));
  const list = voices.rootbeer.lines.catchphrase;
  assert.equal(list.length, 1);
  assert.equal(list[0].text, CATCH_TEXT);
  assert.ok(list[0].d > 2.5 && list[0].d < 5, `d ${list[0].d}`);
  const redone = redoneSlots('rootbeer'); // (the first 22, re-recorded on 2026-12-12, sit at the end of the sprite)
  const others = EVENTS.flatMap((e) => voices.rootbeer.lines[e].filter((_, k) => !redone.has(`${e}#${k}`)));
  assert.ok(others.every((l) => l.t + l.d <= list[0].t), 'appended after every other line, so none of them moved');
  for (const [id, v] of Object.entries(voices)) if (id !== 'rootbeer') assert.ok(!v.lines.catchphrase, `${id} has no catch phrase`);
});

test('Rootbeer as the player (the owner: "rootbeer seems to always say his line at the start.  Want to make it random and only said once."): at a random time in CATCH.first after getting going, once a session', () => {
  assert.deepEqual(CATCH.first, [25, 300]);
  const ats = [];
  for (let seed = 1; seed <= 40; seed++) {
    const ch = new Chatter(catchBank(), seed);
    ch.event({ type: 'start' });
    // standing about for 3 s, then riding
    const said = phrases(run(ch, 3 + CATCH.first[1] + 40, (t) => riding({ player: 'rootbeer', speed: t < 3 ? 0 : 6 })));
    assert.equal(said.length, 1, `seed ${seed}: once in the first ${CATCH.first[1]} s`);
    // (it may wait a little for a quiet moment: CATCH.wait, then CATCH.retry)
    assert.ok(said[0].at >= 3 + CATCH.first[0] && said[0].at <= 3 + CATCH.first[1] + 40, `seed ${seed}: at ${said[0].at}`);
    assert.equal(said[0].who, 'player');
    assert.equal(said[0].character, 'rootbeer');
    assert.equal(said[0].text, CATCH_TEXT, 'with its subtitle');
    assert.ok(ch.catchHeard.has('rootbeer'));
    ats.push(said[0].at);
  }
  // random, not at the start: spread over the window, rarely in the first minute
  const sorted = [...ats].sort((x, y) => x - y);
  assert.ok(sorted[39] - sorted[0] > 150, `spread ${sorted[0].toFixed(0)} to ${sorted[39].toFixed(0)} s`);
  assert.ok(new Set(ats.map((t) => Math.round(t / 10))).size >= 15, 'many different times');
  assert.ok(ats.filter((t) => t < 3 + 60).length <= 12, `${ats.filter((t) => t < 63).length} of 40 in the first minute`);
  // nothing until the board gets going, nor while down
  const ch = new Chatter(catchBank(), 4);
  ch.event({ type: 'start' });
  assert.equal(phrases(run(ch, 400, riding({ player: 'rootbeer', speed: 1.5 }))).length, 0, 'not at walking pace');
  assert.equal(phrases(run(ch, 400, riding({ player: 'rootbeer', speed: 6, crashed: true }))).length, 0, 'not while down');
  assert.equal(phrases(run(ch, 340, riding({ player: 'rootbeer', speed: 6 }))).length, 1, 'once up and riding');
});

test('the catch phrase is said once a session: never again after a respawn, a new ride, an hour, or a reload (catchHeard)', () => {
  const state = riding({ player: 'rootbeer', speed: 6 });
  for (const seed of [2, 5, 13]) {
    const ch = new Chatter(catchBank(), seed);
    const heard = [];
    ch.onCatch = (c) => heard.push(c);
    ch.event({ type: 'start' });
    const said = phrases(run(ch, 340, state));
    assert.equal(said.length, 1, `seed ${seed}`);
    // a fall and a respawn, then an hour more of the same ride
    ch.event({ type: 'crash', who: 'player', cause: 'rock' });
    said.push(...phrases(run(ch, 3600, state)));
    // back to the menu and a new ride (the same Chatter: main.js keeps one), another hour
    run(ch, 30, riding({ riding: false, player: 'rootbeer', speed: 6 }));
    ch.event({ type: 'start' });
    said.push(...phrases(run(ch, 3600, (t) => riding({ player: 'rootbeer', speed: t % 600 < 20 ? 0 : 6 }))));
    assert.equal(said.length, 1, `seed ${seed}: never again, ${said.map((l) => l.at.toFixed(0))}`);
    assert.deepEqual(heard, ['rootbeer'], 'main.js told once (it keeps catchHeard in sessionStorage)');
  }
  // after a reload: main.js fills catchHeard before the first ride; a 'start' does not clear it
  const re = new Chatter(catchBank(), 3);
  re.catchHeard.add('rootbeer');
  let told = 0;
  re.onCatch = () => told++;
  re.event({ type: 'start' });
  assert.equal(phrases(run(re, 1800, state)).length, 0, 'already heard this session');
  re.event({ type: 'start' });
  assert.equal(phrases(run(re, 600, riding({ player: 'michelle', friends: ['rootbeer', 'gent'], speed: 6, gap: [5, 8] }))).length, 0, 'nor as a friend');
  assert.equal(told, 0);
  assert.ok(re.onCatch, 'a new ride keeps the callback');
});

test('Rootbeer as a friend: when he first catches up, or in CATCH.friendFirst, within earshot; then never again', () => {
  assert.deepEqual(CATCH.friendFirst, [30, 300]);
  const near = (over = {}) => riding({ friends: ['rootbeer', 'gent'], speed: 6, gap: [5, 8], ...over });
  const ats = [];
  for (let seed = 1; seed <= 30; seed++) {
    // leading from the start: the fallback, in CATCH.friendFirst
    const ch = new Chatter(catchBank(), seed);
    ch.event({ type: 'start' });
    const said = phrases(run(ch, CATCH.friendFirst[1] + 40, near()));
    assert.equal(said.length, 1, `seed ${seed}`);
    assert.ok(said[0].at >= CATCH.friendFirst[0] && said[0].at <= CATCH.friendFirst[1] + 40, `seed ${seed}: at ${said[0].at}`);
    assert.equal(said[0].who, 0);
    assert.equal(said[0].character, 'rootbeer');
    ats.push(said[0].at);
    // the next hour, and a new ride: never again
    assert.equal(phrases(run(ch, seed <= 3 ? 3600 : 600, near())).length, 0, `seed ${seed}: never again`);
    ch.event({ type: 'start' });
    assert.equal(phrases(run(ch, 400, near())).length, 0, `seed ${seed}: not on the next ride`);
  }
  assert.ok(Math.max(...ats) - Math.min(...ats) > 120, 'at a random time');
  // behind (chasing after his own fall), then catching up beside the player: said then, early
  const ch = new Chatter(catchBank(), 7);
  ch.event({ type: 'start' });
  assert.equal(phrases(run(ch, 10, near({ gap: [-12, 8], dist: [14, 9] }))).length, 0);
  const caught = phrases(run(ch, 3, near({ gap: [0.5, 8], dist: [3, 9] })));
  assert.equal(caught.length, 1, 'as he catches up');
  // having said it, dropping behind and catching up again says nothing, for an hour
  let later = [];
  for (let k = 0; k < 180; k++) {
    later.push(...phrases(run(ch, 10, near({ gap: [-10, 8], dist: [12, 9] }))));
    later.push(...phrases(run(ch, 10, near({ gap: [3, 8], dist: [5, 9] }))));
  }
  assert.equal(later.length, 0, 'never again, however often he catches up');
  // out of earshot or lying down: not said, but tried again once he is near and up
  const far = new Chatter(catchBank(), 8);
  far.event({ type: 'start' });
  assert.equal(phrases(run(far, CATCH.friendFirst[1] + 20, near({ dist: [HEAR_DIST + 5, 9] }))).length, 0, 'out of earshot');
  assert.equal(phrases(run(far, 30, near({ down: [true, false] }))).length, 0, 'lying down');
  assert.equal(phrases(run(far, 15, near())).length, 1, 'near and riding again');
});

test('nobody else ever says it, and a solo or Rootbeer-less ride has none', () => {
  const real = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  const bankOf = Object.fromEntries(Object.entries(real).map(([id, v]) => [id, v.lines]));
  for (const [player, fr] of [['michelle', ['bolt', 'pixie']], ['ranger', ['howlau', 'gent']], ['trooper', ['', '']]]) {
    const ch = new Chatter(bankOf, 5);
    ch.event({ type: 'start' });
    const said = run(ch, CATCH.first[1] + 40, riding({ player, friends: fr, speed: 6, gap: [5, 8] }));
    assert.equal(phrases(said).length, 0, `${player} with ${fr}`);
  }
  // the real recording plays for a Rootbeer player
  const ch = new Chatter(bankOf, 5);
  ch.event({ type: 'start' });
  const said = phrases(run(ch, CATCH.first[1] + 40, riding({ player: 'rootbeer', friends: ['bolt', 'pixie'], speed: 6, gap: [5, 8] })));
  assert.equal(said.length, 1);
  assert.equal(said[0].t, real.rootbeer.lines.catchphrase[0].t);
});

/** Ride until the player's catch phrase is due, with someone talking just then (busyUntil: a line playing), so it waits in the queue. */
function untilQueued(ch, state, said) {
  run(ch, 0.5, state, said);
  const st = ch.catch.get('player:rootbeer');
  while (ch.rideTime < st.due - 0.5) run(ch, DT, state, said);
  ch.busyUntil = ch.now + 3;
  while (!ch.queue.some((q) => q.event === 'catchphrase') && ch.now < CATCH.first[1] + 20) run(ch, DT, state, said);
}

test('the catch phrase gives way: a stranger or a fall drops it, one speaker at a time, and it comes later', () => {
  const ch = new Chatter(catchBank(), 11);
  ch.event({ type: 'start' });
  const state = riding({ player: 'rootbeer', speed: 6 });
  const said = [];
  const waiting = () => ch.queue.some((q) => q.event === 'catchphrase');
  // due, and waiting for the quiet while somebody is talking
  untilQueued(ch, state, said);
  assert.ok(waiting(), 'waiting to be said');
  // a stranger tells the rider off: the catch phrase is dropped
  ch.event({ type: 'shout', event: 'ranger', variant: 0, text: 'Slow down!', label: 'Ranger', from: { x: 0, z: 0 }, dist: () => 10 });
  assert.ok(!waiting(), 'dropped by the shout');
  const shouted = ch.now;
  run(ch, 60, state, said);
  assert.equal(phrases(said).length, 1, 'tried again a little later, and said');
  assert.ok(phrases(said)[0].at > shouted + 5);
  // the player falls while it waits: dropped, and said once they are up and the comments are over
  const c2 = new Chatter(catchBank(), 12);
  c2.event({ type: 'start' });
  const said2 = [];
  untilQueued(c2, state, said2);
  c2.event({ type: 'crash', who: 'player', cause: 'rock' });
  assert.ok(!c2.queue.some((q) => q.event === 'catchphrase'), 'dropped by the fall');
  const fell = c2.now;
  run(c2, 120, (t) => ({ ...state, crashed: t < fell + 4 }), said2);
  const lines = said2.map((l) => l.event);
  assert.ok(lines.indexOf('catchphrase') > lines.indexOf('otherFall'), `${lines}`);
  assert.ok(said2.find((l) => l.event === 'catchphrase').at >= fell + 4, 'not while down');
  assert.equal(phrases(said2).length, 1);
  for (let i = 1; i < said2.length; i++) assert.ok(said2[i].at >= said2[i - 1].at + said2[i - 1].d, `${said2[i].event} over ${said2[i - 1].event}`);
  for (let i = 1; i < said.length; i++) assert.ok(said[i].at >= said[i - 1].at + said[i - 1].d, `${said[i].event} over ${said[i - 1].event}`);
});

test("a near miss: now and then a friend whoops (their own 'whoo'), never the player, never often", () => {
  const ch = new Chatter(bank(), 11);
  const said = [];
  // a near miss every 6 s (physics.js NEAR_COOL) for three minutes
  for (let i = 0; i < 30; i++) {
    ch.event({ type: 'nearMiss', who: 'player' });
    run(ch, 6, riding(), said);
  }
  assert.ok(said.length >= 2, `${said.length} whoops in three minutes`);
  for (const l of said) {
    assert.equal(l.event, 'whoo');
    assert.ok(l.who === 0 || l.who === 1, 'a friend');
  }
  for (let i = 1; i < said.length; i++) assert.ok(said[i].at - said[i - 1].at >= 40, 'at most one in 40 s');
  // nobody near, nobody says it
  const far = new Chatter(bank(), 11);
  const none = [];
  for (let i = 0; i < 10; i++) {
    far.event({ type: 'nearMiss', who: 'player' });
    run(far, 6, riding({ dist: [80, 90] }), none);
  }
  assert.equal(none.length, 0);
});

test('pushback: the friends mention it the first time on a ride, then not again, not even after a fall; a new ride re-arms it', () => {
  const ch = new Chatter(bank(), 4);
  const pb = () => run(ch, 20).filter((l) => l.event === 'pushback').length;
  ch.event({ type: 'pushback' });
  assert.equal(pb(), 1, 'the first one of a ride speaks');
  for (let k = 0; k < 4; k++) {
    run(ch, 100);
    ch.event({ type: 'pushback' });
    assert.equal(pb(), 0, `pushback ${k + 2} is not commented on, however long since`);
  }
  ch.event({ type: 'crash', who: 'player', cause: 'rock' });
  run(ch, 20);
  ch.event({ type: 'pushback' });
  assert.equal(pb(), 0, 'after a fall, still not again');
  // a friend falling does not re-arm it either; a new ride does
  ch.event({ type: 'crash', who: 0, cause: 'nosedive' });
  run(ch, 20);
  ch.event({ type: 'pushback' });
  assert.equal(pb(), 0, "a friend's fall is not the player's");
  ch.event({ type: 'start' });
  run(ch, 20);
  ch.event({ type: 'pushback' });
  assert.equal(pb(), 1, 'a new ride');
});

test('pushback with nobody near enough to say it is not used up', () => {
  const ch = new Chatter(bank(), 4);
  ch.event({ type: 'pushback' });
  assert.equal(run(ch, 6, riding({ dist: [90, 90] })).filter((l) => l.event === 'pushback').length, 0);
  ch.event({ type: 'pushback' });
  assert.equal(run(ch, 6).filter((l) => l.event === 'pushback').length, 1);
});

// --- Rootbeer's rut song (the owner: "Rootbeer is also known for singing a song in the ruts.  I forget how it goes but it is something about the rut itself.")
const SONG_TEXT = "Rut, rut, rutting down the trail! I'm in a rut and I love it!";
function songBank() {
  const b = bank();
  b.rootbeer.rutsong = [{ t: 70, d: 9, text: SONG_TEXT }];
  return b;
}
const songs = (said) => said.filter((l) => l.event === 'rutsong');
const rutting = (over = {}) => riding({ player: 'rootbeer', friends: ['', ''], speed: 3, inRut: true, ...over });

test('the rut song is recorded for Rootbeer only, after the catch phrase', async () => {
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  const { SONGS } = await import('../tools/voices.mjs');
  assert.deepEqual(Object.keys(SONGS), ['rootbeer']);
  assert.ok(SIGNATURE_EVENTS.includes('rutsong') && !EVENTS.includes('rutsong'));
  const list = voices.rootbeer.lines.rutsong;
  assert.equal(list.length, 1);
  assert.equal(list[0].text, SONGS.rootbeer.line);
  assert.ok(list[0].d > 4 && list[0].d < 12, `d ${list[0].d}`);
  assert.ok(list[0].t >= voices.rootbeer.lines.catchphrase[0].t + voices.rootbeer.lines.catchphrase[0].d, 'appended: no earlier line moved');
  for (const [id, v] of Object.entries(voices)) if (id !== 'rootbeer') assert.ok(!v.lines.rutsong, `${id} does not sing`);
});

test('Rootbeer sings once per rut section, with the lyrics as the subtitle', () => {
  const ch = new Chatter(songBank(), 3);
  ch.event({ type: 'start' });
  run(ch, 12, rutting({ inRut: false })); // the friends-less start line is long over
  const first = songs(run(ch, 40, rutting()));
  assert.equal(first.length, 1, 'once while he stays in the ruts');
  assert.equal(first[0].who, 'player');
  assert.equal(first[0].character, 'rootbeer');
  assert.equal(first[0].text, SONG_TEXT);
  // leaves the ruts for a short while and is back (the same section, a bump out of the grooves): silent
  run(ch, 5, rutting({ inRut: false }));
  assert.equal(songs(run(ch, 40, rutting())).length, 0, 'not twice in one section');
  // another section a minute on: still silent (at most once every 10 minutes: the owner)
  run(ch, 70, rutting({ inRut: false }));
  assert.equal(songs(run(ch, 40, rutting())).length, 0, 'not within 10 minutes');
  // ten minutes on, another section: sings again
  run(ch, 600, rutting({ inRut: false }));
  assert.equal(songs(run(ch, 40, rutting())).length, 1, 'once in the next section, 10 minutes later');
});

test('only Rootbeer, and only the player, sings; not while down, not over another speaker, higher lines win', () => {
  // another character in the ruts: silence (nothing in their bank), and a Rootbeer friend does not sing
  const b = songBank();
  const ch = new Chatter(b, 4);
  ch.event({ type: 'start' });
  assert.equal(songs(run(ch, 60, rutting({ player: 'michelle', friends: ['rootbeer', ''], dist: [5, 9] }))).length, 0);
  const c2 = new Chatter(b, 4);
  c2.event({ type: 'start' });
  assert.equal(songs(run(c2, 60, rutting({ crashed: true }))).length, 0, 'not while down');
  assert.equal(songs(run(c2, 20, rutting())).length, 1, 'then in the ruts and up');
  // a bank without the line (the sprite not decoded, or a take that failed): silent
  const c3 = new Chatter(bank(), 4);
  assert.equal(songs(run(c3, 30, rutting())).length, 0);
});

test('the rut song gives way: it waits for another speaker, a fall drops it, a fall mid-song cuts it', () => {
  const friends = ['trooper', 'gent'];
  const state = (inRut) => rutting({ friends, inRut });
  // a friend is mid-line as the wheel enters the ruts: the song waits for the quiet after it
  const ch = new Chatter(songBank(), 5);
  ch.event({ type: 'start' }); // (a friend's hello at about 2.5 s)
  const said = [];
  while (!said.length && ch.now < 10) run(ch, DT, state(false), said);
  assert.equal(said[0].event, 'start', 'a friend is talking');
  const hello = said[0].at + said[0].d;
  run(ch, 0.3, state(true), said);
  assert.equal(songs(said).length, 0, 'not over the friend');
  run(ch, 30, state(true), said);
  assert.equal(songs(said).length, 1, 'sung once he is done');
  assert.ok(songs(said)[0].at >= hello + 7 - 0.1, `waited for the quiet: ${songs(said)[0].at} after ${hello}`);
  for (let i = 1; i < said.length; i++) assert.ok(said[i].at >= said[i - 1].at + said[i - 1].d, `${said[i].event} over ${said[i - 1].event}`);
  // a fall while it waits drops it
  const c2 = new Chatter(songBank(), 6);
  c2.event({ type: 'start' });
  const s2 = [];
  while (!s2.length && c2.now < 10) run(c2, DT, state(false), s2);
  run(c2, 0.3, state(true), s2);
  assert.ok(c2.queue.some((q) => q.event === 'rutsong'), 'waiting for the quiet');
  c2.event({ type: 'crash', who: 'player', cause: 'rut' });
  assert.ok(!c2.queue.some((q) => q.event === 'rutsong'), 'dropped by the fall');
  // a fall two seconds into the song: it is cut off, and his ouch is not held behind it
  const c3 = new Chatter(songBank(), 7);
  c3.event({ type: 'start' });
  const s3 = [];
  run(c3, 12, rutting({ inRut: false }), s3);
  while (!songs(s3).length && c3.now < 40) run(c3, DT, rutting(), s3);
  assert.equal(songs(s3).length, 1);
  run(c3, 2, rutting(), s3);
  const fell = c3.now;
  c3.event({ type: 'crash', who: 'player', cause: 'rut' });
  assert.equal(c3.songCut, true, 'main.js is told to stop the sound');
  run(c3, 4, rutting({ crashed: true }), s3);
  const ouch = s3.find((l) => l.event === 'ouch' && l.at >= fell);
  assert.ok(ouch && ouch.at < fell + 0.2, 'ouch at once, not after the 9 s song');
});

// --- conversations (chatter.js CONVOS). The owner: "Record some conversations between the riders.  Do a trial with
// just Rootbeer, Howlau and Gent.  Rootbeer and Howlau are brother in laws.  Rootbeer married his sister.  Gent is
// visiting from England and they are showing him these trails." Then: "Ok the conversations are great.  Can you make
// a bunch more between the different characters.  I don't have any other backgrounds or relationships for the rest so
// it is all up to your imagination.": a conversation may play when everyone in its cast is on the ride.
const NINE = ['michelle', 'trooper', 'gent', 'rootbeer', 'bolt', 'ranger', 'pixie', 'howlau', 'mannequin'];
/** Every rider with every event and every conversation line (each `d` seconds long). */
function convoBank(d = 2) {
  const b = bank();
  for (const c of NINE) {
    b[c] = {};
    for (const e of EVENTS) b[c][e] = [0, 1, 2].map((v) => ({ t: v * 2, d: NONVERBAL.has(e) ? 0.4 : 1.2, text: `${c} ${e} ${v}` }));
    b[c].convo = convoLines(c).map((text, i) => ({ t: 100 + i * 5, d, text }));
  }
  return b;
}
const trio = (over = {}) => riding({ player: 'rootbeer', friends: ['howlau', 'gent'], speed: 5, ...over });
const turnsOf = (said) => said.filter((l) => l.event === 'convo');
/** The conversations in `said`, in order: [{ id, turns: [line] }]. */
function convosOf(said) {
  const out = [];
  for (const l of turnsOf(said)) {
    if (l.turn === 0 || !out.length) out.push({ id: l.convo, turns: [] });
    out[out.length - 1].turns.push(l);
  }
  return out;
}
const WHOLE = Math.max(...CONVOS.map((t) => t.length)) * (2 + CONVO.gap) + 1; // s the longest one takes with 2 s lines
/** The conversations these riders can have: every speaker of the cast among them. */
// (the ordinary ones: a zoned one, CONVO_ZONE, plays only in its place, the mushroom trip's grove)
const castable = (...riders) => CONVOS.map((_, i) => i).filter((i) => !CONVO_ZONE[i] && CONVO_CAST[i].every((c) => riders.includes(c)));
const TRIO_IDS = castable(...CONVO_TRIO);
const sorted = (a) => [...a].sort((x, y) => x - y);

test("the conversation table: three to six turns each, two or three speakers, nobody twice running; every pair of the nine has one", () => {
  assert.ok(CONVOS.length >= 50, `${CONVOS.length} conversations`);
  for (const [i, turns] of CONVOS.entries()) {
    assert.ok(turns.length >= 3 && turns.length <= 6, `conversation ${i}: ${turns.length} turns`);
    assert.ok(CONVO_CAST[i].length === 2 || CONVO_CAST[i].length === 3, `conversation ${i}: the ride is three at most`);
    assert.deepEqual(sorted(CONVO_CAST[i].map((c) => NINE.indexOf(c))), sorted([...new Set(turns.map(([who]) => NINE.indexOf(who)))]));
    turns.forEach(([who, text], k) => {
      assert.ok(NINE.includes(who), who);
      assert.ok(text.length > 5 && text.length < 70, text);
      if (k) assert.notEqual(who, turns[k - 1][0], `conversation ${i}: ${who} speaks twice running`);
    });
  }
  assert.deepEqual([...CONVO_SPEAKERS].sort(), [...NINE].sort(), 'all nine talk');
  assert.equal(NINE.reduce((n, c) => n + convoLines(c).length, 0), CONVOS.flat().length);
  assert.ok(!EVENTS.includes('convo'), 'not an event every character must have');
  // the first ten are the trial's (Rootbeer, HowLau, Gent) and keep their numbers: ?convo=N, and each speaker's recorded
  // line i is their i-th turn through the table, so a new conversation only ever goes at the end
  assert.deepEqual(TRIO_IDS.slice(0, 10), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  for (let i = 0; i < 10; i++) assert.equal(CONVO_CAST[i].length, 3, `conversation ${i + 1} is the three of them`);
  assert.deepEqual(CONVOS[0][0], ['gent', 'I say, how do you two know each other?']);
  assert.deepEqual(CONVOS[9].at(-1), ['gent', 'I shall write to everyone in England. They will be furious.']);
  assert.deepEqual(CONVOS[10][0], ['howlau', 'You were humming again, my man.'], 'conversation 11');
  // every pair of the nine has a conversation of exactly those two, and everybody is in eight or more
  for (const a of NINE) {
    for (const b of NINE) if (a < b) assert.ok(CONVO_CAST.some((c) => c.length === 2 && c.includes(a) && c.includes(b)), `${a} and ${b}`);
    const n = CONVO_CAST.filter((c) => c.includes(a)).length;
    assert.ok(n >= 8, `${a} is in ${n}`);
  }
  // nobody says a line long enough to need two breaths
  for (const [, text] of CONVOS.flat()) assert.ok(text.split(/\s+/).length <= 13, text);
});

test('a conversation: rare, its turns in order, one speaker at a time, each from its own speaker, the player included', () => {
  const b = convoBank();
  const ch = new Chatter(b, 11);
  const said = run(ch, 800, trio());
  assert.deepEqual([...new Set(said.map((l) => l.event))], ['convo'], 'nothing else on a quiet ride');
  const cs = convosOf(said);
  assert.ok(cs.length >= 2 && cs.length <= 4, `${cs.length} conversations in 800 s`);
  assert.ok(cs[0].turns[0].at >= CONVO.first[0] && cs[0].turns[0].at <= CONVO.first[1] + 0.1, `the first at ${cs[0].turns[0].at}`);
  for (const [n, c] of cs.entries()) {
    const script = CONVOS[c.id];
    assert.deepEqual(c.turns.map((l) => [l.character, l.text]), script, 'every turn, in order, word for word');
    c.turns.forEach((l, k) => {
      assert.equal(l.turn, k);
      assert.equal(l.who, { rootbeer: 'player', howlau: 0, gent: 1 }[l.character], 'said from where its speaker is');
      const rec = b[l.character].convo[l.variant];
      assert.equal(rec.text, l.text, 'the recording that is played is the line that is shown');
      assert.equal(l.t, rec.t);
      if (k) {
        const gap = l.at - (c.turns[k - 1].at + c.turns[k - 1].d);
        assert.ok(gap >= CONVO.gap - 1e-6 && gap < CONVO.gap + 0.05, `turn ${k} ${gap} s after the last one ended`);
      }
    });
    if (CONVO_CAST[c.id].includes('rootbeer')) assert.ok(c.turns.some((l) => l.who === 'player'), "the player's own character speaks its turns (the exception)");
    if (n) {
      const wait = c.turns[0].at - cs[n - 1].turns.at(-1).at;
      assert.ok(wait >= CONVO.again[0] && wait <= CONVO.again[1] + 0.1, `the next one ${wait} s later`);
    }
  }
});

test('the three in any seats; a conversation plays only when everyone in its cast is on the ride; solo never', () => {
  const b = convoBank();
  const seats = [['rootbeer', 'howlau', 'gent'], ['rootbeer', 'gent', 'howlau'], ['howlau', 'rootbeer', 'gent'], ['howlau', 'gent', 'rootbeer'], ['gent', 'rootbeer', 'howlau'], ['gent', 'howlau', 'rootbeer']];
  for (const [player, f0, f1] of seats) {
    const cs = convosOf(run(new Chatter(b, 5), 100 + WHOLE, trio({ player, friends: [f0, f1] })));
    assert.equal(cs.length, 1, `${player} with ${f0} and ${f1}`);
    assert.ok(TRIO_IDS.includes(cs[0].id));
    assert.equal(cs[0].turns.length, CONVOS[cs[0].id].length);
    for (const l of cs[0].turns) assert.equal(l.who, l.character === player ? 'player' : [f0, f1].indexOf(l.character));
  }
  // solo: never
  for (const player of ['rootbeer', 'michelle', 'bolt']) {
    const said = run(new Chatter(b, 5), 700, trio({ player, friends: ['', ''], dist: [Infinity, Infinity] }));
    assert.equal(turnsOf(said).length, 0, `${player} alone`);
  }
  // any three riders: only conversations whose whole cast is among them, each said from where its speaker is
  for (const [player, f0, f1] of [['michelle', 'howlau', 'gent'], ['rootbeer', 'howlau', 'michelle'], ['trooper', 'pixie', 'mannequin'], ['pixie', 'ranger', 'mannequin'], ['bolt', 'trooper', 'pixie']]) {
    const can = castable(player, f0, f1);
    assert.ok(can.length >= 3, `${player}, ${f0}, ${f1}: ${can.length} conversations`); // (3 or 4 today; more when more are written)
    const cs = convosOf(run(new Chatter(b, 5), 300 * (can.length + 1), trio({ player, friends: [f0, f1] })));
    assert.ok(cs.length >= can.length, `${cs.length} played`);
    assert.deepEqual(sorted(cs.slice(0, can.length).map((c) => c.id)), can, 'each of theirs once before any again');
    for (const c of cs) {
      assert.deepEqual(c.turns.map((l) => [l.character, l.text]), CONVOS[c.id]);
      for (const l of c.turns) assert.equal(l.who, l.character === player ? 'player' : [f0, f1].indexOf(l.character));
    }
    // one of them is between the two friends: the player only listens
    assert.ok(cs.some((c) => c.turns.every((l) => l.who !== 'player')), 'friend to friend');
  }
});

test('a two-person cast: the player and one friend have their one conversation once, never twice running', () => {
  const b = convoBank();
  for (const [player, f0, f1] of [['michelle', 'bolt', ''], ['trooper', '', 'rootbeer'], ['gent', 'pixie', '']]) {
    const friend = f0 || f1;
    const can = castable(player, friend);
    // (this test is about a pair with ONE conversation to be had: when a second is written for one of these pairs,
    // put another pair here)
    assert.equal(can.length, 1, `${player} and ${friend} have one`);
    const cs = convosOf(run(new Chatter(b, 5), 1500, trio({ player, friends: [f0, f1], dist: [f0 ? 6 : Infinity, f1 ? 9 : Infinity] })));
    assert.equal(cs.length, 1, 'once: with nothing else to say in between it is not said again');
    assert.equal(cs[0].id, can[0]);
    assert.deepEqual(cs[0].turns.map((l) => [l.character, l.text]), CONVOS[can[0]]);
    assert.ok(cs[0].turns[0].at >= CONVO.first[0] && cs[0].turns[0].at <= CONVO.first[1] + 0.1);
    for (const l of cs[0].turns) assert.equal(l.who, l.character === player ? 'player' : f0 ? 0 : 1);
  }
  // the same two with a third rider who has nothing to do with it: he rides along, the others still talk
  const ch = new Chatter(b, 5);
  const cs = convosOf(run(ch, 100 + WHOLE, trio({ player: 'michelle', friends: ['bolt', 'gent'], dist: [6, HEAR_DIST + 30] })));
  assert.equal(cs.length, 1);
  assert.deepEqual(sorted(CONVO_CAST[cs[0].id].map((c) => NINE.indexOf(c))), sorted([NINE.indexOf('michelle'), NINE.indexOf('bolt')]), 'Gent, far behind, is not needed');
  // and what was played outlives a change of friends: the new friend's conversations are the ones left
  const c2 = new Chatter(b, 5);
  const first = convosOf(run(c2, 100 + WHOLE, trio({ player: 'michelle', friends: ['bolt', ''], dist: [6, Infinity] })));
  c2.event({ type: 'start' });
  const next = convosOf(run(c2, 100 + WHOLE, trio({ player: 'michelle', friends: ['bolt', 'pixie'] })));
  assert.equal(first.length, 1);
  assert.equal(next.length, 1);
  assert.notEqual(next[0].id, first[0].id);
  assert.ok(CONVO_CAST[next[0].id].includes('pixie'), 'one with the newcomer');
});

test("a conversation waits until its cast is together and up, and needs every one of its lines (a missing one: that conversation never, no throw)", () => {
  const b = convoBank();
  const far = HEAR_DIST + 5;
  for (const over of [{ dist: [far, far] }, { dist: [CONVO.near + 2, CONVO.near + 2] }, { down: [true, true] }, { crashed: true }, { ponder: [true, true] }]) {
    const ch = new Chatter(b, 9);
    const said = run(ch, 200, trio(over));
    assert.equal(turnsOf(said).length, 0, JSON.stringify(over));
    // ... and as soon as that is over, it starts (it was due)
    const later = run(ch, 3, trio());
    assert.equal(turnsOf(later)[0]?.turn, 0, `after ${JSON.stringify(over)}`);
  }
  // one friend away, down or at a drop: only a conversation he is not in
  for (const over of [{ dist: [6, far] }, { down: [false, true] }, { ponder: [false, true] }]) {
    for (let seed = 1; seed < 8; seed++) {
      const cs = convosOf(run(new Chatter(b, seed), 100 + WHOLE, trio(over)));
      assert.equal(cs.length, 1, JSON.stringify(over));
      assert.ok(!CONVO_CAST[cs[0].id].includes('gent'), `${JSON.stringify(over)}: conversation ${cs[0].id} without Gent`);
      assert.equal(cs[0].turns.length, CONVOS[cs[0].id].length);
    }
  }
  // distance only decides the start: once it runs it is said to the end, however far a friend drifts
  const ch = new Chatter(b, 9);
  const said = [];
  while (!said.length) run(ch, DT, trio(), said);
  run(ch, WHOLE, trio({ dist: [60, 60] }), said);
  const whole = convosOf(said)[0];
  assert.equal(whole.turns.length, CONVOS[whole.id].length, 'every turn, with the friends 60 m away');
  assert.equal(ch.songCut, false);
  // ... but a friend in it who goes down (without the fall being reported) or pulls up at a drop ends it after the turn being said
  for (const over of [{ down: [true, true] }, { ponder: [true, true] }]) {
    const c2 = new Chatter(b, 9);
    const s2 = [];
    while (!s2.length) run(c2, DT, trio(), s2);
    run(c2, 60, trio(over), s2);
    assert.equal(turnsOf(s2).length, 1, JSON.stringify(over));
    assert.equal(c2.songCut, false, 'nothing is cut: the line being said ends');
  }
  // lines missing: the conversations that need them are never started, the others are
  const short = convoBank();
  delete short.howlau.convo;
  const cs = convosOf(run(new Chatter(short, 9), 3000, trio()));
  assert.equal(cs.length, 1);
  for (const c of cs) assert.deepEqual(sorted(CONVO_CAST[c.id].map((x) => NINE.indexOf(x))), sorted([NINE.indexOf('rootbeer'), NINE.indexOf('gent')]), 'only Rootbeer and Gent');
  const old = convoBank();
  for (const c of NINE) old[c].convo = CONVO_TRIO.includes(c) ? old[c].convo.slice(0, { rootbeer: 14, howlau: 11, gent: 20 }[c]) : undefined;
  const olds = convosOf(run(new Chatter(old, 9), 3000, trio()));
  assert.ok(olds.length >= 8 && olds.every((c) => c.id < 10), 'a bank from before the second batch still plays the first ten');
  const wrong = convoBank();
  for (const c of NINE) wrong[c].convo = wrong[c].convo.map((l) => ({ ...l, text: l.text + '!' }));
  assert.equal(turnsOf(run(new Chatter(wrong, 9), 400, trio())).length, 0, 'other words in the bank than in the table: none');
  assert.equal(turnsOf(run(new Chatter({}, 9), 400, trio())).length, 0);
});

test('a conversation never starts on top of something bigger, nor within a few seconds after it', () => {
  const ch = new Chatter(convoBank(), 21);
  run(ch, ch.convoDue - 0.5, trio()); // (half a second before it is due)
  const t0 = ch.now;
  ch.event({ type: 'shout', event: 'ranger', variant: 0, text: 'Slow down!', label: 'Ranger', dist: 10 });
  const said = run(ch, 40, trio());
  assert.equal(said[0].event, 'ranger');
  const first = turnsOf(said)[0];
  assert.ok(first && first.turn === 0);
  assert.ok(first.at >= t0 + 2 + CONVO.calm, `the conversation at ${first.at - t0} s after the shout`);
  assert.ok(first.at >= said[0].at + said[0].d + 7, "and after chat's quiet");
});

test('a fall cuts a conversation off: the line stops, the ouch is at once, the rest is abandoned', () => {
  for (const who of ['player', 0, 1]) {
    const ch = new Chatter(convoBank(), 4);
    const live = [];
    while (!live.length) run(ch, DT, trio(), live);
    assert.equal(live[0].event, 'convo');
    assert.ok(ch.convo, 'in the middle of a conversation');
    run(ch, 0.5, trio()); // half a second into its first line
    assert.equal(ch.speaking, true);
    ch.event({ type: 'crash', who, cause: 'rock' });
    assert.equal(ch.songCut, true, 'main.js is told to stop the sound');
    assert.equal(ch.convo, null);
    assert.equal(ch.speaking, false, 'the floor is free for the ouch');
    const t0 = ch.now;
    const after = run(ch, 150, trio());
    assert.equal(after[0].event, 'ouch');
    assert.equal(after[0].who, who);
    assert.ok(after[0].at - t0 < 0.05, 'at once');
    assert.equal(turnsOf(after).length, 0, 'no further turn, and the next conversation is minutes away');
  }
});

test('a line that will not be said never cuts a conversation: one on its cooldown, one nobody near can say', () => {
  const steep = { type: 'steep', phase: 'scrape', who: 'player' };
  const steepBank = () => {
    const b = convoBank();
    for (const c of NINE) for (const e of STEEP_EVENTS) b[c][e] = [0, 1].map((v) => ({ t: 50 + v * 2, d: 1.2, text: `${c} ${e} ${v}` }));
    return b;
  };
  // (the reviewer's repro: every steep face sends a scrape; the second inside its 20 s cooldown cut the talk and said nothing)
  for (const [label, before, ev, state] of [
    ['steep scrape on its cooldown', (ch) => ch.said.set('steepScrape', ch.now - 5), steep, trio()],
    ['a friend dropping in on its cooldown', (ch) => ch.said.set('dropGo', ch.now - 1), { type: 'dropGo', who: 1 }, trio()],
    ['a cheer with nobody in earshot', () => {}, { type: 'dropCheer' }, trio({ dist: [HEAR_DIST + 20, HEAR_DIST + 30] })],
  ]) {
    const ch = new Chatter(steepBank(), 4);
    const live = [];
    while (!live.length) run(ch, DT, trio(), live);
    assert.ok(ch.convo, label);
    run(ch, 0.5, state, live);
    before(ch);
    ch.event(ev);
    run(ch, DT, state, live);
    assert.equal(ch.songCut, false, `${label}: the line being said is not cut`);
    assert.ok(ch.convo, `${label}: the conversation goes on`);
    run(ch, WHOLE, state, live);
    const cs = convosOf(live);
    assert.equal(cs[0].turns.length, CONVOS[cs[0].id].length, `${label}: all of it`);
  }
  // the same scrape off its cooldown still cuts it, and is said at once
  const ch = new Chatter(steepBank(), 4);
  const live = [];
  while (!live.length) run(ch, DT, trio(), live);
  run(ch, 0.5, trio());
  ch.event(steep);
  assert.equal(ch.songCut, true);
  const after = run(ch, 10, trio());
  assert.equal(after[0].event, 'steepScrape');
  // between two turns (CONVO.gap) nothing is being said, so there is no line to cut short to make room, and the quiet a
  // friend dropping in needs (QUIET) is not there in the gap: it is not cut there for nothing. (Once the next turn starts,
  // cutting that turn does make the room: then it cuts, and is said.)
  const g = new Chatter(steepBank(), 4);
  const heard = [];
  while (!heard.length) run(g, DT, trio(), heard);
  while (g.now < g.convoUntil) run(g, DT, trio(), heard);
  assert.ok(g.convo && g.speaking, 'in the gap after the first turn');
  g.event({ type: 'dropGo', who: 1 });
  assert.ok(g.convo, 'not cut in the gap');
  assert.equal(g.songCut, false);
  run(g, WHOLE, trio(), heard);
  const gc = convosOf(heard);
  const go = heard.findIndex((l) => l.event === 'dropGo');
  assert.ok(gc[0].turns.length === CONVOS[gc[0].id].length || (go > 0 && heard[go - 1].event === 'convo'), 'all of it, or cut by the line that is then said');
});

test('anything else above the chat cuts it off too: a stranger, steep-drop talk; a near miss does not', () => {
  for (const ev of [{ type: 'shout', event: 'karen', variant: 1, text: 'This is a hiking trail!', label: 'Hiker', dist: 12 }, { type: 'dropGo', who: 1 }]) {
    const ch = new Chatter(convoBank(), 4);
    const live = [];
    while (!live.length) run(ch, DT, trio(), live);
    run(ch, 0.5, trio());
    ch.event(ev);
    assert.equal(ch.songCut, true, `${ev.type}: the line is cut`);
    const t0 = ch.now;
    const after = run(ch, 150, trio());
    assert.equal(after[0].event, ev.event || ev.type);
    assert.ok(after[0].at - t0 < 0.05, 'and what interrupted is said at once');
    assert.equal(turnsOf(after).length, 0, 'the rest is abandoned');
  }
  // a near miss's whoop only wants a quiet moment: it never interrupts
  const ch = new Chatter(convoBank(), 4);
  const said = [];
  while (!said.length) run(ch, DT, trio(), said);
  for (let i = 0; i < 12; i++) {
    ch.event({ type: 'nearMiss', who: 'player' });
    run(ch, 0.3, trio(), said);
  }
  run(ch, WHOLE, trio(), said);
  assert.equal(ch.songCut, false);
  const cs = convosOf(said);
  assert.equal(cs[0].turns.length, CONVOS[cs[0].id].length, 'all of it');
  assert.ok(said.slice(0, cs[0].turns.length).every((l) => l.event === 'convo'), 'nothing in between');
  // nor does a first passer-by's hello (it waits, like greet(), and is handed back if the talk outlasts FIRST_WAIT)
  const b = convoBank();
  b.hikerf = { oncoming: LINES.hiker.oncoming.map((text, i) => ({ t: 1 + i * 2, d: 1.1, text })) };
  const gc = new Chatter(b, 4);
  const heard = [];
  while (!heard.length) run(gc, DT, trio(), heard);
  gc.event({ type: 'greet', kind: 'hiker', voice: 'hikerf', mode: 'oncoming', variant: 0, text: LINES.hiker.oncoming[0], label: 'Hiker', from: { x: 0, z: 0 }, dist: () => 10 });
  run(gc, WHOLE, trio(), heard);
  assert.equal(gc.songCut, false, 'the hello cut the conversation');
  const gcs = convosOf(heard);
  assert.equal(gcs[0].turns.length, CONVOS[gcs[0].id].length, 'all of it');
  const hello = heard.find((l) => l.who === 'passer');
  assert.ok(hello ? hello.at >= gcs[0].turns[gcs[0].turns.length - 1].at : gc.missed.includes('hiker'), 'heard after it, or handed back');
});

test('while a conversation runs the chat keeps out of it; the menu or a pause ends it', () => {
  const ch = new Chatter(convoBank(), 4);
  const said = [];
  while (!said.length) run(ch, DT, trio(), said);
  ch.event({ type: 'passed', who: 0 });
  ch.event({ type: 'pushback' });
  run(ch, WHOLE + 20, trio(), said);
  const cs = convosOf(said);
  assert.equal(cs[0].turns.length, CONVOS[cs[0].id].length, 'all of it');
  const last = cs[0].turns.at(-1);
  for (const l of said) if (l.event !== 'convo') assert.ok(l.at >= last.at + last.d + 7, `${l.event} only in the quiet after it`);
  // paused in the middle of the next one
  const c2 = new Chatter(convoBank(), 4);
  const s2 = [];
  while (!s2.length) run(c2, DT, trio(), s2);
  run(c2, 1, trio({ riding: false }));
  assert.equal(c2.convo, null);
  assert.equal(turnsOf(run(c2, 150, trio())).length, 0, 'abandoned, not picked up again');
});

test('every conversation once before any again, never the same twice running; the same seed, the same ride', () => {
  const N = TRIO_IDS.length; // (the three's own ten, and one for each two of them)
  assert.ok(N >= 13, `${N} for the three`);
  const order = (seed, salt) => {
    const ch = new Chatter(convoBank(1), seed);
    if (salt != null) ch.setConvo(null, salt);
    const said = [];
    for (let t = 0; t < 300 * (2 * N + 3); t += 0.1) {
      const line = ch.update(0.1, trio());
      if (line) said.push({ ...line, at: ch.now });
    }
    return convosOf(said);
  };
  const a = order(8);
  assert.ok(a.length >= 2 * N, `${a.length} conversations`);
  const ids = a.map((c) => c.id);
  assert.deepEqual(sorted(ids.slice(0, N)), TRIO_IDS, 'the first round is all of theirs');
  assert.deepEqual(sorted(ids.slice(N, 2 * N)), TRIO_IDS, 'and the second');
  for (let i = 1; i < ids.length; i++) assert.notEqual(ids[i], ids[i - 1], `conversation ${ids[i]} twice running`);
  for (const c of a) assert.equal(c.turns.length, CONVOS[c.id].length);
  const again = order(8);
  assert.deepEqual(again.map((c) => [c.id, c.turns[0].at]), a.map((c) => [c.id, c.turns[0].at]), 'deterministic');
  const orders = new Set([1, 2, 3, 4, 5, 6].map((seed) => order(seed).slice(0, N).map((c) => c.id).join()));
  assert.ok(orders.size >= 5, 'another seed, another order');
  assert.notEqual(order(8, 12345).map((c) => c.id).join(), ids.join(), 'main.js salts it, so each visit starts on another one');
  // the bag outlives a ride: a new ride does not start the round again
  const ch = new Chatter(convoBank(1), 8);
  const seen = [];
  for (let ride = 0; ride < N; ride++) {
    ch.event({ type: 'start' });
    const cs = convosOf(run(ch, 130, trio()));
    assert.equal(cs.length, 1);
    seen.push(cs[0].id);
  }
  assert.equal(new Set(seen).size, N, `${N} rides, ${N} different conversations`);
});

test('?convo=0 turns conversations off, ?convo=3 plays the third about 5 s into the ride', () => {
  const off = new Chatter(convoBank(), 3);
  off.setConvo('0');
  assert.equal(turnsOf(run(off, 700, trio())).length, 0);
  const on = new Chatter(convoBank(), 3);
  on.setConvo('3');
  on.event({ type: 'start' });
  const said = run(on, 1500, trio());
  assert.equal(said[0].event, 'start', "the friends' hello comes first");
  const cs = convosOf(said);
  assert.equal(cs[0].id, 2);
  assert.ok(cs[0].turns[0].at >= CONVO.soon && cs[0].turns[0].at < CONVO.soon + 0.1, `at ${cs[0].turns[0].at} s`);
  assert.equal(cs[0].turns.length, CONVOS[2].length);
  assert.ok(cs.length >= 4 && cs.slice(1).every((c) => c.id !== 2), 'then the usual cycle, without that one');
  assert.ok(cs[1].turns[0].at - cs[0].turns.at(-1).at >= CONVO.again[0]);
  // the cast gate holds even when forced: with someone of its cast missing it is forgotten, and the usual cycle runs
  const other = new Chatter(convoBank(), 3);
  other.setConvo('3');
  const others = run(other, 60, trio({ player: 'michelle' }));
  assert.equal(turnsOf(others).length, 0);
  run(other, 400, trio({ player: 'michelle' }), others);
  const oc = convosOf(others);
  assert.ok(oc.length >= 1 && oc[0].turns[0].at >= CONVO.first[0] && oc.every((c) => castable('michelle', 'howlau', 'gent').includes(c.id)));
  // a new one by its number, for the riders it is between (it waits for their lines: sprites decode after the Ride tap)
  const n = CONVO_CAST.findIndex((c) => c.length === 2 && c.includes('pixie') && c.includes('ranger'));
  const late = {};
  const pr = new Chatter(late, 3);
  pr.setConvo(String(n + 1));
  const prs = run(pr, 12, trio({ player: 'pixie', friends: ['ranger', 'mannequin'] }));
  assert.equal(turnsOf(prs).length, 0, 'not before the lines are there');
  Object.assign(late, convoBank());
  run(pr, 30, trio({ player: 'pixie', friends: ['ranger', 'mannequin'] }), prs);
  assert.deepEqual(convosOf(prs)[0].turns.map((l) => [l.character, l.text]), CONVOS[n]);
  for (const mode of [null, '', 'abc', '99', '1.5x']) {
    const ch = new Chatter(convoBank(), 3);
    ch.setConvo(mode);
    const first = turnsOf(run(ch, 100, trio()))[0];
    assert.ok(first && first.at >= CONVO.first[0], `?convo=${mode}`);
  }
});

test('the conversations are recorded: every turn is in voices.json, word for word, after every older line of its speaker', async () => {
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  const { SCRIPTS, CONVO_FIRST, redoneSlots } = await import('../tools/voices.mjs');
  for (const c of NINE) {
    const want = convoLines(c);
    const list = voices[c].lines.convo;
    const redone = redoneSlots(c); // (re-recorded on 2026-12-12: at the end of the sprite, so left out of the order checks)
    assert.equal(list.length, want.length, `${c}: ${want.length} lines`);
    // (the lines recorded before the first conversations: anything recorded later, pile-up lines, comes after them)
    const firstConvo = SCRIPTS[c].events.indexOf('convo');
    const before = new Set(SCRIPTS[c].events.slice(0, firstConvo));
    const older = Object.entries(voices[c].lines).filter(([e]) => before.has(e)).flatMap(([e, l]) => l.filter((_, k) => !redone.has(`${e}#${k}`)));
    const end = Math.max(...older.map((l) => l.t + l.d));
    let prev = null;
    list.forEach((l, i) => {
      assert.equal(l.text, want[i], `${c} line ${i}`);
      assert.ok(l.d > 0.6 && l.d < 4.5, `${c} line ${i}: ${l.d} s`);
      if (redone.has(`convo#${i}`)) return;
      assert.ok(l.t >= (prev ? prev.t + prev.d + 0.1 : end), `${c} line ${i} at ${l.t}`);
      prev = l;
    });
    // the script the takes were read from (tools/voices.mjs takes them from CONVOS) has them in order, the first
    // CONVO_FIRST conversations' as one block after the older lines; and the script is the sprite's order: from that
    // block on, its k-th line of an event is voices.json's k-th of that event, word for word, each later than the last
    assert.deepEqual(SCRIPTS[c].lines.filter((_, i) => SCRIPTS[c].events[i] === 'convo'), want);
    const first = convoLines(c, 0, CONVO_FIRST);
    assert.deepEqual(SCRIPTS[c].lines.slice(firstConvo, firstConvo + first.length), first);
    assert.equal(SCRIPTS[c].events.length, SCRIPTS[c].lines.length);
    const seen = {};
    let t = -1;
    SCRIPTS[c].events.forEach((e, i) => {
      const k = (seen[e] = (seen[e] ?? -1) + 1);
      if (i < firstConvo) return;
      const l = voices[c].lines[e]?.[k];
      assert.ok(l, `${c}: script line ${i} (${e} ${k}) is in voices.json`);
      assert.equal(l.text, SCRIPTS[c].lines[i], `${c} line ${i}`);
      if (redone.has(`${e}#${k}`)) return;
      assert.ok(l.t > t, `${c} line ${i} at ${l.t}: after the one before`);
      t = l.t;
    });
  }
  for (const [id, v] of Object.entries(voices)) if (!NINE.includes(id)) assert.ok(!v.lines.convo, `${id} has no conversation lines`);
  // and with the real lines as the bank, every conversation plays whole for its cast, by its number
  const lines = Object.fromEntries(Object.entries(voices).map(([id, v]) => [id, v.lines]));
  for (const [i, script] of CONVOS.entries()) {
    const ch = new Chatter(lines, 2);
    ch.setConvo(String(i + 1));
    const [player, f0, f1 = ''] = [...CONVO_CAST[i]].reverse();
    const cs = convosOf(run(ch, 40, trio({ player, friends: [f0, f1], dist: [6, f1 ? 9 : Infinity], trip: CONVO_ZONE[i] === 'trip' ? 'grove' : undefined, ring: { ring: 'there', ringGone: 'gone' }[CONVO_ZONE[i]] })));
    assert.deepEqual(cs[0].turns.map((l) => [l.character, l.text]), script, `conversation ${i + 1}`);
    const long = cs[0].turns.at(-1).at + cs[0].turns.at(-1).d - cs[0].turns[0].at;
    assert.ok(long > 4 && long < 25, `conversation ${i + 1} takes ${long} s`);
  }
});

// --- steep faces (docs/features/tail-drag.md; the owner: "The riders should be saying something about that as well on these
// steeps."). Recorded 2026-12-03 (STEEP_LINES in tools/voices.mjs, appended to the sprites; docs/voices.md).
test('the steep lines are recorded: STEEP_LINES of each of the nine in voices.json word for word, in recording order, after the taunt lines, as in the script', async () => {
  const { STEEP_LINES, SCRIPTS, redoneSlots } = await import('../tools/voices.mjs');
  const { STEEP_EVENTS, TAUNT_EVENTS } = await import('../src/chatter.js');
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(STEEP_LINES).sort(), ['bolt', 'gent', 'howlau', 'mannequin', 'michelle', 'pixie', 'ranger', 'rootbeer', 'trooper']);
  for (const [c, evs] of Object.entries(STEEP_LINES)) {
    const redone = redoneSlots(c); // (re-recorded on 2026-12-12, at the end of the sprite: left out of the order check)
    const taunts = TAUNT_EVENTS.flatMap((e) => voices[c].lines[e].filter((_, k) => !redone.has(`${e}#${k}`)));
    let t = Math.max(...taunts.map((l) => l.t + l.d));
    const want = [];
    for (const e of STEEP_EVENTS) {
      assert.ok(evs[e]?.length >= 1, `${c} ${e}`);
      assert.deepEqual((voices[c].lines[e] || []).map((l) => l.text), evs[e], `${c} ${e}`);
      want.push(...evs[e]);
      for (const l of voices[c].lines[e]) {
        assert.ok(l.d > 0.5 && l.d < 4.5, `${c} ${e}: ${l.d} s`);
        assert.ok(l.t >= t, `${c} ${e} "${l.text}" at ${l.t}: after the line before`);
        t = l.t + l.d;
      }
    }
    // the script has them in this order (events and lines one to one)
    assert.deepEqual(SCRIPTS[c].lines.filter((_, i) => STEEP_EVENTS.includes(SCRIPTS[c].events[i])), want, `${c}: the script's steep lines`);
    assert.equal(SCRIPTS[c].events.length, SCRIPTS[c].lines.length);
  }
});

test('the re-recorded lines (REDONE, 2026-12-12) are the newest audio of each sprite but for the ring world lines: every one has its script text and sits after every older line', async () => {
  const { CONVO_RING, RING_EVENTS } = await import('../src/chatter.js');
  const { REDONE, SCRIPTS, redoneSlots, EL_VOICES } = await import('../tools/voices.mjs');
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(REDONE).sort(), ['bolt', 'gent', 'michelle', 'mannequin', 'rootbeer', 'trooper'].sort());
  for (const [c, idx] of Object.entries(REDONE)) {
    const slots = redoneSlots(c);
    assert.equal(slots.size, idx.length, `${c}: every re-recorded line has its own slot`);
    const all = Object.entries(voices[c].lines).flatMap(([e, list]) => list.map((l, k) => ({ l, redone: slots.has(`${e}#${k}`) })));
    const newer = new Set([...RING_EVENTS.flatMap((e) => voices[c].lines[e]), ...voices[c].lines.convo.slice(convoLines(c, 0, CONVO_RING).length)]); // (recorded 2026-12-25)
    const rest = Math.max(...all.filter((x) => !x.redone && !newer.has(x.l)).map((x) => x.l.t + x.l.d));
    const mine = all.filter((x) => x.redone).map((x) => x.l);
    assert.equal(mine.length, idx.length, c);
    assert.ok(mine.every((l) => l.t >= rest - 0.05), `${c}: re-recorded lines come after every older line`);
    assert.ok([...newer].every((l) => mine.every((m) => l.t > m.t)), `${c}: the ring world lines after them`);
    mine.forEach((l) => assert.ok(l.d > 0.1 && l.d < 4.5, `${c} "${l.text}": ${l.d} s`));
    idx.forEach((j) => assert.ok(SCRIPTS[c].lines[j], `${c} script line ${j}`));
    assert.ok(EL_VOICES[c], `${c} has an ElevenLabs voice`);
  }
});

// The cap (37e1418, then 2,000,000 B) dates from whole-sprite decoding (~0.5 MB of memory a line). Since voiceslice.js a
// sprite is held compressed only (one per rider on the ride) and its lines decoded one at a time into an 8 MB LRU; the
// service worker stores a file only when the game fetches it (no precache). What the cap still bounds: the download
// for a rider on the ride, the compressed bytes held, and the whole-decode fallback (a sprite whose cut will not
// decode): at 56 kbps 3,000,000 B is ~430 s, ~82 MB float32 at 48 kHz. Raised 2026-12-12 (the owner: "Voice caps can
// always be raised.") for Gent's and Michelle's trip lines. docs/features/voices.md "Sprite size".
test('every voice sprite stays at or under 3,000,000 bytes', () => {
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  for (const [id, v] of Object.entries(voices)) {
    const size = readFileSync(new URL('../public/assets/' + v.file, import.meta.url)).length;
    assert.ok(size <= 3_000_000, `${id}: ${size} bytes`);
  }
});

test('steep faces with the recorded lines: a friend calls the scrape and cheers the clear, the player shouts the drop-in, a tail fall gets steepFall; sparse', async () => {
  const { STEEP_EVENTS } = await import('../src/chatter.js');
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  const lines = () => Object.fromEntries(Object.entries(voices).map(([id, v]) => [id, v.lines]));
  const state = riding({ player: 'rootbeer', friends: ['howlau', 'gent'] });
  const steep = (said) => said.filter((l) => STEEP_EVENTS.includes(l.event));
  const ch = new Chatter(lines(), 5);
  run(ch, 1, state);
  ch.event({ type: 'steep', phase: 'scrape', who: 'player' });
  let s = steep(run(ch, 4, state));
  assert.equal(s.length, 1);
  assert.equal(s[0].event, 'steepScrape');
  assert.ok(['howlau', 'gent'].includes(s[0].character), `a friend calls it: ${s[0].character}`);
  assert.ok(STEEP_LINES_OF(voices, s[0].character, 'steepScrape').includes(s[0].text));
  // a second scrape inside the cooldown (20 s) says nothing
  run(ch, 4, state);
  ch.event({ type: 'steep', phase: 'scrape', who: 'player' });
  assert.deepEqual(steep(run(ch, 4, state)), [], 'scrape cooldown');
  ch.event({ type: 'steep', phase: 'dropin', who: 'player' });
  s = steep(run(ch, 4, state));
  assert.equal(s.length, 1);
  assert.equal(s[0].event, 'steepCommit');
  assert.equal(s[0].character, 'rootbeer', "the player's own rider commits");
  assert.equal(s[0].who, 'player');
  run(ch, 4, state);
  ch.event({ type: 'steep', phase: 'clear', who: 'player' });
  s = steep(run(ch, 6, state));
  assert.equal(s.length, 1);
  assert.equal(s[0].event, 'steepClear');
  assert.ok(['howlau', 'gent'].includes(s[0].character));
  run(ch, 4, state);
  ch.event({ type: 'crash', who: 'player', cause: 'tail' });
  const fall = run(ch, 6, state).filter((l) => l.character !== 'rootbeer');
  assert.equal(fall[0].event, 'steepFall', 'a tail fall: the steep line, not the ordinary one');
  assert.ok(['howlau', 'gent'].includes(fall[0].character));
  // turned in a quick stop's slam (cause 'tail', physics.js QS_LOCK): no steep face, so the ordinary line, not steepFall
  const slamCh = new Chatter(lines(), 5);
  run(slamCh, 1, state);
  slamCh.event({ type: 'crash', who: 'player', cause: 'tail', slam: true });
  assert.ok(!slamCh.steepAfter, 'a slam fall waits for no steep line');
  assert.ok(!run(slamCh, 12, state).some((l) => l.event === 'steepFall'), 'never steepFall');

  // solo: nobody to call the scrape or cheer, only the player's own drop-in shout
  const solo = riding({ player: 'rootbeer', friends: [], dist: [], down: [] });
  const one = new Chatter(lines(), 5);
  run(one, 1, solo);
  const heard = [];
  for (const phase of ['dropin', 'scrape', 'clear']) {
    one.event({ type: 'steep', phase, who: 'player' });
    heard.push(...steep(run(one, 6, solo)));
  }
  assert.deepEqual(heard.map((l) => [l.character, l.event]), [['rootbeer', 'steepCommit']]);

  // a friend whose bank lacks an event is never picked for it; with only such friends, nothing is queued
  const bank = lines();
  bank.gent = { ...bank.gent };
  delete bank.gent.steepScrape;
  for (let k = 0; k < 6; k++) {
    const c = new Chatter(bank, 11 + k);
    const st = riding({ player: 'michelle', friends: ['gent', 'howlau'] });
    run(c, 1, st);
    c.event({ type: 'steep', phase: 'scrape', who: 'player' });
    const got = steep(run(c, 4, st));
    assert.deepEqual(got.map((l) => l.character), ['howlau'], `seed ${11 + k}`);
  }
  const lone = new Chatter(bank, 3);
  const gentOnly = riding({ player: 'michelle', friends: ['gent'], dist: [6], down: [false] });
  run(lone, 1, gentOnly);
  lone.event({ type: 'steep', phase: 'scrape', who: 'player' });
  assert.equal(lone.queue.filter((q) => q.event === 'steepScrape').length, 0, 'nothing queued');
});

/** The recorded texts of one character's event. */
function STEEP_LINES_OF(voices, c, e) {
  return (voices[c].lines[e] || []).map((l) => l.text);
}

// --- the commit line (the owner, 2026-12-03: "ANd the commit line is someone yelling it as you start the downhill or
// commenting after your fall that you didn't commit, so before is ok and after a fall is over and a bit of a delay is ok as
// well"). steepCommit is the player's own shout at the drop-in (physics.js onTail('dropin')), never during the scrape or a
// fall; after a tail fall a friend's steepFall ("Gotta commit!") once the player is back up, STEEP_AFTER s later.
const voicesBank = () => {
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  return Object.fromEntries(Object.entries(voices).map(([id, v]) => [id, v.lines]));
};
const trioSteep = (over = {}) => riding({ player: 'rootbeer', friends: ['howlau', 'gent'], ...over });

test('the commit line: the drop-in is shouted by the player\'s own rider, before the tail drags', () => {
  const ch = new Chatter(voicesBank(), 5);
  run(ch, 3, trioSteep());
  const t0 = ch.now;
  ch.event({ type: 'steep', phase: 'dropin', who: 'player' });
  const said = run(ch, 3, trioSteep()).filter((l) => l.event === 'steepCommit');
  assert.equal(said.length, 1, 'said at the drop-in');
  assert.equal(said[0].who, 'player');
  assert.equal(said[0].character, 'rootbeer');
  assert.ok(said[0].at - t0 <= 1.5, `promptly: ${(said[0].at - t0).toFixed(2)} s`);
});

test('the commit line: never during the scrape (nor for the old mid-face commit), never during the fall', () => {
  // the scrape arriving before the shout is said: the shout is dropped, the friend calls the scrape
  const a = new Chatter(voicesBank(), 5);
  run(a, 3, trioSteep());
  a.event({ type: 'steep', phase: 'dropin', who: 'player' });
  a.event({ type: 'steep', phase: 'scrape', who: 'player' });
  let said = run(a, 5, trioSteep({ scraping: true }));
  assert.ok(!said.some((l) => l.event === 'steepCommit'), said.map((l) => l.event).join());
  assert.ok(said.some((l) => l.event === 'steepScrape'));
  // the tail dragging (main.js chatState.scraping) when its turn comes: not said
  const b = new Chatter(voicesBank(), 5);
  run(b, 3, trioSteep());
  b.event({ type: 'steep', phase: 'dropin', who: 'player' });
  said = run(b, 3, trioSteep({ scraping: true }));
  assert.ok(!said.some((l) => l.event === 'steepCommit'));
  // a scrape cleared mid-face ('commit', what physics.js used to raise) says nothing now
  const c = new Chatter(voicesBank(), 5);
  run(c, 3, trioSteep());
  c.event({ type: 'steep', phase: 'commit', who: 'player' });
  assert.deepEqual(run(c, 4, trioSteep()).filter((l) => STEEP_EVENTS.includes(l.event)), []);
  // dropped in and fell at once: nothing of the commit while down
  const d = new Chatter(voicesBank(), 5);
  run(d, 3, trioSteep());
  d.event({ type: 'steep', phase: 'dropin', who: 'player' });
  d.event({ type: 'crash', who: 'player', cause: 'tail' });
  said = run(d, 4, trioSteep({ crashed: true }));
  assert.ok(!said.some((l) => l.event === 'steepCommit' || l.event === 'steepFall'), said.map((l) => l.event).join());
});

test('the commit line after a tail fall: a friend, once the fall is over and a moment after, never the player', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const ch = new Chatter(voicesBank(), seed);
    run(ch, 3, trioSteep());
    ch.event({ type: 'crash', who: 'player', cause: 'tail' });
    const down = 4.5; // s the player is down (the ragdoll, the fade, the respawn)
    const t0 = ch.now;
    const said = run(ch, 12, (now) => trioSteep({ crashed: now - t0 < down }));
    const during = said.filter((l) => l.at - t0 < down);
    assert.ok(!during.some((l) => l.who !== 'player'), `seed ${seed}: no friend's remark during the fall: ${during.map((l) => l.event).join()}`);
    const after = said.filter((l) => l.event === 'steepFall');
    assert.equal(after.length, 1, `seed ${seed}: one remark`);
    const late = after[0].at - (t0 + down);
    assert.ok(late >= 1.5 && late <= 4, `seed ${seed}: ${late.toFixed(2)} s after getting up`);
    assert.notEqual(after[0].who, 'player');
    assert.ok(['howlau', 'gent'].includes(after[0].character));
    assert.ok(!said.some((l) => l.event === 'steepCommit'));
  }
  // solo: nobody to say it
  const one = new Chatter(voicesBank(), 2);
  const solo = (over = {}) => riding({ player: 'rootbeer', friends: [], dist: [], down: [], ...over });
  run(one, 3, solo());
  one.event({ type: 'crash', who: 'player', cause: 'tail' });
  const t1 = one.now;
  assert.ok(!run(one, 10, (now) => solo({ crashed: now - t1 < 3 })).some((l) => l.who !== 'player'));
});

test('the commit line: not after a fall of any other cause; a second fall drops a remark still waiting, which holds off a conversation', () => {
  for (const cause of ['rock', 'nosedive', 'rut', 'water', 'landing']) {
    const ch = new Chatter(voicesBank(), 3);
    run(ch, 3, trioSteep());
    ch.event({ type: 'crash', who: 'player', cause });
    const t0 = ch.now;
    const said = run(ch, 12, (now) => trioSteep({ crashed: now - t0 < 3 }));
    assert.ok(!said.some((l) => l.event === 'steepFall' || l.event === 'steepCommit'), `${cause}: ${said.map((l) => l.event).join()}`);
  }
  // a second fall (a pile-up too) drops a remark still waiting
  for (const cause of ['rock', 'pileup']) {
    const ch = new Chatter(voicesBank(), 3);
    run(ch, 3, trioSteep());
    ch.event({ type: 'crash', who: 'player', cause: 'tail' });
    run(ch, 1, trioSteep({ crashed: true }));
    ch.event({ type: 'crash', who: 'player', cause, into: cause === 'pileup' ? 0 : undefined });
    const t0 = ch.now;
    const said = run(ch, 12, (now) => trioSteep({ crashed: now - t0 < 3 }));
    assert.ok(!said.some((l) => l.event === 'steepFall'), `${cause}: ${said.map((l) => l.event).join()}`);
  }
  // pending, it keeps a conversation from starting (one would be cut off one line in)
  const cv = new Chatter(voicesBank(), 3);
  run(cv, 3, trioSteep());
  cv.event({ type: 'crash', who: 'player', cause: 'tail' });
  run(cv, 8, trioSteep({ crashed: true }));
  assert.ok(cv.hotUntil > cv.now + 2, 'no conversation while the remark waits');
});

// --- the mushroom trip's talk (chatter.js TRIP; docs/features/mushroom-trip.md, "The talk"). The owner: "And yes the
// dialog never mentions they did drugs, just they are finding it trippy and such."
test('the trip lines never mention drugs: every TRIP_LINES line, trip conversation and recorded text passes TRIP_BANNED', async () => {
  const { TRIP_LINES, TRIP_BANNED, TRIP_EVENTS } = await import('../src/chatter.js');
  const texts = [];
  for (const [c, ev] of Object.entries(TRIP_LINES)) {
    assert.ok(NINE.includes(c), c);
    for (const [e, list] of Object.entries(ev)) {
      assert.ok(TRIP_EVENTS.includes(e), `${c} ${e}`);
      texts.push(...list);
    }
  }
  const zoned = Object.keys(CONVO_ZONE).map(Number).filter((i) => CONVO_ZONE[i] === 'trip');
  assert.deepEqual(zoned, [56, 57, 58]);
  for (const i of zoned) texts.push(...CONVOS[i].map(([, t]) => t));
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  for (const v of Object.values(voices)) for (const [e, list] of Object.entries(v.lines)) if (TRIP_EVENTS.includes(e)) texts.push(...list.map((l) => l.text));
  assert.ok(texts.length >= 40, `${texts.length} lines`);
  for (const t of texts) for (const re of TRIP_BANNED) assert.ok(!re.test(t), `"${t}" matches ${re}`);
  // the list itself bites (whole words, any case), and leaves the owner's own "trippy" and the mushrooms alone
  for (const bad of ['Are we high?', 'The shrooms kicked in', 'I ate one', 'This TRIP is wild', 'wearing off', 'magic mushrooms']) assert.ok(TRIP_BANNED.some((re) => re.test(bad)), bad);
  for (const ok of ['So trippy!', 'Giant mushrooms!', 'Highway', 'The trees are huge']) assert.ok(!TRIP_BANNED.some((re) => re.test(ok)), ok);
});

test('every rider has all five trip lines recorded, word for word (Gent and Michelle too, since the 3,000,000 B cap)', async () => {
  const { TRIP_LINES, TRIP_EVENTS } = await import('../src/chatter.js');
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  for (const c of NINE) {
    for (const e of TRIP_EVENTS) {
      assert.ok(TRIP_LINES[c]?.[e]?.length >= 1, `${c} ${e} in TRIP_LINES`);
      assert.deepEqual((voices[c].lines[e] || []).map((l) => l.text), TRIP_LINES[c][e], `${c} ${e} in voices.json`);
      for (const l of voices[c].lines[e]) assert.ok(l.d > 0.5 && l.d < 4.5, `${c} ${e}: ${l.d} s`);
    }
  }
});

/** A trio bank with every trip line (one per event) and every conversation line. */
function tripBank() {
  const b = convoBank();
  for (const c of NINE) for (const e of ['tripField', 'tripColor', 'tripHuge', 'tripAnimals', 'tripOut']) b[c][e] = [{ t: 300, d: 1.5, text: `${c} ${e}` }];
  return b;
}
/** The player's place by game time: out, the field (whole 6 s in), band, grove (`grove` s long), exit, tail, out again. */
const tripRide = (t0, grove = 50) => (now) => {
  const t = now - t0;
  const trip = t < 0 ? 'out' : t < 30 ? 'field' : t < 37 ? 'band' : t < 37 + grove ? 'grove' : t < 44 + grove ? 'exit' : t < 54 + grove ? 'tail' : 'out';
  return { trip, tripThick: trip === 'out' ? 0 : trip === 'field' ? Math.min(1, t / 6) : 1 };
};
const tripState = (over, place) => trio({ ...over, ...place });

test('the trip: one line of each on its edge, once a trip, sparse; a zoned conversation or the animals line, never both', () => {
  const zoned = new Set(Object.keys(CONVO_ZONE).map(Number).filter((i) => CONVO_ZONE[i] === 'trip'));
  for (const seed of [7, 1, 2, 3, 11, 23, 42]) for (const [player, f0, f1] of [['rootbeer', 'howlau', 'gent'], ['pixie', 'ranger', 'bolt'], ['michelle', 'trooper', 'mannequin'], ['gent', 'michelle', 'trooper']]) {
    const who = { player, friends: [f0, f1] };
    const ch = new Chatter(tripBank(), seed);
    ch.setConvo('0'); // (no ordinary conversation in the way first)
    run(ch, 20, trio(who));
    ch.setConvo(null);
    ch.convoDue = Infinity; // (and none due after: only the trip's)
    const t0 = ch.now + 5;
    const place = tripRide(t0);
    const said = run(ch, 130, (now) => tripState(who, place(now)));
    const trip = said.filter((l) => l.event.startsWith('trip'));
    const ev = trip.map((l) => l.event);
    const tag = `seed ${seed}, ${player}: ${ev}`;
    for (const e of ['tripField', 'tripColor', 'tripHuge', 'tripOut']) assert.equal(ev.filter((x) => x === e).length, 1, `${e} once (${tag})`);
    for (const l of trip) assert.notEqual(l.who, 'player', 'friends say them');
    const at = (e) => trip.find((l) => l.event === e).at;
    assert.ok(place(at('tripField')).tripThick >= 0.9, 'the field line once the field is whole');
    assert.equal(place(at('tripOut') - 0.5).trip, 'out', 'the way-out line past the field');
    const cs = convosOf(said);
    const can = [...zoned].filter((i) => CONVO_CAST[i].every((c) => [player, f0, f1].includes(c)));
    const animals = ev.filter((x) => x === 'tripAnimals').length;
    assert.equal(cs.length + animals, 1, `a conversation or the animals line (${tag})`);
    if (can.length) assert.ok(cs.length === 1 && can.includes(cs[0].id), `the trip conversation (${tag})`);
    for (const c of cs) assert.equal(place(c.turns[0].at).trip, 'grove', 'starts in the grove');
    assert.ok(trip.length + cs.length <= 5, `${trip.length} lines, ${cs.length} conversations`);
    // a second ride through (out first) is a new trip: its lines come again
    const place2 = tripRide(ch.now + 5);
    const again = run(ch, 130, (now) => tripState(who, place2(now))).filter((l) => l.event === 'tripHuge');
    assert.equal(again.length, 1, 'the next trip');
  }
});

test('the trip: solo, the player says the one line (tripHuge); no trip, nothing changes; zoned conversations never outside it', () => {
  // solo
  const ch = new Chatter(tripBank(), 3);
  const place = tripRide(10);
  const said = run(ch, 140, (now) => tripState({ friends: ['', ''], dist: [Infinity, Infinity] }, place(now)));
  const trip = said.filter((l) => l.event.startsWith('trip'));
  assert.deepEqual(trip.map((l) => [l.event, l.who]), [['tripHuge', 'player']]);
  assert.equal(turnsOf(said).length, 0);
  // no trip (s.trip absent or 'out'): the very same lines as before, and never a zoned conversation
  const plain = (trip) => run(new Chatter(tripBank(), 9), 1500, trio(trip ? { trip } : {})).map((l) => [l.event, l.text, Math.round(l.at * 100)]);
  const a = plain(null);
  assert.deepEqual(plain('out'), a);
  assert.ok(a.some((l) => l[0] === 'convo'), 'ordinary conversations play');
  const ids = convosOf(run(new Chatter(tripBank(), 9), 3000, trio())).map((c) => c.id);
  assert.ok(ids.length >= 5 && ids.every((i) => !CONVO_ZONE[i]), `${ids}`);
  // ?convo=57 (a zoned one) waits for the grove
  const forced = new Chatter(tripBank(), 4);
  forced.setConvo('57');
  assert.equal(turnsOf(run(forced, 60, trio())).length, 0, 'not outside the trip');
  const p1 = tripRide(forced.now + 1);
  const cs = convosOf(run(forced, 120, (now) => tripState({}, p1(now))));
  assert.equal(cs.length, 1);
  assert.equal(cs[0].id, 56);
  // inside the trip, no ordinary conversation starts, even one long due
  const busy = new Chatter(tripBank(), 6);
  busy.setConvo('0');
  run(busy, 5, trio());
  busy.setConvo(null);
  busy.convoDue = 0;
  const inside = run(busy, 300, trio({ friends: ['howlau', 'michelle'], trip: 'band', tripThick: 1 }));
  assert.equal(turnsOf(inside).length, 0);
});

// --- the ring world's talk (chatter.js RING; docs/features/ringworld.md). The owner: "Yes, have some reactions to it.  I am thinking they
// are just trippin again and seeing things."
test('the ring lines: every rider has two for the first sight and one for once it is gone, recorded word for word; never drugs', async () => {
  const { RING_LINES, RING_EVENTS, RING_BANNED, TRIP_BANNED } = await import('../src/chatter.js');
  const voices = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(RING_LINES).sort(), [...NINE].sort());
  const zoned = Object.keys(CONVO_ZONE).map(Number).filter((i) => CONVO_ZONE[i] !== 'trip');
  assert.deepEqual(zoned, [59, 60, 61, 62, 63, 64, 65, 66, 67, 68]);
  const texts = zoned.flatMap((i) => CONVOS[i].map(([, t]) => t));
  for (const c of NINE) {
    assert.deepEqual(Object.keys(RING_LINES[c]), RING_EVENTS);
    assert.deepEqual([RING_LINES[c].ringSee.length, RING_LINES[c].ringGone.length], [2, 1], c);
    for (const e of RING_EVENTS) {
      assert.deepEqual((voices[c].lines[e] || []).map((l) => l.text), RING_LINES[c][e], `${c} ${e} in voices.json`);
      for (const l of voices[c].lines[e]) assert.ok(l.d > 0.5 && l.d < 4.5, `${c} ${e}: ${l.d} s`);
      texts.push(...RING_LINES[c][e]);
    }
  }
  for (const t of texts) for (const re of RING_BANNED) assert.ok(!re.test(t), `"${t}" matches ${re}`);
  // the trip's rule in full, but for the owner's own "seeing things"
  assert.equal(RING_BANNED.length, TRIP_BANNED.length - 1);
  assert.ok(!RING_BANNED.some((re) => re.test("We're seeing things again.")));
  for (const bad of ['Are we high?', 'The shrooms kicked in', 'I ate one', 'magic mushrooms']) assert.ok(RING_BANNED.some((re) => re.test(bad)), bad);
});

function ringBank() {
  const b = tripBank();
  for (const c of NINE) for (const e of ['ringSee', 'ringGone']) b[c][e] = [{ t: 330, d: 2, text: `${c} ${e}` }];
  return b;
}
/** What main.js passes by game time: there from `t0`, going at 40 s, gone at 45 s, away at 80 s. */
const ringRideBy = (t0) => (now) => {
  const t = now - t0;
  return { ring: t < 0 ? '' : t < 40 ? 'there' : t < 45 ? 'edge' : t < 80 ? 'gone' : '' };
};

test('the ring world: a friend at first sight, a conversation, then one thing once it is gone; once a visit', () => {
  for (const seed of [7, 1, 2, 3, 11, 23]) for (const [player, f0, f1] of [['rootbeer', 'howlau', 'gent'], ['pixie', 'michelle', 'bolt'], ['ranger', 'trooper', 'mannequin'], ['gent', 'michelle', 'trooper']]) {
    const who = { player, friends: [f0, f1] };
    const ch = new Chatter(ringBank(), seed);
    ch.setConvo('0');
    run(ch, 20, trio(who));
    ch.setConvo(null);
    ch.convoDue = Infinity; // (none of the ordinary ones: only the place's)
    for (let visit = 0; visit < 2; visit++) {
      const t0 = ch.now + 5;
      const place = ringRideBy(t0);
      const said = run(ch, 100, (now) => trio({ ...who, ...place(now) }));
      const ring = said.filter((l) => l.event.startsWith('ring'));
      const cs = convosOf(said);
      const tag = `seed ${seed}, ${player}, visit ${visit}: ${ring.map((l) => l.event)} ${cs.map((c) => c.id)}`;
      const see = ring.filter((l) => l.event === 'ringSee');
      assert.equal(see.length, 1, tag);
      assert.notEqual(see[0].who, 'player', tag);
      assert.ok(see[0].at - t0 < 8, `${tag}: ${(see[0].at - t0).toFixed(1)} s after it shows`);
      const can = (zone) => CONVOS.some((_, i) => CONVO_ZONE[i] === zone && CONVO_CAST[i].every((c) => [player, f0, f1].includes(c)));
      const had = (zone) => cs.filter((c) => CONVO_ZONE[c.id] === zone);
      assert.equal(had('ring').length, can('ring') ? 1 : 0, tag);
      assert.equal(had('ringGone').length, can('ringGone') ? 1 : 0, tag);
      assert.equal(ring.filter((l) => l.event === 'ringGone').length, can('ringGone') ? 0 : 1, `${tag}: a conversation or the line`);
      for (const c of had('ring')) assert.equal(place(c.turns[0].at).ring, 'there');
      for (const c of had('ringGone')) assert.equal(place(c.turns[0].at).ring, 'gone');
      for (const l of ring.filter((x) => x.event === 'ringGone')) assert.equal(place(l.at).ring, 'gone');
    }
  }
});

test('the ring world: solo, the player says both; it gives way to a crash; a ride without it is as it was', () => {
  const alone = { friends: ['', ''], dist: [Infinity, Infinity] };
  const ch = new Chatter(ringBank(), 3);
  const said = run(ch, 120, (now) => trio({ ...alone, ...ringRideBy(10)(now) }));
  assert.deepEqual(said.filter((l) => l.event.startsWith('ring')).map((l) => [l.event, l.who]), [['ringSee', 'player'], ['ringGone', 'player']]);
  assert.equal(turnsOf(said).length, 0);
  // down as it shows: nothing until up again
  const down = new Chatter(ringBank(), 3);
  const late = run(down, 60, (now) => trio({ ...alone, ring: 'there', crashed: now < 20 })).filter((l) => l.event === 'ringSee');
  assert.equal(late.length, 1);
  assert.ok(late[0].at >= 20, `${late[0].at}`);
  // it is there before the voices have loaded (the ride starts at it): said once they have
  const lateBank = new Chatter({}, 3);
  assert.equal(run(lateBank, 6, trio({ ...alone, ring: 'there' })).length, 0);
  lateBank.bank = ringBank();
  assert.deepEqual(run(lateBank, 20, trio({ ...alone, ring: 'there' })).filter((l) => l.event.startsWith('ring')).map((l) => l.event), ['ringSee']);
  // a crash with a line on its way: the crash is what is heard
  const fall = new Chatter(ringBank(), 5);
  run(fall, 3, trio(alone));
  run(fall, 0.5, trio({ ...alone, ring: 'there' }));
  fall.event({ type: 'crash', who: 'player', cause: 'rock' });
  const after = run(fall, 2.5, trio({ ...alone, ring: 'there', crashed: true }));
  assert.ok(!after.some((l) => l.event === 'ringSee'), after.map((l) => l.event).join());
  // ruts in the wood it goes in: the player's Rootbeer sings after the place has been talked about, not over it
  const bank = ringBank();
  bank.rootbeer.rutsong = [{ t: 340, d: 5, text: 'rut song' }];
  const rut = run(new Chatter(bank, 3), 85, (now) => trio({ ...alone, ...ringRideBy(5)(now), inRut: now > 35 })).filter((l) => /^ring|rutsong/.test(l.event));
  assert.deepEqual(rut.map((l) => l.event), ['ringSee', 'ringGone', 'rutsong']);
  assert.ok(rut[1].at < 5 + 45 + 4, `gone at 50 s, said at ${rut[1].at.toFixed(1)}`);
  // no ring (absent or ''): the very same lines, and never one of its conversations
  const plain = (over) => run(new Chatter(ringBank(), 9), 1500, trio(over)).map((l) => [l.event, l.text, Math.round(l.at * 100)]);
  const a = plain({});
  assert.deepEqual(plain({ ring: '' }), a);
  assert.ok(!a.some((l) => l[0].startsWith('ring')));
  const ids = convosOf(run(new Chatter(ringBank(), 9), 3000, trio())).map((c) => c.id);
  assert.ok(ids.length >= 5 && ids.every((i) => !CONVO_ZONE[i]), `${ids}`);
});
