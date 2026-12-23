// Warning signs before the sharp bends: a park-service style trail sign, a chocolate-brown
// portrait panel with a white rounded border, a white rounded-square frame holding a bold white
// arrow the way the bend goes, and for a hairpin a U-turn arrow with a strip of three chevrons
// under it where a park sign would have its lettering. Brown and white only.
//
// land.js owns where they stand and what they say (trailSigns: one shape, one place; the
// physics runs into the same posts through signCollide). This only draws the ones near the
// camera. The faces are painted once on a canvas, so there is nothing to download, and
// each kind of sign is two triangles with its own cell of that one picture: nine
// instanced meshes share two materials, and a mesh with nothing to show is not drawn at all.
//
// The second row of the picture is the tutorial signs by the start line (land.js
// tutorialSigns): LEAN, STEER, JUMP and BONK, each a white pictogram in the white frame over a
// bold white word and two or three short lines naming the control on a pad / touch and on keys.
// Never mirrored. Their panel is TUT_SCALE times the warning signs' so the lettering reads.
//
// A fifth cell on the top row is the STEEP DROP sign (land.js trailSteepSigns): painted and sized
// like a tutorial sign (a pictogram of the tread falling away, the word STEEP, two short lines).
// A sixth column on the top row is the LONG STEEP sign (land.js trailLongSigns): LONG over STEEP,
// BRAKE!, RUTS · GO SLOW, and a steep face with two ruts down it.
// A third row holds the slow areas' signs (land.js trailSlowSigns, world/slowplan.js): FORD / SLOW
// (stepping slabs over wavy water), BOULDERS / SLOW (rocks either side of a weaving line) and SPLIT /
// NARROW (the tread forking round an island).

import * as THREE from 'three';
import { groundHeight, pumpSigns, signCollide, trailheadSigns, trailLongSigns, trailSigns, trailSlowSigns, trailSteepSigns, tutorialSigns } from './land.js';
import { skillSigns } from './skillplan.js';

const AHEAD = 170; // m of world z either side of the camera that signs are drawn in
const REBUILD = 8; // m the camera travels between looks at the list
const CAPACITY = 16; // signs of one kind at once (a mountain has six in 300 m)

// The sign, in metres, standing on the origin and facing +z.
const PANEL_W = 1.0; // a portrait panel, bigger than a real trail marker so that it is something at 30 m on a phone
const PANEL_H = 1.4; // (same 0.715 aspect as the atlas cell)
const CENTRE = 2.0; // height of the panel's centre: its top is at 2.7 m
const POST_TOP = 2.55;
const POST = 0.09;
const FACE_Z = POST / 2 + 0.012;

// The tutorial signs: the same panel, larger, and a little lower so the top stays near the warning signs'.
const TUT_SCALE = 1.2;
const TUT_CENTRE = 1.84; // 1.0 m to 2.68 m

