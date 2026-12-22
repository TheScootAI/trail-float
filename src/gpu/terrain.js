// The ground (src/world/terrain.js makeTerrainMaterial, tripTerrainVariant; Original's branches), in TSL: four scanned
// layers chosen by biome, openness and distance to the trail, blended by their heights, parallax near the camera, the
// tread, berms, granite, burnt ground, vistas, Clear Light and the mushroom field's colours. Names and order follow the
// GLSL, whose comments say why.
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, If, float, int, vec2, vec3, vec4, mix, smoothstep, step, dot, sin, cos, texture, attribute, array, property, dFdx, dFdy, fwidth, cameraPosition, cameraViewMatrix, specularColor, specularColorBlended, specularF90, mat3, positionWorld } from 'three/tsl';
import { live, SUN } from './atmosphere.js';
import { smoothBias } from './cover.js';
import { shared, sunDir, LOW_SUN } from '../world/env.js';
import { GROUND_LAYERS, TRIP_PALETTE, RAINBOW, SHORE, GROUND2, MEADOW_TONE, SUN_XZ } from '../world/terrain.js';
import { TRAIL_HALF_WIDTH } from '../world/land.js';
import { CLEAR_LIGHT, LOOK2 } from '../styles.js';

/** height blend: the layer that stands proud wins, softened over a small depth */
const heightBlend = Fn(([w, h]) => {
  const hw = mix(vec4(-8), h.add(w.mul(1.7)), step(0.004, w)).toVar();
  const top = hw.x.max(hw.y).max(hw.z.max(hw.w)).sub(0.22);
  const b = hw.sub(top).max(0).toVar();
  return b.div(b.x.add(b.y).add(b.z).add(b.w));
}, { w: 'vec4', h: 'vec4', return: 'vec4' });

/** The mushroom field's floor in big soft patches and its tread a rainbow (terrain.js TRIP_GLSL). */
function tripColour(col, { tread, ribbon, wall, edge, td, land }) {
  const g = attribute('aTrip', 'float').smoothstep(0.2, 0.7).toVar();
  const off = g.mul(tread.oneMinus()).toVar();
  const LUM = vec3(0.2126, 0.7152, 0.0722);
  If(off.greaterThan(0), () => {
    const q = positionWorld.xz;
    const p = sin(q.x.mul(0.061).add(sin(q.y.mul(0.043)).mul(1.7)))
      .add(sin(q.y.mul(0.057).add(sin(q.x.mul(0.039).add(1.3)).mul(1.9))))
      .add(sin(q.x.add(q.y).mul(0.13).add(sin(q.x.mul(0.021)).mul(2))).mul(0.6))
      .add(sin(q.x.mul(0.37).add(sin(q.y.mul(0.23)).mul(2.1))).mul(sin(q.y.mul(0.33).add(sin(q.x.mul(0.29)).mul(1.7)))).mul(0.3));
    const u = p.mul(0.25).add(0.5).fract().mul(4).toVar();
    const i = int(u).toVar();
    const pal = array(TRIP_PALETTE.map((c) => vec3(...c)));
    const c = mix(pal.element(i), pal.element(i.add(1).mod(4)), u.fract().smoothstep(0.3, 0.7));
    col.assign(mix(col, c.mul(dot(col, LUM).mul(3.4).add(0.25).clamp(0.4, 1.35)), off));
  });
  If(g.greaterThan(0), () => {
    const across = land.w.div(edge).clamp(-1, 1);
    const rb = cos(positionWorld.z.div(RAINBOW.period).add(across.mul(RAINBOW.across)).sub(vec3(...RAINBOW.phase)).mul(6.2831853)).mul(0.5).add(0.5).toVar();
    rb.assign(mix(rb, vec3(1), RAINBOW.white));
    rb.mulAssign(wall.mul(ribbon.oneMinus()).mul(-RAINBOW.wall).add(1));
    const [a, b, lo, hi] = RAINBOW.light;
    col.assign(mix(col, rb.mul(dot(col, LUM).mul(b).add(a).clamp(lo, hi)), g.mul(tread)));
    const rim = ribbon.oneMinus().mul(smoothstep(edge.add(0.4), edge.add(0.95), td).oneMinus());
    col.mulAssign(rim.mul(g).mul(-RAINBOW.rim).add(1));
  });
}

