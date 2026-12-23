// The title screen's steps (src/menuflow.js): rider, friends, ride settings, then Let's ride.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, nextStep, backStep, parseStep, firstStep, toggleFriend, parseFriends, MAX_FRIENDS, friendsText, startLabel, navFor, cycle } from '../src/menuflow.js';

test('the steps are the owner’s order: rider, friends, ride settings, then ride', () => {
  assert.deepEqual(STEPS, ['rider', 'friends', 'settings', 'ride']);
});

test('next and back stay inside the steps', () => {
  assert.equal(nextStep(0), 1);
  assert.equal(nextStep(3), 3);
  assert.equal(backStep(0), 0);
  assert.equal(backStep(3), 2);
  assert.equal(nextStep(-5), 0);
  assert.equal(backStep(99), 3);
});

test('?step= takes 1 to 4 or a name; junk is ignored', () => {
  assert.equal(parseStep('1'), 0);
  assert.equal(parseStep('4'), 3);
  assert.equal(parseStep('friends'), 1);
  assert.equal(parseStep('Settings'), 2);
  for (const bad of ['0', '5', 'x', '', null, undefined, '2.5', '-1']) assert.equal(parseStep(bad), null, String(bad));
});

test('where the title screen opens', () => {
  assert.equal(firstStep({}), 0, 'a new player starts at the rider');
  assert.equal(firstStep({ returning: true }), 3, 'a returning player is one tap from riding');
  assert.equal(firstStep({ returning: true, back: '3' }), 2, 'a reload from the settings comes back to them');
  assert.equal(firstStep({ returning: true, back: 'junk' }), 3);
  assert.equal(firstStep({ param: '2', back: '3', returning: true }), 1, '?step= wins');
});

test('friends: any number up to MAX_FRIENDS, one more replaces the first chosen, tapping one again drops it, Solo clears', () => {
  assert.equal(MAX_FRIENDS, 8, 'every character but the player\'s own');
  let f = [];
  for (const n of ['gent', 'bolt', 'pixie', 'howlau', 'michelle', 'trooper', 'ranger', 'rootbeer']) f = toggleFriend(f, n);
  assert.equal(f.length, 8);
  f = toggleFriend(f, 'mannequin');
  assert.deepEqual(f, ['bolt', 'pixie', 'howlau', 'michelle', 'trooper', 'ranger', 'rootbeer', 'mannequin'], 'a ninth replaces the first chosen');
  f = toggleFriend(f, 'pixie');
  assert.ok(!f.includes('pixie') && f.length === 7);
  assert.deepEqual(toggleFriend(['pixie', 'gent'], null), []);
  // with a limit of two: the rule the title screen always had
  const old = (names, n) => (names.includes(n) ? names.filter((x) => x !== n) : [...names, n].slice(-2));
  const all = ['a', 'b', 'c', 'd'];
  let a = [];
  let b = [];
  for (let k = 0; k < 40; k++) {
    const n = all[(k * 7 + (k >> 2)) % 4];
    a = toggleFriend(a, n, 2);
    b = old(b, n);
    assert.deepEqual(a, b);
  }
});

test('friends: saved and ?friends= picks load for any number, old two-friend picks as they were', () => {
  const known = (n) => ['gent', 'bolt', 'pixie', 'howlau', 'michelle', 'trooper', 'ranger', 'rootbeer', 'mannequin'].includes(n);
  assert.deepEqual(parseFriends('howlau,gent', known), ['howlau', 'gent']);
  assert.deepEqual(parseFriends('', known), []);
  assert.deepEqual(parseFriends('howlau,nobody,gent,gent,bolt', known), ['howlau', 'gent', 'bolt'], 'unknown and repeated names dropped');
  assert.equal(parseFriends('gent,bolt,pixie,howlau,michelle,trooper,ranger,rootbeer,mannequin', known).length, MAX_FRIENDS);
});

test('words: who comes along and the Ride button', () => {
  assert.equal(friendsText([]), 'Solo ride');
  assert.equal(friendsText(['gent']), 'With gent');
  assert.equal(friendsText(['howlau', 'gent'], (n) => n.toUpperCase()), 'With HOWLAU and GENT');
  assert.equal(friendsText(['howlau', 'gent', 'bolt']), 'With howlau, gent and bolt');
  assert.equal(friendsText(['howlau', 'gent', 'bolt', 'pixie', 'ranger', 'trooper', 'michelle']), 'With howlau, gent and 5 more', 'short enough for the 292 px title screen');
  assert.equal(startLabel({ pending: 1 }), 'Loading riders');
  assert.equal(startLabel({ pending: 1, paused: true }), 'Loading riders');
  assert.equal(startLabel({}), "Let's ride!");
  assert.equal(startLabel({ paused: true }), 'Resume');
});

test('navigation: Back, Next and the Ride button per step', () => {
  assert.deepEqual(navFor(0), { back: false, next: true, ride: false });
  assert.deepEqual(navFor(2), { back: true, next: true, ride: false });
  assert.deepEqual(navFor(3), { back: true, next: false, ride: true });
  assert.equal(navFor(0, true).ride, true, 'paused: Resume on every step');
});

test('the rider arrows wrap round', () => {
  const l = ['a', 'b', 'c'];
  assert.equal(cycle(l, 'a', -1), 'c');
  assert.equal(cycle(l, 'c', 1), 'a');
  assert.equal(cycle(l, 'b', 1), 'c');
  assert.equal(cycle(l, 'zz', 1), 'b');
});

test('portrait phones are asked to turn sideways: CSS-only notice, reduced-motion safe, sound line on the launch screen', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal((html.match(/class="turn"/g) || []).length, 2, 'notice on the launch screen and the first step');
  assert.ok(html.includes('Turn your phone sideways for the best ride'));
  assert.ok(/@media \(orientation: portrait\) and \(pointer: coarse\) and \(max-width: 820px\)\s*\{\s*#launch \.turn \{ display: flex; \}/.test(html), 'shown only on a phone held upright');
  assert.ok(/#menu\[data-step='rider'\] \.turn \{ display: flex/.test(html), 'first step only');
  assert.ok(/prefers-reduced-motion: reduce\)\s*\{\s*\.turn, \.turn \.ph, \.snd \.w \{ animation: none; \}/.test(html), 'reduced motion stops it');
  assert.ok(html.includes('@keyframes tf-turn'));
  assert.ok(!html.includes('Silent switch on?'), 'the silent-switch line was removed at the owner\'s request (the fix is in audio.js)');
});

test('the launch screen keeps its look and order: title, turn notice, Let’s Float!, sound line', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const launch = html.slice(html.indexOf('<div id="launch"'), html.indexOf('<div id="loading"'));
  const order = ['<h1>Trail <em>Float</em></h1>', 'class="turn"', '<button class="go" id="launchBtn">Let\'s Float!</button>', 'class="snd"'].map((s) => launch.indexOf(s));
  assert.ok(order.every((i) => i >= 0), 'every part is there: ' + order);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'in that order');
  assert.ok(!/<script/.test(launch), 'static markup: the launch screen needs no script to show');
  // the loading screen it hands over to is still the game's own (hud.js drives it)
  for (const id of ['loadText', 'loadBar', 'loadDetail', 'retry', 'loadHelp']) assert.ok(html.includes(`id="${id}"`), id);
});