// The picture: two rows of four panels (a cell is 256 x 358 design units, painted at SCALE),
// the warning signs on top and the tutorial signs under them, with a strip of weathered wood
// between the rows that also serves as the backs. A cell's aspect equals the panel's (0.715).
const SCALE = 2;
const CELL_W = 256 * SCALE;
const CELL_H = 358 * SCALE;
const ROW2 = 768; // top of the second row (the gap keeps mipmaps of one row out of the other)
const ROW3 = 1536; // ... and of the third
const ATLAS_W = 7 * CELL_W; // (four to a row; in the fifth column the STEEP DROP sign on the top row and the pump track's on the second; in the sixth a Sidewinder's trailhead sign on the top row and the SKILLS sign on the second; in the seventh the LONG STEEP sign on the top row)
const ATLAS_H = 2304;
const KINDS = ['sharp-right', 'sharp-left', 'hairpin-right', 'hairpin-left'];
const SKILLS = 'skills'; // before a skills feature in the trail (world/skillplan.js): the sixth column of the second row
const TUT_KINDS = ['tut-lean', 'tut-steer', 'tut-jump', 'tut-bonk', 'pump', SKILLS];
const STEEP = 'steep';
const TRAILHEAD = 'trailhead'; // a Sidewinder's (land.js trailheadSigns): the sixth column of the top row
const LONG = 'longsteep'; // a long steep's (land.js trailLongSigns): the seventh column of the top row
const TOP = [STEEP, TRAILHEAD, LONG]; // the top row's tutorial-sized panels, from the fifth column on
const SLOW = ['ford', 'boulders', 'split']; // the third row: the slow areas' (world/slowplan.js), tutorial-sized
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
// what each tutorial sign says: a word, then short lines (each is shrunk to fit if it must)
const TUT_TEXT = {
  'tut-lean': ['LEAN', 'UP = GO', 'DOWN = BRAKE', 'L STICK \u00b7 W S'],
  'tut-steer': ['STEER', 'LEFT / RIGHT', 'R STICK \u00b7 A D'],
  'tut-jump': ['JUMP', 'TAP TO HOP', 'BUTTON \u00b7 SPACE'],
  'tut-bonk': ['BONK', 'HOLD JUMP', 'LET GO AS YOU', 'HIT A ROCK'],
  pump: ['PUMP', 'TRACK', 'ROLLERS \u00b7 BERMS', 'LAP THE LOOP'],
  [STEEP]: ['STEEP', 'DROP AHEAD', 'ROLL IN SLOW'],
  [LONG]: ['LONG STEEP', 'BRAKE!', 'RUTS \u00b7 GO SLOW'],
  [SKILLS]: ['SKILLS', 'IN THE TRAIL', 'RIDE OR GO ROUND'],
  [TRAILHEAD]: ['SIDEWINDER', 'DOWNHILL \u00b7 300 FT', 'BERM SWITCHBACKS'],
  ford: ['FORD', 'SLOW', 'STEP STONES \u00b7 WATER'],
  boulders: ['BOULDERS', 'SLOW', 'WEAVE THROUGH'],
  split: ['SPLIT', 'NARROW', 'PICK A SIDE'],
};
const BROWN = '#633f20';
const WHITE = '#f4f1e8';
const WOOD = '#4a3019';

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Filled triangle arrowhead with its tip at (x, y), pointing along `ang`. */
function arrowHead(g, x, y, ang, sz) {
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(-sz * 1.4, -sz);
  g.lineTo(-sz * 1.4, sz);
  g.closePath();
  g.fill();
  g.restore();
}