function build(spec, { vertexColors = false, trip = false } = {}) {
  const { textures, noise, quality } = spec;
  const mat = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0, vertexColors });
  mat.name = 'ow-terrain' + (trip ? '-trip' : vertexColors ? '-ruts' : '');
  mat.owSpec = spec;
  const cols = GROUND_LAYERS.map((l) => texture(textures[l.name].col));
  const nrms = GROUND_LAYERS.map((l) => texture(textures[l.name].nrm));
  const tNoise = texture(noise);
  const uFar = live(shared.uFar);
  // what the ground's colour works out and the normal, the roughness and the sun (lights.js) then read
  const groundN = property('vec3', 'owGroundN');
  const groundRough = property('float', 'owGroundRough');
  const gloss = property('float', 'owGloss');
  const noCanopy = property('float', 'owNoCanopyV');

  mat.colorNode = Fn(() => {
    const land = attribute('aLand', 'vec4'); // x: how far from the tread; y: openness; z: biome; w: x signed across the plain trail
    const berm = attribute('aBerm', 'vec4'); // x, y: a berm; z: how burnt the land is; w: a vista's open valley
    const wxz = positionWorld.xz.toVar();
    const dx = dFdx(wxz).toVar();
    const dy = dFdy(wxz).toVar();
    const d3x = LOOK2 ? dFdx(positionWorld).toVar() : null;
    const d3y = LOOK2 ? dFdy(positionWorld).toVar() : null;
    const nzL = tNoise.sample(wxz.mul(0.012)).toVar();
    const nzM = tNoise.sample(wxz.mul(0.09)).toVar();
    const nzS = tNoise.sample(wxz.mul(0.73)).toVar();

    // --- where each layer belongs
    const td = mix(land.w.abs(), land.x.abs(), land.x.abs().smoothstep(4.5, 6.5)).toVar();
    const edge = nzS.r.sub(0.5).mul(0.26).add(nzM.g.sub(0.5).mul(0.2)).add(TRAIL_HALF_WIDTH).toVar();
    if (LOOK2 && !trip) edge.addAssign(nzS.r.sub(0.5).mul(GROUND2.rag[0]).add(nzM.g.sub(0.5).mul(GROUND2.rag[1])).mul(berm.z.mul(-GROUND2.burnRag).add(1)));
    const far = positionWorld.distance(cameraPosition).toVar();
    const long = uFar.mul(far.smoothstep(300, 450)).toVar();
    const vista = berm.w.max(long).toVar();
    If(vista.greaterThan(0), () => {
      edge.addAssign(vista.mul(far.smoothstep(150, 450).mul(0.9).add(uFar.mul(far.sub(400).max(0).mul(0.0026).min(2.2)))));
    });
    const tread = smoothstep(edge.sub(0.16), edge.add(0.2), td).oneMinus().toVar();
    const wall = berm.y.add(nzS.r.sub(0.5).mul(0.04)).smoothstep(0.03, 0.13).toVar();
    const lip = wall.mul(berm.x.sub(1).abs().smoothstep(0.04, 0.2).oneMinus()).toVar();
    const ribbon = tread.toVar();
    tread.assign(tread.max(wall));
    const verge = td.smoothstep(1, 4).oneMinus().mul(0.22);
    const grassy = nzM.g.mul(0.55).add(nzL.r.mul(0.35)).add(nzS.g.mul(0.25)).add(land.y.mul(0.55)).sub(0.08).add(verge).smoothstep(0.42, 0.62).max(long).toVar();
    const leafy = land.z.add(nzM.b.sub(0.5).mul(0.5)).smoothstep(0.05, 0.4).toVar();
    const w = vec4(vec3(leafy.oneMinus().mul(grassy.oneMinus()), leafy.mul(grassy.oneMinus()), grassy).mul(tread.oneMinus()), tread).toVar();

    // LOOK2's shore (terrain.js SHORE): aBerm.x under 0 is how high the ground stands over the water beside it, less 1 m
    const over = berm.x.min(0).add(1).toVar();
    const gravel = float(0).toVar();
    const wet = float(0).toVar();
    const grit = float(0).toVar();
    if (LOOK2) {
      // LOOK2's ground (terrain.js GROUND2 and the GLSL after it): a ragged edge, litter on the outer tread, granite's grit
      grassy.mulAssign(berm.z.smoothstep(0.15, 0.6).oneMinus().mul(land.z.negate().smoothstep(1.3, 2.6).mul(-0.8).add(1)));
      const on = smoothstep(edge.sub(GROUND2.band[0]), edge.add(GROUND2.band[1]), td).oneMinus().max(wall).toVar();
      const litter = td.add(nzS.b.sub(0.5).mul(0.5)).smoothstep(0.25, 0.85).mul(nzM.a.mul(0.55).add(nzS.g.mul(0.45)).smoothstep(0.34, 0.6)).mul(grassy.mul(-0.6).add(1)).mul(wall.oneMinus()).mul(GROUND2.litter).toVar();
      const floor = vec3(leafy.oneMinus().mul(grassy.oneMinus()), leafy.mul(grassy.oneMinus()), grassy).mul(on.oneMinus());
      w.assign(vec4(floor.add(vec3(leafy.oneMinus(), leafy, 0).mul(litter.mul(on))), on.mul(litter.oneMinus())));
      grit.assign(land.z.negate().smoothstep(1.3, 2.6).mul(nzM.r.mul(0.6).add(nzS.b.mul(0.4)).smoothstep(0.36, 0.56)));
      w.assign(mix(w, vec4(0, 0, 0, 1), grit.mul(0.9)));
      If(berm.x.lessThan(0), () => {
        const rag = nzS.r.sub(0.5).mul(0.14).add(nzM.g.sub(0.5).mul(0.36)).toVar();
        gravel.assign(over.add(rag).smoothstep(...SHORE.gravel).oneMinus());
        wet.assign(over.add(rag.mul(0.5)).smoothstep(...SHORE.wet).oneMinus());
        w.assign(mix(w, vec4(0, 0, 0, 1), gravel));
      });
    }

    // --- the photos: only the layers that show here are read
    const par = vec2(0).toVar();
    const c = [0, 1, 2, 3].map(() => vec4(0).toVar());
    const n = [0, 1, 2, 3].map(() => vec4(0.5, 0.5, 1, 1).toVar());
    const read = (maps, into) => GROUND_LAYERS.forEach((l, i) => {
      const k = 1 / l.tile;
      If(w.element(i).greaterThan(0.004), () => {
        into[i].assign(maps[i].sample(wxz.add(par).mul(k)).grad(dx.mul(k), dy.mul(k)));
      });
    });
    const heights = LOOK2
      ? () => vec4(c[0].a.add(c[0].g.sub(0.08).mul(1.4)), c[1].a.add(c[1].g.sub(0.08).mul(1.4)), c[2].a, c[3].a) // (a pale leaf or needle lies on top)
      : () => vec4(c[0].a, c[1].a, c[2].a, c[3].a);
    read(cols, c);
    const b = heightBlend(w, heights()).toVar();
    if (quality.parallax) {
      // one refinement step near the camera: slide the lookup along the view ray by the height
      If(far.lessThan(16), () => {
        const v = cameraPosition.sub(positionWorld).normalize().toVar();
        par.assign(v.xz.div(v.y.max(0.3)).mul(dot(b, vec4(c[0].a, c[1].a, c[2].a, c[3].a)).sub(0.55)).mul(0.055).mul(far.smoothstep(9, 16).oneMinus()));
        read(cols, c);
        b.assign(heightBlend(w, heights()));
      });
    }
    w.assign(b);
    if (LOOK2) If(far.lessThan(GROUND2.flat[1]), () => read(nrms, n));
    else read(nrms, n);

    // LOOK2: the tread is where its dirt shows, packed down its middle, and steep ground is bare bank laid on from the side
    const up = attribute('normal', 'vec3').normalize().toVar();
    const pack = float(0).toVar();
    const bank = float(0).toVar();
    const bankC = vec3(0).toVar();
    const bankN = vec3(0).toVar();
    if (LOOK2) {
      if (!trip) tread.assign(mix(b.w, tread, gravel.max(grit)));
      pack.assign(ribbon.mul(td.add(nzM.b.sub(0.5).mul(0.34)).add(nzS.g.sub(0.5).mul(0.24)).smoothstep(...GROUND2.pack).oneMinus()));
      const stone = float(0.62).sub(c[3].r.sub(c[3].b).div(c[3].r.add(0.001))).mul(8).clamp(0, 1).mul(dot(c[3].rgb, vec3(0.3333)).sub(0.05).mul(20).clamp(0, 1));
      c[3].assign(vec4(mix(c[3].rgb, vec3(...GROUND2.dirt).mul(nzS.a.mul(0.5).add(0.35).add(dot(c[3].rgb, vec3(0.3333)).mul(4.2))), stone.mul(pack).mul(0.88)), c[3].a));
      bank.assign(up.y.add(nzS.r.sub(0.5).mul(0.24)).add(nzM.b.sub(0.5).mul(0.4)).smoothstep(GROUND2.bank[1], GROUND2.bank[0]).oneMinus().mul(wall.oneMinus()).mul(gravel.oneMinus()).mul(tread.oneMinus()));
      If(bank.greaterThan(0.1), () => {
        const side = up.x.abs().add(nzS.b.sub(0.5).mul(0.3)).greaterThan(up.z.abs()).toVar();
        const face = (v) => side.select(v.zy, v.xy).mul(0.45).toVar();
        const [q, qx, qy] = [positionWorld, d3x, d3y].map(face);
        const c0 = cols[0].sample(q).grad(qx, qy).toVar();
        const n0 = nrms[0].sample(q).grad(qx, qy).xy.mul(2).sub(1).toVar();
        bank.assign(bank.add(c0.a.sub(0.5).mul(0.9)).smoothstep(0.32, 0.62));
        bankC.assign(c0.rgb.mul(c0.a.mul(0.9).add(0.45)));
        bankN.assign(side.select(vec3(0, n0.y, n0.x), vec3(n0.x, n0.y, 0)));
      }).Else(() => {
        bank.assign(0);
      });
    }

    // --- colour
    const col = c[0].rgb.mul(b.x).add(c[1].rgb.mul(b.y)).add(c[2].rgb.mul(b.z)).add(c[3].rgb.mul(b.w).mul(vec3(1.82, 1.69, 1.48))).toVar();
    if (LOOK2) {
      col.assign(mix(col, bankC, bank));
      b.assign(b.mul(bank.oneMinus()).add(vec4(bank, 0, 0, 0)));
    }
    const offTread = tread.oneMinus().toVar();
    col.mulAssign(mix(nzL.g.mul(0.5).add(0.78), nzL.g.mul(0.12).add(0.96), b.w));
    col.assign(mix(col, col.mul(vec3(0.72, 0.7, 0.66)), nzM.r.smoothstep(0.55, 0.8).mul(offTread).mul(0.6)));
    const shoulder = smoothstep(edge.sub(0.1), edge.add(0.25), td).mul(smoothstep(edge.add(0.5), edge.add(1.7), td).oneMinus()).mul(wall.oneMinus()).mul(LOOK2 ? offTread : 1).toVar();
    col.mulAssign(shoulder.mul(-0.22).add(1));
    col.mulAssign(mix(vec3(1), vec3(0.7, 0.66, 0.62), wall.mul(ribbon.oneMinus()).mul(lip.oneMinus())).mul(lip.mul(0.3).add(1)));
    const worn = ribbon.mul(td.smoothstep(0, 0.5).oneMinus()).toVar();
    col.mulAssign(worn.mul(0.12).add(1));
    const core = float(0).toVar();
    if (CLEAR_LIGHT) {
      core.assign(ribbon.mul(td.add(nzM.b.sub(0.5).mul(0.22)).add(nzS.g.sub(0.5).mul(0.12)).smoothstep(0.2, 0.75).oneMinus()));
      col.mulAssign(mix(vec3(1), mix(vec3(1.08, 0.97, 0.82), vec3(1.18, 1.04, 0.84), core), b.w));
      const [t0, t1, tk] = MEADOW_TONE;
      const sward = LOOK2 ? mix(vec3(...GROUND2.wood[0]), mix(vec3(...GROUND2.lush), vec3(...GROUND2.dry), nzL.b.mul(tk).add(nzM.r.mul(1 - tk)).smoothstep(t0, t1)), land.y.smoothstep(GROUND2.wood[1], GROUND2.wood[2]).mul(berm.x.negate().smoothstep(0, 0.7).mul(-0.8).add(1))) : vec3(0.78, 1.04, 0.68);
      col.mulAssign(mix(vec3(1), mix(vec3(0.76, 0.84, 0.78), sward, b.z), b.w.oneMinus().mul(wall.oneMinus())));
      col.mulAssign(shoulder.mul(nzS.b.mul(0.7).add(nzM.r.mul(0.5)).smoothstep(0.2, 0.55)).mul(-0.24).add(1));
      // the board's weight on the dirt
      const gap = positionWorld.sub(live(shared.uRider).xyz).toVar();
      If(dot(gap.xz, gap.xz).lessThan(1.6), () => {
        const dir = live(shared.uRiderDir);
        const q = vec2(dot(gap.xz, dir.xz), dot(gap.xz, vec2(dir.z.negate(), dir.x))).div(vec2(0.62, 0.24)).toVar();
        col.mulAssign(dot(q, q).mul(-2.2).exp().mul(gap.y.abs().smoothstep(0.08, 0.5).oneMinus()).mul(-0.38).add(1));
      });
    }
    if (LOOK2) {
      // loose grit on the tread's sides, duller than its packed middle, and damp here and there
      col.assign(mix(col, vec3(dot(col, vec3(0.3333))).mul(vec3(1.24, 1, 0.68)), pack.oneMinus().mul(tread).mul(0.4)));
      col.mulAssign(nzM.a.mul(0.7).add(nzS.a.mul(0.3)).smoothstep(0.48, 0.68).mul(-0.2).add(0.06).mul(tread).add(1));
      col.assign(mix(col, vec3(dot(col, vec3(0.3333))).mul(vec3(...GROUND2.ashTread)), berm.z.mul(tread).mul(pack.mul(-0.3).add(0.62)))); // (a burn's ash)
      col.mulAssign(berm.z.mul(tread).mul(td.add(nzS.b.sub(0.5).mul(0.5)).smoothstep(0.35, 0.95)).mul(-0.45).add(1)); // (soot)
      // a meadow from afar (terrain.js GROUND2_FIELD_GLSL): clumps lit from the sun's side, bands of sage and tawny, lines of willow
      const mead = b.z.mul(offTread).mul(berm.z.oneMinus()).toVar();
      If(mead.greaterThan(0.01).and(far.greaterThan(GROUND2.field[0])), () => {
        const away = far.smoothstep(...GROUND2.field).mul(mead).toVar();
        const wide = tNoise.sample(wxz.mul(0.0031)).toVar();
        const side = nzM.a.sub(tNoise.sample(wxz.add(vec2(...SUN_XZ).mul(1.1)).mul(0.09)).a).toVar();
        const tuft = nzM.a.mul(0.6).add(nzS.b.mul(0.4)).smoothstep(0.45, 0.55);
        col.mulAssign(mix(vec3(1), mix(vec3(0.82, 0.93, 0.92), vec3(1.2, 1.04, 0.88), wide.r.mul(0.75).add(nzL.r.mul(0.25)).smoothstep(0.38, 0.62)), away));
        col.mulAssign(away.mul(tuft.mul(0.36).sub(0.18).add(side.clamp(-0.14, 0.14).mul(1.8))).add(1));
        const line = wide.g.sub(0.5).abs().div(GROUND2.willowW).add(nzM.r.sub(0.5).mul(2.2)).smoothstep(0.45, 1).oneMinus()
          .mul(far.smoothstep(...GROUND2.willow)).mul(up.y.smoothstep(0.93, 0.975)).mul(land.x.abs().smoothstep(6, 14));
        col.assign(mix(col, vec3(...GROUND2.willowC).mul(nzM.b.mul(1.3).add(0.55)).mul(side.clamp(-0.14, 0.14).mul(5).add(1)), line.mul(mead).mul(0.93)));
      });
    }
    const granite = land.z.negate().smoothstep(1.3, 2.6).toVar();
    col.assign(mix(col, vec3(dot(col, vec3(0.3333))).mul(LOOK2 ? vec3(0.98, 0.8, 0.58).mul(grit.mul(-0.8).add(1.7)) : vec3(1.02, 1, 0.95)).add(LOOK2 ? 0 : 0.02), granite.mul(LOOK2 ? grit.mul(0.45).add(0.45) : 0.66).mul(offTread)));
    col.mulAssign(granite.mul(tread).mul(LOOK2 ? 0.34 : 0.2).add(1));
    const burn = berm.z.mul(1.4).sub(0.25).add(nzM.g.sub(0.5).mul(0.5)).smoothstep(0, 1).mul(offTread).mul(LOOK2 ? gravel.mul(-0.7).add(1) : 1).toVar();
    If(burn.greaterThan(0), () => {
      const g = dot(col, vec3(0.3333)).toVar();
      if (LOOK2) {
        // black char, grey ash in drifts, scorched brown needles
        const k = g.div(0.075).clamp(0, 3).pow(1.5).toVar();
        const burnt = mix(vec3(0.036, 0.035, 0.034).mul(k).add(vec3(0.017, 0.0165, 0.016)), vec3(0.07, 0.044, 0.028).mul(k.mul(0.7).add(0.3)), nzM.a.mul(0.6).add(nzS.g.mul(0.4)).smoothstep(0.52, 0.68).mul(0.6));
        col.assign(mix(col, mix(burnt, vec3(0.115, 0.111, 0.106).mul(k.mul(0.6).add(0.4)), nzM.b.mul(0.6).add(nzS.r.mul(0.4)).smoothstep(0.44, 0.7).mul(0.8)), burn));
        return;
      }
      const ash = nzM.b.mul(0.65).add(nzS.r.mul(0.45)).add(nzL.g.mul(0.2)).smoothstep(0.66, 0.9);
      const char = vec3(g).mul(vec3(0.17, 0.16, 0.15)).add(0.002);
      col.assign(mix(col, mix(char, vec3(g).mul(vec3(0.62, 0.6, 0.58)).add(0.015), ash.mul(0.45)), burn));
    });
    col.mulAssign(berm.z.mul(tread).mul(0.12).add(1));
    noCanopy.assign(LOOK2 ? vista.max(land.y.smoothstep(...GROUND2.open)) : vista);
    If(vista.greaterThan(0), () => {
      const sward = vista.mul(b.z).mul(offTread);
      col.assign(mix(col, col.mul(LOOK2 ? vec3(0.97, 1, 0.92) : vec3(0.8, 1.05, 0.62)).mul(nzL.g.mul(-0.24).add(1.06)), sward.mul(0.85)));
      col.mulAssign(vista.mul(tread).mul(0.14).add(1));
      If(uFar.greaterThan(0), () => {
        const lean = dot(up, SUN).sub(sunDir.y).clamp(-0.15, 0.15);
        col.mulAssign(uFar.mul(vista).mul(lean.mul(2.2).mul(offTread).add(tread.mul(0.3).mul(far.smoothstep(200, 600)))).add(1));
      });
    });
    if (LOOK2) {
      const px = fwidth(over).add(0.0001).toVar();
      If(berm.x.lessThan(0), () => {
        col.mulAssign(mix(vec3(1), vec3(...SHORE.tint).mul(c[3].a.mul(0.95).add(0.55)).mul(nzM.b.mul(0.4).add(0.8)), gravel.mul(ribbon.oneMinus())));
        col.mulAssign(mix(vec3(1), vec3(...SHORE.dark), wet));
        col.mulAssign(over.min(0).mul(vec3(...SHORE.sink)).exp());
        const lap = over.add(nzS.b.sub(0.5).mul(0.05)).sub(sin(live(shared.uTime).mul(1.3).add(nzL.r.mul(9)).add(nzM.b.mul(5))).mul(0.008));
        const foam = px.mul(0.5).add(0.004).sub(lap.abs()).div(px).clamp(0, 1).mul(float(0.008).div(px).min(1))
          .mul(nzS.g.mul(0.6).add(nzM.g.mul(0.45)).smoothstep(0.42, 0.62)).mul(up.y.smoothstep(0.93, 0.98));
        col.assign(mix(col, vec3(0.62, 0.66, 0.64), foam.mul(0.5)));
      });
    }
    if (trip) tripColour(col, { tread, ribbon, wall, edge, td, land });

    const nb = n[0].xyz.mul(b.x).add(n[1].xyz.mul(b.y)).add(n[2].xyz.mul(b.z)).add(n[3].xyz.mul(b.w)).toVar();
    const nxy = nb.xy.mul(2).sub(1).mul(1.25).mul(core.mul(-0.3).add(1)).toVar();
    const near = LOOK2 ? far.smoothstep(...GROUND2.flat).oneMinus().toVar() : null;
    if (LOOK2) nb.z.assign(mix(0.94, nb.z, near));
    if (LOOK2) nxy.mulAssign(pack.mul(-0.6).add(1).mul(near).mul(bank.oneMinus()).mul(GROUND2.relief));
    // texture u runs along world +x and v along world +z
    groundN.assign(up.add(vec3(nxy.x, 0, nxy.y)).add(LOOK2 ? bankN.mul(bank) : vec3(0)).normalize());
    // LOOK2: a grazing sun: a stone's far side stays lit by this much, or the whole floor breaks into black specks
    if (LOOK2) groundN.assign(groundN.add(SUN.mul(dot(up, SUN).mul(GROUND2.shade).sub(dot(groundN, SUN)).max(0))).normalize());
    groundRough.assign(nb.z.mul(worn.mul(-0.12).add(1)).clamp(0.35, 1));
    if (LOOK2) groundRough.assign(mix(groundRough, over.greaterThan(-0.01).select(float(0.66), float(0.95)), wet.mul(0.75)));
    if (LOOK2) gloss.assign(b.z.mul(-GROUND2.matt[0]).sub(b.x.add(b.y).mul(GROUND2.matt[1])).add(1).mul(burn.mul(-GROUND2.matt[2]).add(1)));
    return vec4(col, 1);
  })();
  if (LOOK2) {
    // a sward, litter and char have less sheen (GROUND2.matt)
    mat.setupSpecular = () => {
      specularColor.assign(gloss.mul(0.04));
      specularColorBlended.assign(gloss.mul(0.04));
      specularF90.assign(gloss);
    };
  }
  mat.roughnessNode = groundRough;
  mat.normalNode = mat3(cameraViewMatrix).mul(groundN).normalize();
  mat.receivedShadowPositionNode = smoothBias(); // (along the photo's normals every stone looked the shadow up elsewhere: grain along its edge)
  mat.owNoCanopy = noCanopy;
  mat.owOpen = attribute('aLand', 'vec4').y;
  if (LOW_SUN) {
    mat.owGround = float(1);
    mat.owRim = 0;
  }
  return mat;
}

export const terrainMaterial = (textures, noise, quality) => build({ textures, noise, quality });
/** The ruts' strip: the same ground with vertex colours multiplied in. */
export const terrainVariant = (base) => build(base.owSpec, { vertexColors: true });
/** The tiles by a mushroom field. */
export const tripTerrain = (base) => build(base.owSpec, { trip: true });
