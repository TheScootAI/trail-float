// Can a section be ridden? (sections.js: the trail editor's documents; land.js "Sections": what one
// does to the world.) sectionRidable(doc) lays the document over the world, measures the line and the
// riding surface it makes, and says what is wrong with it: for the editor to show, and for the game to
// say on screen. No three.js, no DOM. It measures; it does not ride (a ride needs a world nobody has
// sampled with another section: tools/section_check.mjs --ride does that in a process of its own, and
// tests/sections.test.mjs holds these limits to real rides).
import {
  setSection, getSection, trailX, baseTrailX, trailPumps, circuitPoint, worldEditLift, WORLD_EDIT_RANGE, trailDX, baseTrailDX, trailCurvature, trailHeight, baseTrailHeight, trailAhead, trailPoint, surfaceHeight, baseSurfaceHeight, sectionCurved,
  SIGN_RADIUS, TRAIL_HALF_WIDTH,
} from './land.js';
import { A_LAT_TRAIL, STEP_MAX, G } from '../rider/physics.js';
import { STEADY_SPEED } from '../controls.js';

/** m: the tightest bend a rider holding a steady 13 mph (the old Redwood's) can hold on the tread (v^2 / grip), and a quarter more. */
export const SECTION_RADIUS_MIN = (1.25 * STEADY_SPEED * STEADY_SPEED) / A_LAT_TRAIL;
/** dx/dz: the trail may not run more than this far off the way of the route (56 degrees): beyond it a metre of z is two of trail and the sheared tread is a sliver. */
export const SECTION_SLANT_MAX = 1.5;
/** A curve shears the tread with the line: across the ground it may narrow to this much of its width, no less. */
export const SECTION_NARROW_MIN = 0.75;
/** Rise per metre of trail (over 4 m): the steepest a section may be (a guard, not a measured limit; the owner rode a +16.8 m hill over a 30 m reach, a 99% grade, with slow side-to-side turns: "I think you are underestimating how steep a hill a onewheel can climb. I just got up this steep!"). */
export const SECTION_GRADE_MAX = 1.5;
/** ...and from this on it is said, not refused: 1.07 is what an 18 m hill over the editor's 30 m reach makes (the owner: "Make 16 the max height before giving a warning", then "Check that, make it 18! I just got up an 18 with enough speed!"; 16.75 m made 99%). */
export const SECTION_GRADE_WARN = 1.07;
/** m the tread may differ edge to edge (1.6 m) before a rider is tipped off it. */
export const SECTION_TILT_MAX = 0.5;

/** m: the most a world edit may change the trail's own tread beside an edited pump circuit (tests/berms.test.mjs holds the world's own to this). */
export const WORLD_TREAD_KEEP = 0.045;

const WORLD_CACHE = new Map(); // dims -> reasons (the world under an edit never changes, and the editor asks at every drag)
/**
 * The reasons a world edit (setSection's report.world) gives, measured on every pump circuit it changed (z 0 to
 * WORLD_EDIT_RANGE): errors `world-step` (a step round the lap, across it or on the spur over STEP_MAX in 0.2 m),
 * `world-trail` (the trail's own tread beside it moved more than WORLD_TREAD_KEEP); warnings `world-fit` (pump
 * tracks where it does not fit: they keep the world's own loop), `world-tight`, `world-hop`, `world-stall`,
 * `world-cut`, `world-wall` (docs/handoff/editor-world-edits.md section 4, whose measured laps these follow).
 */
export function worldReasons(report) {
  const out = [];
  for (const w of report.world ?? []) {
    if (w.kind === 'grandHill') {
      for (const r of hillReasons(w)) out.push({ ...r, id: w.id });
      continue;
    }
    if (w.kind !== 'pumpCircuit' || w.same) continue;
    const key = JSON.stringify(w.dims);
    if (!WORLD_CACHE.has(key)) {
      WORLD_CACHE.set(key, pumpReasons(w));
      if (WORLD_CACHE.size > 64) WORLD_CACHE.delete(WORLD_CACHE.keys().next().value);
    }
    for (const r of WORLD_CACHE.get(key)) out.push({ ...r, id: w.id });
  }
  return out;
}
/**
 * The reasons a grand hill edit (setSection's report.world entry, kind 'grandHill') gives, from its own profile (land.js
 * grandHillPreview: the section's measure above compares the laid world with the base, and an edited hill IS the base once laid):
 * errors `hill-missing`, `hill-shape`, `hill-runout` (land.js), `hill-grade` (steeper than SECTION_GRADE_MAX over 4 m of trail),
 * `hill-step` (over STEP_MAX in 0.25 m); warnings `hill-steep` (over SECTION_GRADE_WARN), `hill-air` (the lip throws a wheel off
 * under 20 mph), `hill-ruts` (no grooves). The editor's Grand hill inspector shows these.
 */