/** One tutorial panel, in design units (256 x 358), never mirrored. */
function paintTutorial(g, kind) {
  g.fillStyle = BROWN;
  g.fillRect(0, 0, 256, 358);
  g.strokeStyle = WHITE;
  g.fillStyle = WHITE;
  g.lineJoin = 'round';
  g.lineCap = 'butt';
  g.lineWidth = 10;
  roundRect(g, 13, 13, 230, 332, 24);
  g.stroke();
  // the frame: smaller than a warning sign's, to leave room for the words
  const size = 118;
  const cy = 32 + size / 2;
  g.lineWidth = 7;
  roundRect(g, 128 - size / 2, cy - size / 2, size, size, 20);
  g.stroke();
  g.save();
  g.translate(128, cy);
  g.lineWidth = 18;
  if (kind === TRAILHEAD) {
    // the trail seen from above: switchbacks down the hill, and an arrow off the bottom
    g.lineWidth = 10;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(-40, -42);
    g.lineTo(34, -42);
    g.arc(34, -28, 14, -Math.PI / 2, Math.PI / 2);
    g.lineTo(-30, -14);
    g.arc(-30, 0, 14, -Math.PI / 2, Math.PI / 2, true);
    g.lineTo(34, 14);
    g.arc(34, 28, 14, -Math.PI / 2, Math.PI / 2);
    g.lineTo(-18, 42);
    g.stroke();
    arrowHead(g, -44, 42, Math.PI, 13);
  } else if (kind === STEEP) {
    // the tread seen from the side: level, over the lip, down the face, out at the bottom ...
    g.lineWidth = 11;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-46, -20);
    g.lineTo(-14, -20);
    g.lineTo(22, 38);
    g.lineTo(46, 38);
    g.stroke();
    // ... and an arrow down the fall line above it
    g.lineWidth = 9;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(6, -42);
    g.lineTo(31, -2);
    g.stroke();
    arrowHead(g, 40, 13, Math.atan2(58, 36), 12);
  } else if (kind === LONG) {
    // a long face, not a lip: a short level, then down and down at a steep slant ...
    g.lineWidth = 11;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-50, -42);
    g.lineTo(-38, -42);
    g.lineTo(28, 34);
    g.lineTo(46, 34);
    g.stroke();
    // ... worn into ruts: two grooves running down it, under the line
    g.lineWidth = 7;
    for (const o of [15, 28]) {
      // (offset square to the face, down and to the left: under it)
      const nx = -0.75 * o;
      const ny = 0.66 * o;
      g.beginPath();
      g.moveTo(-30 + nx, -33 + ny);
      g.lineTo(18 + nx, 22 + ny);
      g.stroke();
    }
  } else if (kind === 'ford') {
    // flat stones across wavy water
    g.lineWidth = 6;
    g.lineCap = 'round';
    for (const y of [-26, 30]) {
      g.beginPath();
      for (let x = -50; x <= 50; x += 4) {
        const yy = y + 5 * Math.sin(x / 7);
        if (x === -50) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
    }
    for (const [x, y, w] of [[-34, 2, 26], [-2, -6, 24], [28, 6, 26]]) {
      roundRect(g, x - w / 2, y - 7, w, 14, 6);
      g.fill();
    }
    g.lineCap = 'butt';
  } else if (kind === 'boulders') {
    // a weaving line between boulders
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-6, 52);
    g.bezierCurveTo(30, 28, -34, 2, 4, -22);
    g.bezierCurveTo(22, -34, 10, -44, 6, -52);
    g.stroke();
    for (const [x, y, r] of [[-26, 30, 13], [26, 6, 12], [-22, -26, 11], [30, -40, 8]]) {
      g.beginPath();
      g.ellipse(x, y, r * 1.15, r, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.lineCap = 'butt';
  } else if (kind === 'split') {
    // the tread from above: one path forking round an island and joining again
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, 52);
    g.lineTo(0, 34);
    g.bezierCurveTo(0, 22, -26, 20, -26, 4);
    g.lineTo(-26, -8);
    g.bezierCurveTo(-26, -24, 0, -24, 0, -36);
    g.lineTo(0, -52);
    g.moveTo(0, 34);
    g.bezierCurveTo(0, 22, 26, 20, 26, 4);
    g.lineTo(26, -8);
    g.bezierCurveTo(26, -24, 0, -24, 0, -36);
    g.stroke();
    g.lineCap = 'butt';
  } else if (kind === SKILLS) {
    // a seesaw seen from the side: the plank tipped on its trestle, and the ground
    g.lineCap = 'round';
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(-46, 22);
    g.lineTo(46, -24);
    g.stroke();
    g.beginPath();
    g.moveTo(0, -4);
    g.lineTo(-17, 36);
    g.lineTo(17, 36);
    g.closePath();
    g.fill();
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-48, 40);
    g.lineTo(48, 40);
    g.stroke();
    g.lineCap = 'butt';
  } else if (kind === 'tut-lean') {
    // up and down: go and brake
    g.beginPath();
    g.moveTo(0, -22);
    g.lineTo(0, 22);
    g.stroke();
    arrowHead(g, 0, -48, -Math.PI / 2, 20);
    arrowHead(g, 0, 48, Math.PI / 2, 20);
  } else if (kind === 'pump') {
    // three rollers and the line a rider takes over them
    g.lineCap = 'round';
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(-48, 26);
    for (let x = -48; x <= 48; x += 4) g.lineTo(x, 26 - 17 * (1 - Math.cos(((x + 48) / 32) * 2 * Math.PI)));
    g.stroke();
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-48, 42);
    g.lineTo(48, 42);
    g.stroke();
    g.beginPath();
    g.arc(-14, -30, 8, 0, Math.PI * 2);
    g.fill();
    g.lineCap = 'butt';
  } else if (kind === 'tut-steer') {
    // left and right
    g.beginPath();
    g.moveTo(-22, 0);
    g.lineTo(22, 0);
    g.stroke();
    arrowHead(g, -48, 0, Math.PI, 20);
    arrowHead(g, 48, 0, 0, 20);
  } else {
    // the board seen from the side (deck and wheel) and the hop it makes: over a rock for a bonk
    const bonk = kind === 'tut-bonk';
    g.lineCap = 'round';
    if (bonk) {
      // the rock, on the ground line
      g.beginPath();
      g.moveTo(-14, 40);
      g.quadraticCurveTo(-12, 16, 4, 14);
      g.quadraticCurveTo(18, 14, 20, 40);
      g.closePath();
      g.fill();
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(-46, 41);
      g.lineTo(46, 41);
      g.stroke();
    } else {
      // the board, on the ground
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(-34, 32);
      g.lineTo(34, 32);
      g.stroke();
      g.beginPath();
      g.arc(0, 34, 11, 0, Math.PI * 2);
      g.fill();
    }
    // the hop: up from the left and down on the right
    g.lineWidth = 9;
    g.lineCap = 'butt';
    const [x0, y0, cx, cy2, x1, y1] = bonk ? [-44, 30, -4, -64, 30, 6] : [-40, 14, 0, -66, 32, -4];
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(cx, cy2, x1, y1);
    g.stroke();
    const ang = Math.atan2(y1 - cy2, x1 - cx); // the curve's direction where it ends
    arrowHead(g, x1 + 15 * Math.cos(ang), y1 + 15 * Math.sin(ang), ang, 11);
  }
  g.restore();
  // the words: a bold title nearly the width of the panel, then the lines under it
  let [title, ...lines] = TUT_TEXT[kind];
  if (kind === 'pump' || kind === LONG) {
    // two words of title: PUMP over TRACK, LONG over STEEP
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = `800 52px ${FONT}`;
    const [w1, w2] = kind === LONG ? ['LONG', 'STEEP'] : ['PUMP', 'TRACK'];
    g.fillText(w1, 128, 208);
    g.fillText(w2, 128, 256);
    if (kind === LONG) {
      // (two lines of caption: BRAKE! large, then RUTS · GO SLOW)
      g.font = `800 32px ${FONT}`;
      g.fillText(lines[0], 128, 294);
      g.font = `800 21px ${FONT}`;
      g.fillText(lines[1], 128, 322);
      return;
    }
    g.font = `800 22px ${FONT}`;
    g.fillText(lines[1], 128, 290);
    g.fillText(lines[2], 128, 318);
    return;
  }
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const fit = (text, px, y, maxW) => {
    g.font = `800 ${px}px ${FONT}`;
    const w = g.measureText(text).width;
    if (w > maxW) g.font = `800 ${Math.floor((px * maxW) / w)}px ${FONT}`;
    g.fillText(text, 128, y);
  };
  if (SLOW.includes(kind)) {
    // (the slow areas': the word, then SLOW / NARROW large, then a short line)
    fit(title, 56, 222, 204);
    fit(lines[0], 40, 270, 200);
    fit(lines[1], 22, 312, 200);
    return;
  }
  if (kind === TRAILHEAD) fit('SIERRA', 30, 186, 200); // (its name is two words: the small one sits over the title)
  fit(title, 60, kind === TRAILHEAD ? 226 : 222, 200);
  const n = lines.length;
  const lh = n > 2 ? 33 : 40;
  const y0 = n > 2 ? 260 : 268;
  lines.forEach((line, k) => fit(line, n > 2 ? 27 : 30, y0 + k * lh, 194));
}

