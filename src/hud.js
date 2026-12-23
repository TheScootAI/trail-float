// DOM heads-up display + menus.

import { RUT_SAFE, V_PUSHBACK } from './rider/physics.js';
import { LOW, MID } from './health.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {
      hud: $('hud'), spd: $('spd'), unit: $('unit'), batt: $('batt'), battPct: $('battPct'), dist: $('dist'), top: $('top'), warn: $('warn'),
      lean: $('leanDot'), hint: $('hint'), fps: $('fps'), menu: $('menu'), loading: $('loading'), loadBar: $('loadBar'), loadText: $('loadText'), loadDetail: $('loadDetail'), retry: $('retry'), air: $('air'),
      fade: $('fade'), sticks: [$('stickL'), $('stickR')], menuSub: $('menuSub'),
      hp: $('hp'), hpFill: $('hpFill'), hpPct: $('hpPct'), hpDmg: $('hpDmg'),
    };
    this.crashDamage = 0; // the last fall's health damage, added to the crash line ('Hard landing  -23')
    this.hitTimers = [0, 0];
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
    this.fpsAcc = 0;
    this.fpsN = 0;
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
    this.el.fps.style.display = this.showFps ? 'block' : 'none';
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

  // --- health (health.js): the meter under the battery, a pulse and a floating '-18' on each fall
  /** ?health=off: no meter. */
  healthOff(off) {
    this.el.hp.hidden = off;
  }
  /** Every frame: the meter's fill, percent and colour (green, amber under MID, red and a slow pulse under LOW). */
  health(h) {
    const e = this.el;
    this.set('hp', h.shown, (v) => {
      e.hpFill.style.width = v + '%';
      e.hpPct.textContent = v + '%';
      e.hp.classList.toggle('mid', v < MID && v >= LOW);
      e.hp.classList.toggle('low', v < LOW);
    });
  }
  /** A fall cost `damage` points: the meter pulses once and the number floats up beside it for about 1.2 s. */
  hurt(damage) {
    this.crashDamage = damage;
    if (!(damage > 0)) return;
    const e = this.el;
    e.hpDmg.textContent = '\u2212' + damage;
    // the one-shot pulse (0.5 s) and the number (1.2 s), then .hit goes so the low-health pulse (index.html .hp.low:not(.hit)) comes back
    [e.hp, e.hpDmg].forEach((el, i) => {
      el.classList.remove('hit');
      void el.offsetWidth; // (restart the animation)
      el.classList.add('hit');
      clearTimeout(this.hitTimers[i]);
      this.hitTimers[i] = setTimeout(() => el.classList.remove('hit'), i ? 1250 : 550);
    });
    this.warnText = null; // (the crash line picks up the number)
  }

  /** Brief centre-screen note ("Bonk!", "0.7 s air"). @returns false if a subtitle held it back */
  toast(text, ms = 1100) {
    if (performance.now() < (this.sayUntil || 0)) return false; // a spoken line's subtitle is showing: let it finish
    this._show(text, ms, false);
    return true;
  }
  /** Subtitle for a spoken line (`Michelle: "Yard sale!"`): replaces any note and is not overwritten by one while it lasts. */
  say(text, ms) {
    this.sayUntil = performance.now() + ms;
    this._show(text, ms, true);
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
    this.set('top', 'TOP ' + this._speedText(this.top) + (best > 0 ? '  ·  BEST ' + this._speedText(best).replace(/ .*/, '') : ''), (v) => (e.top.textContent = v));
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
    this.set('lean', Math.round(sim.steer * 80), (v) => (e.lean.style.transform = `translateX(${v}px)`));

    let warn = '';
    let bad = false;
    if (!sim.crashed && this.crashDamage && !sim.crashCause) this.crashDamage = 0;
    if (sim.crashed) {
      warn = ({ nosedive: 'Nosedive — you out-leaned the motor', tree: 'Tree.', rock: 'Clipped an obstacle', landing: 'Hard landing', sideways: 'Landed sideways', rut: 'Rutted! Slow down and ride one groove', water: 'Splash!', cabin: 'Somebody lives there', sign: 'That sign was the warning', landmark: 'That was built to last', brush: 'Swallowed by the bushes', wobble: 'Speed wobble — you held it on' }[sim.crashCause] || 'Wipe-out') + (this.crashDamage > 0 ? '  \u2212' + this.crashDamage : '');
      bad = true;
    } else if (sim.speedWobble > 0) {
      warn = 'Wobble: ease off!'; // (a glancing rock above 22 mph: physics.js "Consequence")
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

    if (this.showFps) {
      this.fpsAcc += dt;
      this.fpsN++;
      if (this.fpsAcc > 0.5) {
        e.fps.textContent = `${Math.round(this.fpsN / this.fpsAcc)} fps  ${info()}`;
        this.fpsAcc = 0;
        this.fpsN = 0;
      }
    }
  }
}