export function hillReasons(w) {
  if (w.same) return [];
  if (!w.stats) return [{ severity: 'error', rule: 'hill-missing', s: null, message: w.why ?? `there is no grand hill at slot ${w.k}` }];
  const st = w.stats;
  const out = w.problems.map((r) => ({ ...r, s: st.lip, message: `the grand hill at ${Math.round(st.lip)}: ${r.message}` }));
  const pct = (g) => `${Math.round(g * 100)}%`;
  if (st.steepest > SECTION_GRADE_MAX) out.push({ severity: 'error', rule: 'hill-grade', s: st.lip, message: `the grand hill at ${Math.round(st.lip)} is ${pct(st.steepest)} at its steepest: no section may be steeper than ${pct(SECTION_GRADE_MAX)}` });
  else if (st.steepest > SECTION_GRADE_WARN) out.push({ severity: 'warn', rule: 'hill-steep', s: st.lip, message: `the grand hill at ${Math.round(st.lip)} is ${pct(st.steepest)} at its steepest: a very steep face (an 18 m hill over a 30 m reach, ${pct(SECTION_GRADE_WARN)}, is the most that goes unsaid)` });
  if (st.step > STEP_MAX) out.push({ severity: 'error', rule: 'hill-step', s: st.lip, message: `the grand hill at ${Math.round(st.lip)} falls ${st.step.toFixed(2)} m in a quarter of a metre (the wheel climbs ${STEP_MAX} m): that is a ${pct(st.step * 4)} grade` });
  if (st.airMph < 20) out.push({ severity: 'warn', rule: 'hill-air', s: st.lip, message: `the lip's ${st.params.lipR} m roll-over throws a wheel into the air from ${st.airMph.toFixed(0)} mph (this hill's own ${w.own?.params?.lipR ?? '?'} m: ${w.own ? w.own.airMph.toFixed(0) : '?'} mph)` });
  return out;
}
function pumpReasons(w) {
  const out = [];
  const d = w.dims;
  const R2 = d.R - d.taper;
  const rMin = Math.min(d.R, R2);
  const rMax = Math.max(d.R, R2);
  const spacing = d.straight / d.rollers;
  const at = (q) => Math.round(q.a);
  const miss = w.sites.filter((q) => !q.fits);
  if (miss.length) out.push({ severity: 'warn', rule: 'world-fit', s: miss[0].a, message: `the edited pump circuit fits at ${w.fit} of ${w.of} pump tracks: at ${miss.map(at).join(', ')} the world's own loop stays (${miss[0].why})` });
  if (rMin < 7) out.push({ severity: 'warn', rule: 'world-tight', s: null, message: `a ${rMin} m turn is tighter than 7 m (the old loop's; the world's are 14 m): riders over about 12 mph leave it` });
  const vHop = Math.sqrt(G / ((d.rollerH / 2) * Math.pow((2 * Math.PI) / spacing, 2)));
  if (spacing < 5 || vHop < 7) out.push({ severity: 'warn', rule: 'world-hop', s: null, message: `rollers ${spacing.toFixed(1)} m apart and ${d.rollerH.toFixed(2)} m high throw a board off their crests from ${(vHop * 2.23694).toFixed(0)} mph (the world's: 12 m apart, 0.52 m high, 24 mph)` });
  if (rMax >= 10 || spacing > 9) out.push({ severity: 'warn', rule: 'world-stall', s: null, message: `${rMax >= 10 ? `turns of ${rMax} m` : `rollers ${spacing.toFixed(1)} m apart`}: pumping alone will not carry a rider round; it needs a little lean` });
  const cut = Math.max(0, ...w.sites.filter((q) => q.fits).map((q) => q.cut));
  if (cut > 6.5) out.push({ severity: 'warn', rule: 'world-cut', s: null, message: `${cut.toFixed(1)} m of earth moved for a pad (the world's worst is 6.0 m, at z 20018): a deep cutting or a tall bank beside the loop` });
  // the edited circuits themselves: no step anywhere a wheel goes, and the trail's own tread as it was
  const pt = {};
  let step = null;
  let moved = null;
  for (const p of trailPumps(0, WORLD_EDIT_RANGE)) {
    const c = p.circuit;
    if (!p.edited || !c) continue;
    if (Math.min(c.span1, c.span2) < 2 * (c.ramp - 3.5) && !out.some((r) => r.rule === 'world-wall')) out.push({ severity: 'warn', rule: 'world-wall', s: null, message: `a turn of ${rMin} m is too short for a ${d.berm} m wall to reach its height (it grows over ${c.ramp.toFixed(0)} m)` });
    const worst = (s, size, where) => {
      if (size > STEP_MAX && (!step || size > step.size)) step = { s, size, where };
    };
    // round the lap: on its centre line and a metre either side, 0.2 m apart
    for (const off of [-1, 0, 1]) {
      let prev = null;
      for (let t = 0; t <= c.lap + 0.1; t += 0.2) {
        circuitPoint(c, t, pt);
        const h = surfaceHeight(pt.x + Math.cos(pt.yaw) * off, pt.z - Math.sin(pt.yaw) * off);
        if (prev !== null) worst(p.a, Math.abs(h - prev), 'round its lap');
        prev = h;
      }
    }
    // across it, 9 m either way of its centre line (the infield, the walls and their backs), every 2 m round
    for (let t = 0; t < c.lap; t += 2) {
      circuitPoint(c, t, pt);
      let prev = null;
      for (let o = -9; o <= 9; o += 0.2) {
        const h = surfaceHeight(pt.x + Math.cos(pt.yaw) * o, pt.z - Math.sin(pt.yaw) * o);
        if (prev !== null) worst(p.a, Math.abs(h - prev), 'across it');
        prev = h;
      }
    }
    // the spur
    let prev = null;
    const L = Math.hypot(c.qx - c.xJ, c.qz - c.zJ);
    for (let u = 0; u <= L; u += 0.2) {
      const h = surfaceHeight(c.xJ + ((c.qx - c.xJ) * u) / L, c.zJ + ((c.qz - c.zJ) * u) / L);
      if (prev !== null) worst(p.a, Math.abs(h - prev), 'on its spur');
      prev = h;
    }
    // the trail's own tread beside it
    for (let s = p.a - 20; s <= p.b + 20; s += 0.5) {
      const x = trailX(s);
      for (const dd of [-1.6, -0.8, 0, 0.8, 1.6]) {
        const lift = Math.abs(worldEditLift(x + dd, s));
        if (lift > WORLD_TREAD_KEEP && (!moved || lift > moved.size)) moved = { s, size: lift };
      }
    }
  }
  if (step) out.push({ severity: 'error', rule: 'world-step', s: step.s, message: `the edited pump circuit at ${Math.round(step.s)} steps ${step.size.toFixed(2)} m in 0.2 m ${step.where} (the wheel climbs ${STEP_MAX} m)` });
  if (moved) out.push({ severity: 'error', rule: 'world-trail', s: moved.s, message: `the edited pump circuit moves the trail's own tread ${moved.size.toFixed(2)} m at ${Math.round(moved.s)} (at most ${WORLD_TREAD_KEEP})` });
  return out;
}

