// DOM heads-up display + menus.

import { RUT_SAFE, V_PUSHBACK } from './rider/physics.js';
import { LOW, MID } from './health.js';
import { formatTime } from './segments.js';
import { FpsMeter, CpuMeter } from './fpsmeter.js';

const $ = (id) => document.getElementById(id);
export const PTS_POP = 5; // points gained at once that pop the readout (less, the distance's point a 10 m: a small tick)

export class Hud {
  constructor() {
    this.el = {
      hud: $('hud'), spd: $('spd'), unit: $('unit'), batt: $('batt'), battPct: $('battPct'), dist: $('dist'), top: $('top'), seg: $('seg'), warn: $('warn'),
      segTime: $('segTime'), segName: $('segName'), segBest: $('segBest'), hint: $('hint'), fps: $('fps'), menu: $('menu'), loading: $('loading'), loadBar: $('loadBar'), loadText: $('loadText'), loadDetail: $('loadDetail'), retry: $('retry'), air: $('air'),
      fade: $('fade'), sticks: [$('stickL'), $('stickR')], menuSub: $('menuSub'),
      hp: $('hp'), hpFill: $('hpFill'), hpPct: $('hpPct'), pts: $('pts'), ptsAdd: $('ptsAdd'),
    };
    this.hitTimers = [0, 0]; // the health hit's two steps (hurt): let the fill drop, shrink back
    this.hpHoldUntil = 0; // performance.now() until which the meter keeps showing the value before the fall (while it grows)
    this.metric = false;
    try {
      this.metric = localStorage.getItem('tf-units') === 'metric';
    } catch { /* ignore */ }
    this.last = {};
    // top speed (m/s): this ride's, from the moment Ride is tapped on the title screen, and the best
    // ever (saved in tf-top-speed). Grounded and not crashed only, so a tumble or a flight cannot set it.
    this.top = 0;
    this.best = 0;
    try {
      this.best = Math.max(0, Number(localStorage.getItem('tf-top-speed')) || 0);
    } catch { /* ignore */ }
    this.bestPending = false; // this ride's top is over the saved best: saved (and toasted) once the peak is over
    this.rideFrom = this.best; // the best when this ride began: no toasts at all if there was none (a first ride sets records all the time)
    this.announced = this.best; // the last best toasted: a new toast needs half a mph more
    this.warnText = '';
    this.hintTimer = 14;
    this.showFps = false;
    this.fpsMeter = new FpsMeter(); // (fed the raw rAF timestamps by main.js frame(): fpsmeter.js)
    this.cpuMeter = new CpuMeter(); // (CPU ms per frame, world / game / draw: fed by main.js frame() only while the readout is on)
  }

  progress(f, text) {
    this.el.loadBar.style.width = Math.round(f * 100) + '%';
    if (text) this.el.loadText.textContent = text;
  }
  /** Small second line under the loading bar, e.g. "14 / 41 files". */
  loadDetail(text) {
    this.el.loadDetail.textContent = text;
  }
  loadFailed(message) {
    this.progress(0, 'Could not start: ' + message);
    this.loadDetail('');
    this.el.retry.hidden = false;
    if (typeof padRetry === 'function') padRetry(); // (index.html: a controller can press Try again too)
  }
  doneLoading() {
    this.el.loading.classList.add('hidden');
  }
  showMenu(on, sub) {
    this.el.menu.classList.toggle('hidden', !on);
    this.el.hud.classList.toggle('on', !on);
    if (sub) this.el.menuSub.textContent = sub;
  }
  fade(on) {
    this.el.fade.classList.toggle('on', on);
  }
  toggleUnits() {
    this.metric = !this.metric;
    try {
      localStorage.setItem('tf-units', this.metric ? 'metric' : 'imperial');
    } catch { /* ignore */ }
  }
  toggleFps() {
    this.showFps = !this.showFps;
    this.fpsMeter.reset(); // (a fresh count: nothing left over from the last time it was on)
    this.cpuMeter.reset();
    this.el.fps.style.display = this.showFps ? 'block' : 'none';
  }
  /** Race mode on or off (the taunt, docs/features/taunt.md): a short RACE at the end of the TOP / BEST line while it is on. */
  race(on) {
    this.racing = !!on;
    // the touch Taunt button lights while the friends race (index.html #tauntBtn.on)
    const b = typeof document !== 'undefined' && document.getElementById ? document.getElementById('tauntBtn') : null;
    if (b) b.classList.toggle('on', this.racing);
  }
  /** A new ride from the title screen: this ride's top speed starts again (the best is kept). */
  newRide() {
    this._commitBest();
    this.top = 0;
    this.rideFrom = this.announced = this.best;
  }
  _speedText(v) {
    return (this.metric ? v * 3.6 : v * 2.23694).toFixed(1) + (this.metric ? ' km/h' : ' mph');
  }
  _commitBest() {
    if (!this.bestPending) return;
    this.bestPending = false;
    this.best = this.top;
    // (no toast on the very first ride on this device, where everything is a record, nor for every small gain)
    if (this.rideFrom >= 5 && this.best >= this.announced + 0.22) {
      this.announced = this.best;
      this.toast(`New top speed ${this._speedText(this.best)}`, 2200);
    }
    try {
      localStorage.setItem('tf-top-speed', this.best.toFixed(2));
    } catch { /* ignore */ }
  }
  _trackTop(sim) {
    const v = Math.abs(sim.v);
    if (sim.grounded && !sim.crashed && v > this.top) {
      this.top = v;
      if (v > this.best + 0.02) this.bestPending = true;
    }
    if (this.bestPending && (sim.crashed || v < this.top - 0.45)) this._commitBest();
  }