function paintAtlas() {
  const cv = document.createElement('canvas');
  cv.width = ATLAS_W;
  cv.height = ATLAS_H;
  const g = cv.getContext('2d');
  g.fillStyle = WOOD; // the backs
  g.fillRect(0, 0, ATLAS_W, ATLAS_H);
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  KINDS.forEach((kind, i) => {
    const [severity, dir] = kind.split('-');
    g.save();
    g.translate(i * CELL_W, 0);
    g.scale(SCALE, SCALE);
    g.fillStyle = BROWN; // the whole cell, so nothing else bleeds in when it is drawn small
    g.fillRect(0, 0, 256, 358);
    // everything below is drawn for a right-hander and mirrored for a left-hander
    if (dir === 'left') {
      g.translate(256, 0);
      g.scale(-1, 1);
    }
    // the bold border, inset from the edge
    g.strokeStyle = WHITE;
    g.lineWidth = 10;
    roundRect(g, 13, 13, 230, 332, 24);
    g.stroke();
    // the frame, and the arrow in it
    g.fillStyle = WHITE;
    g.lineWidth = 8;
    const hairpin = severity === 'hairpin';
    const size = hairpin ? 156 : 184;
    const cy = hairpin ? 46 + size / 2 : 179;
    roundRect(g, 128 - size / 2, cy - size / 2, size, size, 26);
    g.stroke();
    g.save();
    g.translate(128, cy);
    g.strokeStyle = WHITE;
    g.lineWidth = hairpin ? 28 : 32;
    const head = (x, y, ang, sz) => {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      g.beginPath();
      g.moveTo(sz, 0);
      g.lineTo(-sz * 0.55, -sz * 0.95);
      g.lineTo(-sz * 0.55, sz * 0.95);
      g.closePath();
      g.fill();
      g.restore();
    };
    if (!hairpin) {
      // up from the bottom, then round to the right
      g.translate(-8, 2);
      g.beginPath();
      g.moveTo(-26, 62);
      g.lineTo(-26, 12);
      g.arcTo(-26, -30, 14, -30, 40);
      g.lineTo(26, -30);
      g.stroke();
      head(48, -30, 0, 34);
    } else {
      // up, right round, and back down the way it came: a hairpin
      g.translate(0, -2);
      g.beginPath();
      g.moveTo(-36, 50);
      g.lineTo(-36, -12);
      g.arc(0, -12, 36, Math.PI, 0);
      g.lineTo(36, 14);
      g.stroke();
      head(36, 34, Math.PI / 2, 32);
    }
    g.restore();
    if (hairpin) {
      // three chevrons where the lettering would be
      g.strokeStyle = WHITE;
      g.lineWidth = 17;
      g.lineJoin = 'miter';
      g.lineCap = 'butt';
      for (let k = -1; k <= 1; k++) {
        const x = 128 + k * 54;
        g.beginPath();
        g.moveTo(x - 17, 252);
        g.lineTo(x + 17, 288);
        g.lineTo(x - 17, 324);
        g.stroke();
      }
    }
    g.restore();
  });
  TUT_KINDS.forEach((kind, i) => {
    g.save();
    g.translate(i * CELL_W, ROW2);
    g.scale(SCALE, SCALE);
    paintTutorial(g, kind);
    g.restore();
  });
  TOP.forEach((kind, i) => {
    g.save();
    g.translate((4 + i) * CELL_W, 0);
    g.scale(SCALE, SCALE);
    paintTutorial(g, kind);
    g.restore();
  });
  SLOW.forEach((kind, i) => {
    g.save();
    g.translate(i * CELL_W, ROW3);
    g.scale(SCALE, SCALE);
    paintTutorial(g, kind);
    g.restore();
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The face of one kind of sign: the panel and its back. */
function faceGeometry(kind) {
  const top = TOP.includes(kind);
  const slow = SLOW.includes(kind);
  const tut = top || slow || TUT_KINDS.includes(kind); // (the STEEP DROP, trailhead, LONG STEEP and slow areas' signs are tutorial-sized panels)
  const pos = [];
  const nrm = [];
  const uv = [];
  const idx = [];
  const U = (px) => px / ATLAS_W;
  const V = (py) => 1 - py / ATLAS_H; // (the canvas is flipped on upload: its top row is v = 1)
  /** Four corners (anticlockwise seen from +z) with their pixels in the picture; `back` turns the quad to face -z. */
  const quad = (corners, pixels, back) => {
    const base = pos.length / 3;
    corners.forEach(([x, y], i) => {
      pos.push(x, y, back ? FACE_Z - 0.012 : FACE_Z);
      nrm.push(0, 0, back ? -1 : 1);
      uv.push(U(pixels[i][0]), V(pixels[i][1]));
    });
    idx.push(...(back ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((k) => base + k));
  };
  const BACK = [[700, 728], [760, 728], [760, 756], [700, 756]]; // (the wood between the rows)
  // bottom left, bottom right, top right, top left (the viewer's left is -x)
  const w = (PANEL_W / 2) * (tut ? TUT_SCALE : 1);
  const h = (PANEL_H / 2) * (tut ? TUT_SCALE : 1);
  const c = tut ? TUT_CENTRE : CENTRE;
  const d = [[-w, c - h], [w, c - h], [w, c + h], [-w, c + h]];
  const tx = (top ? 4 + TOP.indexOf(kind) : slow ? SLOW.indexOf(kind) : (tut ? TUT_KINDS : KINDS).indexOf(kind)) * CELL_W;
  const ty = slow ? ROW3 : tut && !top ? ROW2 : 0;
  quad(d, [[tx, ty + CELL_H], [tx + CELL_W, ty + CELL_H], [tx + CELL_W, ty], [tx, ty]], false);
  quad(d, BACK, true);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

export class Signs {
  constructor(scene) {
    this.kind = 'sign'; // crash cause reported by the physics for a post
    this.group = new THREE.Group();
    this.group.name = 'signs';
    scene.add(this.group);
    const map = paintAtlas();
    // The paint also glows a little by itself: a sign that goes dark under the canopy cannot be read.
    this.faceMaterial = new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.45 });
    this.postMaterial = new THREE.MeshLambertMaterial({ color: 0x5e4527 });
    const instanced = (geometry, material, castShadow) => {
      const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY);
      mesh.count = 0;
      mesh.frustumCulled = false; // (count is managed here: only the few signs about are in the buffer)
      mesh.castShadow = castShadow; // the post only: a shadow draw for each kind of face is not worth its panel on the ground
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    this.posts = instanced(new THREE.BoxGeometry(POST, POST_TOP + 0.5, POST).translate(0, (POST_TOP - 0.5) / 2, 0), this.postMaterial, true);
    this.faces = {};
    for (const kind of [...KINDS, ...TUT_KINDS, ...TOP, ...SLOW]) this.faces[kind] = instanced(faceGeometry(kind), this.faceMaterial, false);
    this.near = []; // the signs being drawn
    this.at = null; // camera z of the last look
  }

  update(camera) {
    const z = camera.position.z;
    if (this.at !== null && Math.abs(z - this.at) < REBUILD) return;
    this.at = z;
    this.near.length = 0;
    trailSigns(z - AHEAD, z + AHEAD, this.near);
    if (z - AHEAD < 200) for (const g of tutorialSigns()) if (g.s >= z - AHEAD && g.s < z + AHEAD) this.near.push(g); // the ones by the start line
    pumpSigns(z - AHEAD, z + AHEAD, this.near); // a pump track's, at its run-in
    trailSteepSigns(z - AHEAD, z + AHEAD, this.near); // STEEP DROP, before the lip of each steep drop
    trailLongSigns(z - AHEAD, z + AHEAD, this.near); // LONG STEEP, before the lip of each long steep
    skillSigns(z - AHEAD, z + AHEAD, this.near); // SKILLS, before each feature in the trail (its post is the Skills' collider)
    trailheadSigns(z - AHEAD, z + AHEAD, this.near); // SIERRA SIDEWINDER, at the top of each
    trailSlowSigns(z - AHEAD, z + AHEAD, this.near); // FORD, BOULDERS, SPLIT: before each ford, boulder garden and trail split (world/slowplan.js)
    const meshes = [this.posts, ...Object.values(this.faces)];
    for (const mesh of meshes) mesh.count = 0;
    for (const g of this.near) {
      const face = this.faces[g.kind ?? g.severity + '-' + g.dir];
      if (this.posts.count >= CAPACITY || face.count >= CAPACITY) break;
      _m.compose(_p.set(g.x, groundHeight(g.x, g.z), g.z), _q.setFromAxisAngle(UP, g.yaw), _s);
      this.posts.setMatrixAt(this.posts.count++, _m);
      face.setMatrixAt(face.count++, _m);
    }
    for (const mesh of meshes) {
      if (!mesh.count) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** The posts; same contract as Forest.collide. */
  collide(x, z, radius, out) {
    return signCollide(x, z, radius, out);
  }
}
