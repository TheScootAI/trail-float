// The Ride over screen (index.html #rideOver): after a 30 mph+ nosedive, or a fall that empties the
// health meter (src/health.js), the ambulance comes and the ride is over (src/ambulance.js,
// docs/features/ambulance.md). The line under the title says why (ambulance.js rideOverLine); the
// ride's numbers (with Falls and Damage taken) and two buttons:
// Ride again (a new ride from the start, the same picks) and Menu (the title screen). The world
// keeps drawing behind it; while it is up the stick and the jump do nothing (main.js state 'over').

const $ = (id) => document.getElementById(id);

export class RideOver {
  /** @param on { again(), menu() } */
  constructor(on) {
    this.el = $('rideOver');
    this.stats = $('roStats');
    this.sub = $('roSub');
    for (const [id, fn] of [['roAgain', on.again], ['roMenu', on.menu]]) {
      $(id).addEventListener('click', (e) => {
        e.currentTarget.blur(); // (so Enter / Space never press it again)
        if (this.open) fn();
      });
    }
    this.open = false;
  }

  /** @param rows [[label, value], ...] (ambulance.js rideStats) */
  show(rows, sub) {
    this.stats.replaceChildren(
      ...rows.map(([k, v]) => {
        const d = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = k;
        dd.textContent = v;
        d.append(dt, dd);
        return d;
      }),
    );
    if (sub) this.sub.textContent = sub;
    this.el.classList.remove('hidden');
    this.open = true;
  }

  hide() {
    this.el.classList.add('hidden');
    this.open = false;
  }
}