  /** The segment running now (segments.js SegmentTimer.current(), or null): its name, time so far and best, at the top centre: the time big, its name and the best to beat under it. */
  segment(cur) {
    const time = cur ? formatTime(cur.t) : '';
    const best = cur && cur.best != null ? 'best ' + formatTime(cur.best) : '';
    this.set('segT', time, (v) => (this.el.segTime.textContent = v));
    this.set('segS', cur ? `${cur.label}|${best}` : '', (v) => {
      // the name may be cut short on a narrow screen (CSS ellipsis); the best to beat never is
      this.el.segName.textContent = cur ? cur.label : '';
      this.el.segBest.textContent = best;
      this.el.seg.hidden = !v;
    });
  }

  /**
   * This ride's points (stoke.js) under the speed; null hides them (the tutorial, a section, the Sidewinder). A rise pops
   * the number (PTS_POP and more: a big pop; less, the distance's trickle: a tick), a drop (a fall's cost) dips it red;
   * a fresh ride (back to 0) does neither. CSS only (index.html #pts; reduced motion: a glow).
   */
  points(n) {
    const prev = this.last.pts;
    this.set('pts', n === null ? '' : String(Math.floor(n)), (v) => {
      const el = this.el.pts;
      if (!el) return;
      el.hidden = v === '';
      if (v === '') return;
      el.textContent = v.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' pts';
      const d = +v - +(prev || 0);
      if (prev === undefined || prev === '' || +v === 0 || !d) return;
      this._ptsAnim(d < 0 ? 'drop' : d >= PTS_POP ? 'pop' : 'tick');
    });
  }
  _ptsAnim(cls) {
    const el = this.el.pts;
    if (!el?.classList) return;
    el.classList.remove('tick', 'pop', 'drop');
    void el.offsetWidth; // (restart the animation)
    el.classList.add(cls);
  }
  /** A change to the points shown beside them for a moment ("-37 pts" a fall's cost; `bad`: red). */
  pointsDelta(text, bad = false, ms = 1600) {
    const a = this.el.ptsAdd;
    if (!a?.classList) return;
    a.textContent = text;
    a.classList.toggle('bad', bad);
    a.classList.add('on');
    clearTimeout(this.ptsTimer);
    this.ptsTimer = setTimeout(() => a.classList.remove('on'), ms);
  }