/**
 * What riding `doc` (a section document: text or object) would be like, measured on the world with it
 * laid over: { ok, reasons: [{ severity: 'error' | 'warn', rule, s, id?, message }], report (land.js
 * setSection's: what was built and what was dropped, with why), stats: { tightest (m), steepest (rise per m),
 * step (m in 0.25 m), slant, narrow, tilt } }. `ok` is false when a rider could not get through: a
 * bend tighter than SECTION_RADIUS_MIN ('bend'), a line too far across the route ('slant') or a tread
 * sheared too thin ('narrow'), a grade over SECTION_GRADE_MAX ('grade'), a step in the surface over the
 * wheel's STEP_MAX ('step'), a tread tipped sideways ('tilt'); or when the document is not a section or
 * its zone cannot be used ('invalid'). Warnings: a bend under SIGN_RADIUS with no sign ('sharp-bend'),
 * a grade steeper than a mountain's ('steep'), and each thing the game dropped ('dropped').
 * The section this process had laid before the call is put back unless `keep` is true.
 */
export function sectionRidable(doc, { keep = false } = {}) {
  const before = getSection() ? getSection().doc : null;
  const builtin = !!(getSection() && getSection().builtin); // (the game's own built-in section, sectionload.js OWNER_HILL, goes back as built-in)
  const reasons = [];
  let report = null;
  try {
    report = setSection(doc);
  } catch (e) {
    setSection(before, { builtin });
    return { ok: false, reasons: [{ severity: 'error', rule: 'invalid', s: null, message: e.message }], report: null, stats: null };
  }
  const stats = { tightest: Infinity, steepest: 0, step: 0, slant: 0, narrow: 1, tilt: 0 };
  const worst = {};
  const note = (rule, severity, s, size, message) => {
    if (!worst[rule] || size > worst[rule].size) worst[rule] = { severity, rule, s: Math.round(s * 10) / 10, size, message };
  };
  try {
    const { a, b } = report.zone;
    const _p = [0, 0];
    const _q = [0, 0];
    let prev = null;
    let prevBase = null;
    for (let s = a; s <= b; s += 0.25) {
      const dx = trailDX(s);
      const curved = sectionCurved(s);
      if (curved) {
        const b0 = baseTrailDX(s);
        const narrow = Math.sqrt((1 + b0 * b0) / (1 + dx * dx));
        const r = 1 / Math.max(1e-9, trailCurvature(s));
        stats.tightest = Math.min(stats.tightest, r);
        stats.slant = Math.max(stats.slant, Math.abs(dx));
        stats.narrow = Math.min(stats.narrow, narrow);
        if (Math.abs(dx) > SECTION_SLANT_MAX) note('slant', 'error', s, Math.abs(dx), `the trail runs ${Math.round(Math.atan(Math.abs(dx)) * 57.3)} degrees across the route at ${Math.round(s)}: the curve there is too abrupt (a smaller shift, or a longer span)`);
        if (narrow < SECTION_NARROW_MIN) note('narrow', 'error', s, 1 / narrow, `the tread is sheared to ${Math.round(narrow * 100)}% of its width at ${Math.round(s)}: the curve there is too abrupt (a smaller shift, or a longer span)`);
        if (r < SECTION_RADIUS_MIN) note('bend', 'error', s, 1 / r, `a bend of ${r.toFixed(1)} m at ${Math.round(s)}: a rider at 13 mph cannot hold a bend under ${SECTION_RADIUS_MIN.toFixed(1)} m`);
        else if (r < SIGN_RADIUS) note('sharp-bend', 'warn', s, 1 / r, `a sharp bend of ${r.toFixed(1)} m at ${Math.round(s)} (under ${SIGN_RADIUS} m): it has no warning sign, and a rider over ${Math.round(Math.sqrt(A_LAT_TRAIL * r) * 2.23694)} mph runs wide`);
      }
      const x = trailX(s);
      const h = surfaceHeight(x, s);
      const hb = baseSurfaceHeight(baseTrailX(s), s);
      const changed = prev !== null && (Math.abs(h - hb) > 1e-6 || Math.abs(prev - prevBase) > 1e-6);
      if (changed) {
        const step = Math.abs(h - prev);
        stats.step = Math.max(stats.step, step);
        if (step > STEP_MAX) note('step', 'error', s, step, `the riding surface steps ${step.toFixed(2)} m in a quarter of a metre at ${Math.round(s)} (the wheel climbs ${STEP_MAX} m): a hill or a hollow there is too abrupt`);
        const s4 = trailAhead(s, 4);
        const g = (trailHeight(s4) - trailHeight(s)) / 4;
        const g0 = (baseTrailHeight(s4) - baseTrailHeight(s)) / 4;
        if (Math.abs(g) > Math.abs(g0) + 0.01) {
          stats.steepest = Math.max(stats.steepest, Math.abs(g));
          if (Math.abs(g) > SECTION_GRADE_MAX) note('grade', 'error', s, Math.abs(g), `a grade of ${Math.round(Math.abs(g) * 100)}% at ${Math.round(s)}: a section may be no steeper than ${Math.round(SECTION_GRADE_MAX * 100)}% (lower the hill, or give it a longer span)`);
          else if (Math.abs(g) > SECTION_GRADE_WARN) note('steep', 'warn', s, Math.abs(g), `a grade of ${Math.round(Math.abs(g) * 100)}% at ${Math.round(s)}: a very steep face (an 18 m hill over a 30 m reach is the most that goes unsaid)`);
        }
        trailPoint(s, TRAIL_HALF_WIDTH, _p);
        trailPoint(s, -TRAIL_HALF_WIDTH, _q);
        const tilt = Math.abs(surfaceHeight(_p[0], _p[1]) - surfaceHeight(_q[0], _q[1]));
        stats.tilt = Math.max(stats.tilt, tilt);
        if (tilt > SECTION_TILT_MAX) note('tilt', 'error', s, tilt, `the tread is tipped ${tilt.toFixed(2)} m from edge to edge at ${Math.round(s)}: a hill or a hollow beside it reaches too far onto it`);
      }
      prev = h;
      prevBase = hb;
    }
    for (const r of Object.values(worst)) reasons.push({ severity: r.severity, rule: r.rule, s: r.s, message: r.message });
    for (const r of worldReasons(report)) reasons.push(r);
    for (const d of report.dropped) reasons.push({ severity: 'warn', rule: 'dropped', s: d.s, id: d.id, message: `${d.kind} ${d.id} at ${Math.round(d.s)} was left out: ${d.reason}` });
  } finally {
    if (!keep) setSection(before, { builtin });
  }
  return { ok: !reasons.some((r) => r.severity === 'error'), reasons, report, stats };
}