  // --- health (health.js): the meter under the battery; a fall makes it big while it drops
  /** ?health=off: no meter. */
  healthOff(off) {
    this.el.hp.hidden = off;
  }
  /** Every frame: the meter's fill, percent and colour (green, amber under MID, red and a slow pulse under LOW). */
  health(h) {
    if (performance.now() < this.hpHoldUntil) return; // (a hit: the old value stays until the meter has grown)
    const e = this.el;
    this.set('hp', h.shown, (v) => {
      e.hpFill.style.width = v + '%';
      e.hpPct.textContent = v + '%';
      e.hp.classList.toggle('mid', v < MID && v >= LOW);
      e.hp.classList.toggle('low', v < LOW);
    });
  }
  /**
   * A fall cost `damage` points (main.js onCrash; never healing): the meter grows about 3.2x from its corner
   * (index.html .hp.hpHit), the fill drops from the old value to the new while it is big, holds a beat, then
   * shrinks back. Wall time (setTimeout), so it plays out the same paused or not; prefers-reduced-motion: smaller
   * and shorter. No number: the bar shows it (the owner: "You can remove the -20 for the health in the top message
   * when you crash. Just put the text message.").
   */
  hurt(damage) {
    if (!(damage > 0)) return;
    const e = this.el;
    let calm = false;
    try {
      calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch { /* ignore */ }
    const grow = calm ? 120 : 230; // ms: the meter grows, still showing the value before the fall
    const shrink = calm ? 1100 : 2500; // ms: back to its own size (the drop and a beat at the new value done)
    clearTimeout(this.hitTimers[0]);
    clearTimeout(this.hitTimers[1]);
    if (!e.hp.classList.contains('hpHit')) this._hpPlace(calm ? 2 : 3.2);
    e.hp.classList.add('hpHit');
    this.hpHoldUntil = performance.now() + grow;
    this.hitTimers[0] = setTimeout(() => (this.hpHoldUntil = 0), grow);
    this.hitTimers[1] = setTimeout(() => e.hp.classList.remove('hpHit'), shrink);
  }

  /**
   * Where the big meter goes. It grows from its top-left corner, unless that would push the percent off the right of
   * the screen (held upright it ends the TOP line): then the origin moves right just enough to keep it 8 px in. And
   * where, big, it would reach into the band the toasts and subtitles use (#air: a fall is when they come), it drops
   * below that band for the moment (--hp-dy), then goes back with the shrink.
   */
  _hpPlace(scale) {
    const e = this.el;
    let ox = 0;
    let dy = 0;
    try {
      const box = e.hp.getBoundingClientRect();
      const c = e.hpPct.getBoundingClientRect().right - box.left; // the content's width (the box may be the row's full width)
      const need = (box.left + scale * c - (innerWidth - 8)) / (scale - 1);
      ox = Math.max(0, Math.min(need, (box.left - 8) / (scale - 1), c));
      const right = box.left + ox + scale * (c - ox);
      const bottom = box.top + scale * box.height;
      // #air (index.html: under the centred speed, or under the left stack held upright): measured, so a move of it needs no change here.
      // It is a subtitle up to min(50vw, 460px) wide and about three 21 px lines, whether or not one is showing now.
      const air = e.air.getBoundingClientRect();
      const cs = getComputedStyle(e.air); // (its max-width and the 68 px scale with --hud-scale on a big screen)
      const k = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hud-scale')) || 1;
      const airW = parseFloat(cs.maxWidth) || Math.min(0.5 * innerWidth, 460 * k);
      const airLeft = innerWidth / 2 - airW / 2;
      const airTop = air.top;
      if (right > airLeft - 6 && bottom > airTop - 4) dy = Math.max(0, airTop + 68 * k - box.top);
    } catch { /* no layout (tests) */ }
    e.hp.style.transformOrigin = ox > 0 ? `${ox.toFixed(1)}px 0` : '';
    e.hp.style.setProperty?.('--hp-dy', dy.toFixed(0) + 'px');
  }

  /** Brief centre-screen note ("Bonk!", "0.7 s air"). @returns false if a subtitle held it back */
  toast(text, ms = 1100) {
    if (performance.now() < (this.sayUntil || 0)) return false; // a spoken line's subtitle is showing: let it finish
    this._show(text, ms, false);
    return true;
  }
  /** A calm note that waits its turn: shown like a subtitle (wrapped) but a spoken line or a toast may replace it. */
  notice(text, ms) {
    this._show(text, ms, true);
  }
  /** Subtitle for a spoken line (`Michelle: "Yard sale!"`): replaces any note and is not overwritten by one while it lasts. */
  say(text, ms) {
    this.sayUntil = performance.now() + ms;
    this._show(text, ms, true);
  }
  /** The line being spoken was cut off (a fall): its subtitle goes now. A note that is not a subtitle stays. */
  unsay() {
    if (performance.now() >= (this.sayUntil || 0)) return;
    this.sayUntil = 0;
    clearTimeout(this.toastTimer);
    this.el.air.classList.remove('on');
  }
  _show(text, ms, line) {
    const a = this.el.air;
    a.textContent = text;
    a.classList.toggle('say', line);
    a.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => a.classList.remove('on'), ms);
  }
  /** Draw on-screen stick i (0 left thumb, 1 right thumb). */
  stick(i, t) {
    const s = this.el.sticks[i];
    if (!t.active) {
      s.style.display = 'none';
      return;
    }
    s.style.display = 'block';
    s.style.left = t.x0 + 'px';
    s.style.top = t.y0 + 'px';
    // each knob only travels along the axis that does something: left = speed, right = steer
    const dx = i === 1 ? Math.max(-70, Math.min(70, t.x - t.x0)) : 0;
    const dy = i === 0 ? Math.max(-55, Math.min(55, t.y - t.y0)) : 0;
    s.firstElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  set(key, value, apply) {
    if (this.last[key] === value) return;
    this.last[key] = value;
    apply(value);
  }

  update(sim, dt, info, riding = false) {
    const e = this.el;
    if (riding) this._trackTop(sim);
    const best = Math.max(this.best, this.top);
    this.set('top', 'TOP ' + this._speedText(this.top) + (best > 0 ? '  ·  BEST ' + this._speedText(best).replace(/ .*/, '') : '') + (this.racing ? '  ·  RACE' : ''), (v) => (e.top.textContent = v));
    const spd = Math.round(this.metric ? sim.speedKph : sim.speedMph);
    this.set('spd', spd, (v) => (e.spd.textContent = v));
    this.set('unit', this.metric ? 'km/h' : 'mph', (v) => (e.unit.textContent = v));
    const b = Math.round(sim.battery * 100);
    this.set('batt', b, (v) => {
      e.batt.style.width = v + '%';
      e.battPct.textContent = v + '%';
    });
    const d = this.metric ? (sim.distance / 1000).toFixed(2) + ' km' : (sim.distance / 1609.344).toFixed(2) + ' mi';
    this.set('dist', d, (v) => (e.dist.textContent = v));

    let warn = '';
    let bad = false;
    if (sim.crashed) {
      warn = ({ nosedive: 'Nosedive — you out-leaned the motor', tree: 'Tree.', rock: 'Clipped an obstacle', landing: 'Hard landing', sideways: 'Landed sideways', rut: sim.rutGroove ? 'Rutted! Over 15 mph a groove throws you' : 'Rutted! Slow down and ride one groove', water: 'Splash!', cabin: 'Somebody lives there', sign: 'That sign was the warning', landmark: 'That was built to last', rail: 'Into the rail', skillside: 'Into its side — ride it from the end', dropoff: 'Rode off it — jump at the edge', brush: 'Swallowed by the bushes', wobble: 'Speed wobble — you held it on', pileup: 'Pile-up! Ran into a fallen rider', tail: sim.tailTurnFall ? (sim.tailTurnSlam ? 'Turned in a quick stop — the slam locks it' : 'Turned with the tail down — commit first') : 'Tail drag — commit and lean forward', varial: 'Switch stance — reverse the stick after a varial' }[sim.crashCause] || 'Wipe-out');
      bad = true;
    } else if (sim.tailTurnTry > 0 && sim.tailTurnLock > 0) {
      warn = sim.tailTurnSlam ? 'Tail slammed: no turning' : 'Tail dragging: commit to turn'; // (the quick stop's slam locks it too: physics.js QS_LOCK)
      // (steering while the tail drags turns nothing: physics.js TAIL_TURN_*; shown while the lock is on, 1.5 s after the last try at most)
    } else if ((sim.faceScrape ?? sim.tailScrape) > 0.15) {
      warn = 'Lean forward — tail dragging'; // (physics.js "Tail drag": only while a face scrapes, never a quick stop's slam; calm, not the red 'bad')
    } else if (sim.speedWobble > 0) {
      warn = 'Wobble: ease off!'; // (a glancing rock above 22 mph: physics.js "Consequence")
      bad = true;
    } else if (sim.rutRide > 0.1) {
      warn = 'Rut wobble: under 15 mph!'; // (in a groove over 15 mph: physics.js RUT_RIDE_V)
      bad = true;
    } else if (sim.overload > 0.35 || sim.haptic > 0.5) {
      warn = 'Ease off — nosedive risk';
      bad = true;
    } else if (sim.pushback > 0.25 || Math.abs(sim.v) > V_PUSHBACK) warn = 'Pushback';
    else if (sim.inRuts && Math.abs(sim.v) > RUT_SAFE + 0.4) warn = 'Ruts: slow down, pick a line'; // (physics.js "Ruts": slower than 8 mph they cannot throw you)
    else if (sim.onTrail < 0.2 && Math.abs(sim.v) > 1.5) warn = 'Off trail';
    if (warn !== this.warnText) {
      this.warnText = warn;
      if (warn) e.warn.textContent = warn;
      e.warn.classList.toggle('on', !!warn);
      e.warn.classList.toggle('bad', bad);
    }

    if (this.hintTimer > 0 && Math.abs(sim.v) > 1) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) e.hint.style.opacity = 0;
    }

    if (this.showFps) this._fps(info);
  }

  /** The FPS readout: the meter's last half second of raw rAF frames (fpsmeter.js) and the tail info on a second line (a short line each: the phone is 844 wide). Shown only once a window has finished. */
  _fps(info) {
    const t = this.fpsMeter.text;
    const c = this.cpuMeter.text; // (two lines: the CPU ms and its split, then the frame interval and the verdict)
    if (t) this.el.fps.textContent = `${t}\n${c ? c + '\n' : ''}${info()}`;
  }
}
