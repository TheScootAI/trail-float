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
// tutorialSigns): LEAN, STEER, JUMP and BONK (LOOK and TAUNT, the shoulder buttons, are in TUT_EXTRA's free cells), each a white pictogram in the white frame over a
// bold white word and two or three short lines naming the control on a pad / touch and on keys.
// Never mirrored. Their panel is TUT_SCALE times the warning signs' so the lettering reads.
//
// A fifth cell on the top row is the STEEP DROP sign (land.js trailSteepSigns): painted and sized
// like a tutorial sign (a pictogram of the tread falling away, the word STEEP, two short lines).
// A sixth column on the top row is the LONG STEEP sign (land.js trailLongSigns): LONG over STEEP,
// BRAKE!, RUTS · GO SLOW, and a steep face with two ruts down it.
// A third row holds the slow areas' signs (land.js trailSlowSigns, world/slowplan.js): FORD / 12 MPH MAX
// (stepping slabs over wavy water), BOULDERS / WEAVE THROUGH (rocks either side of a weaving line, no limit) and SPLIT /
// PICK A SIDE (the tread forking round an island: no speed limit). Its fourth cell is the GRAND HILL sign
// (land.js trailHillSigns): GRAND over HILL, STEEP DESCENT, STAY ON THE LINE, and a long straight line down
// a big round hill with a rider's arrow at the top. The last cell of the third row is
// the LONG BRIDGE sign (land.js trailBridgeSigns): LONG over BRIDGE, a trestle over water, THUMP THUMP THUMP.
// The fifth cell of the third row is the FLOW SECTION sign (land.js trailFlowSigns): FLOW over SECTION, BERMS LEFT · RIGHT,
// RIDE THE WALLS, and a line weaving between two berm walls.

import * as THREE from 'three';
import { chunk } from '../toon/kit.js';
import { sideSigns } from './sidetrailplan.js';
import { DESTS } from './destplan.js';
import { SIGN_FACE_Z, SIGN_POST, SIGN_POST_TOP, groundHeight, pumpSigns, signCollide, signFace, signPanel, signPanelCollide, trailBridgeSigns, trailheadSigns, trailHillSigns, trailLongSigns, trailSigns, trailSlowSigns, trailSteepSigns, tutorialSigns, tutorialField, trailFlowSigns } from './land.js';
import { skillSigns } from './skillplan.js';
import { KIT } from '../styles.js';
import { memwins, imageBytes } from '../memwins.js';

const AHEAD = 170; // m of world z either side of the camera that signs are drawn in
const REBUILD = 8; // m the camera travels between looks at the list
const CAPACITY = 16; // signs of one kind at once (a mountain has six in 300 m)

// The sign, in metres, standing on the origin and facing +z: land.js owns the numbers (signPanel,
// SIGN_POST, SIGN_FACE_Z), because the physics runs into the same panel (signPanelCollide). A warning
// sign's panel is 1.0 x 1.4 m, 1.3 to 2.7 m up (bigger than a real trail marker so that it is something
// at 30 m on a phone; the 0.715 aspect of an atlas cell); every other kind's is 1.2 times that and a
// little lower (1.2 x 1.68 m, 1.0 to 2.68 m up) so the lettering reads.
const POST_TOP = SIGN_POST_TOP;
const POST = SIGN_POST;
const FACE_Z = SIGN_FACE_Z;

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
const HILL = 'grandhill'; // a grand hill's (land.js trailHillSigns): the fourth cell of the third row
const FLOW = 'flow'; // a flow section's (land.js trailFlowSigns): the fifth cell of the third row
const ROW3K = [...SLOW, HILL, FLOW]; // (the third row's cells, in order)
const BRIDGE = 'bridge'; // a long bridge's (land.js trailBridgeSigns): the LAST column of the third row
const BRIDGE_COL = 6;
// The two tutorial signs for the shoulder buttons (look behind, taunt) take the two cells left free:
// the last of the second row and the sixth of the third (the atlas does not grow).
const TUT_EXTRA = { 'tut-look': [6, ROW2], 'tut-taunt': [5, ROW3] };
// Faces only the tutorial's playground shows (land.js setTutorialField, tutorial.js PLAY.SIGNS): painted into an atlas of their
// own when the field is laid, so the shared atlas (and every other ride) is untouched.
const FIELD_KINDS = ['tut-push', 'tut-wobble'];
const SIDE = 'sidetrail'; // a side trail's fork (world/sidetrailplan.js sideSigns): a face of its own too, painted the first time one is near
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
// what each tutorial sign says: a word, then short lines (each is shrunk to fit if it must)
const TUT_TEXT = {
  'tut-lean': ['LEAN', 'UP = GO', 'DOWN = BRAKE', 'L STICK \u00b7 W S'],
  'tut-steer': ['STEER', 'LEFT / RIGHT', 'R STICK \u00b7 A D'],
  'tut-jump': ['JUMP', 'TAP TO HOP', 'R2 / A \u00b7 SPACE', 'OR THE BUTTON'], // (R2 or Cross / A, and the touch screen's jump button. Not RB / R1: that is look behind since 2026-12-02)
  'tut-bonk': ['BONK', 'HOLD JUMP', 'LET GO AS YOU', 'HIT A ROCK'],
  'tut-look': ['LOOK', 'BEHIND YOU', 'HOLD R1 / RB', 'KEY B'],
  'tut-taunt': ['TAUNT', 'FRIENDS RACE', 'L1 / LB \u00b7 G', 'AGAIN TO STOP'],
  // the tutorial's playground only (FIELD_KINDS: a small atlas of their own, painted only when the field is laid)
  'tut-push': ['PUSHBACK', 'FEEL THE BUZZ?', 'EASE OFF', 'OR NOSEDIVE'],
  'tut-wobble': ['WOBBLE', 'LOG OR ROCK FAST', 'EASE OFF', 'OR HOLD JUMP'],
  pump: ['PUMP', 'TRACK', 'ROLLERS \u00b7 BERMS', 'LAP THE LOOP'],
  [STEEP]: ['STEEP', 'DROP AHEAD', 'ROLL IN SLOW'],
  [LONG]: ['LONG STEEP', 'BRAKE!', 'RUTS \u00b7 GO SLOW'],
  [HILL]: ['GRAND HILL', 'STEEP DESCENT', 'STAY ON THE LINE'],
  [BRIDGE]: ['LONG BRIDGE', 'STAY ON THE DECK', 'THUMP THUMP THUMP'],
  [FLOW]: ['FLOW SECTION', 'BERMS LEFT \u00b7 RIGHT', 'RIDE THE WALLS'],
  [SIDE]: ['SIDE TRAIL', 'NARROW \u00b7 TECHNICAL', 'ROCKS \u00b7 ROOTS \u00b7 DROPS'],
  [SKILLS]: ['SKILLS', 'IN THE TRAIL', 'RIDE OR GO ROUND'],
  [TRAILHEAD]: ['SIDEWINDER', 'DOWNHILL \u00b7 300 FT', 'BERM SWITCHBACKS'],
  // (the speed they ask for, not "SLOW": over it is a fall, physics.js SLOW_CRASH)
  ford: ['FORD', '12 MPH MAX', 'STEP STONES \u00b7 WATER'],
  boulders: ['BOULDERS', 'WEAVE THROUGH', 'ROCKS ARE SOLID'],
  split: ['SPLIT', 'PICK A SIDE', 'BEAMS ON THE RIGHT'], // (slowplan.js SKILLS_PICK: every split's balance beams are on the rider's right)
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
  let text = TUT_TEXT[kind];
  if (kind.startsWith(SIDE + ':')) {
    // a destination's fork ('sidetrail:<id>:<km>', sidetrailplan.js signsOf): the SIDE TRAIL picture, the place and how far
    const [, id, km] = kind.split(':');
    const d = DESTS[id];
    text = ['SIDE TRAIL', `${d.sign[0]} ${km} KM`, d.sign[1]];
    kind = SIDE;
  }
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
  } else if (kind === HILL) {
    // a big round hill, and one straight line from its crest down to the flat ...
    g.lineWidth = 8;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-52, 40);
    g.quadraticCurveTo(-30, -52, 8, -46);
    g.quadraticCurveTo(40, -40, 52, 0);
    g.stroke();
    g.lineWidth = 11;
    g.beginPath();
    g.moveTo(-8, -40);
    g.lineTo(20, 36);
    g.lineTo(48, 36);
    g.stroke();
    // ... and the way down it
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(-26, -24);
    g.lineTo(-10, 18);
    g.stroke();
    arrowHead(g, -4, 34, Math.atan2(42, 16), 11);
  } else if (kind === SIDE) {
    // a fork: the trail going on, and a thin line winding off it
    g.lineCap = 'round';
    g.lineWidth = 13;
    g.beginPath();
    g.moveTo(-16, 50);
    g.lineTo(-16, -50);
    g.stroke();
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(-16, 22);
    g.bezierCurveTo(22, 10, -8, -10, 20, -22);
    g.bezierCurveTo(38, -30, 26, -40, 40, -48);
    g.stroke();
  } else if (kind === FLOW) {
    // the line weaving left and right up the panel, a berm's wall on the outside of each bend
    g.lineCap = 'round';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(8, 50);
    g.bezierCurveTo(-46, 36, -46, 8, 0, 0);
    g.bezierCurveTo(46, -8, 46, -34, 2, -44);
    g.stroke();
    arrowHead(g, -12, -47, Math.PI + 0.22, 11);
    g.lineWidth = 13;
    g.beginPath();
    g.arc(-2, 24, 46, Math.PI * 0.78, Math.PI * 1.22);
    g.stroke();
    g.beginPath();
    g.arc(2, -22, 46, -Math.PI * 0.22, Math.PI * 0.22);
    g.stroke();
    g.lineCap = 'butt';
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
  } else if (kind === BRIDGE) {
    // a trestle seen from the side: a hand rail on short posts, the deck, splayed legs down into wavy water
    g.lineCap = 'round';
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(-54, -4);
    g.lineTo(54, -4);
    g.stroke();
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-54, -34);
    g.lineTo(54, -34);
    for (const x of [-48, -24, 0, 24, 48]) {
      g.moveTo(x, -34);
      g.lineTo(x, -4);
    }
    for (const x of [-30, 30]) {
      g.moveTo(x - 4, -4);
      g.lineTo(x - 14, 30);
      g.moveTo(x + 4, -4);
      g.lineTo(x + 14, 30);
    }
    g.stroke();
    g.lineWidth = 6;
    for (const y of [32, 48]) {
      g.beginPath();
      for (let x = -52; x <= 52; x += 4) {
        const yy = y + 4 * Math.sin(x / 6);
        if (x === -52) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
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
  } else if (kind === 'tut-look') {
    // an eye, and an arrow pointing back the way you came
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(-44, -12);
    g.quadraticCurveTo(0, -50, 44, -12);
    g.quadraticCurveTo(0, 26, -44, -12);
    g.closePath();
    g.stroke();
    g.beginPath();
    g.arc(0, -12, 12, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(34, 36);
    g.lineTo(-24, 36);
    g.stroke();
    arrowHead(g, -46, 36, Math.PI, 15);
  } else if (kind === 'tut-taunt') {
    // a speech bubble with a shout in it
    g.lineWidth = 8;
    g.lineJoin = 'round';
    roundRect(g, -46, -44, 92, 64, 16);
    g.stroke();
    g.beginPath();
    g.moveTo(-20, 20);
    g.lineTo(-30, 44);
    g.lineTo(-2, 20);
    g.stroke();
    g.fillRect(-6, -34, 12, 30);
    g.fillRect(-6, 2, 12, 10);
  } else if (kind === 'tut-push') {
    // a speedometer: the dial, the needle hard over to the right, a buzz mark beside it
    g.lineWidth = 8;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(-6, 30, 40, Math.PI, 2 * Math.PI);
    g.stroke();
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(-6, 30);
    g.lineTo(24, 4);
    g.stroke();
    g.beginPath();
    g.arc(-6, 30, 8, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 5;
    for (const k of [0, 1]) {
      g.beginPath();
      g.moveTo(38 + k * 10, -40);
      g.lineTo(44 + k * 10, -32);
      g.lineTo(38 + k * 10, -24);
      g.lineTo(44 + k * 10, -16);
      g.stroke();
    }
    g.lineCap = 'butt';
  } else if (kind === 'tut-wobble') {
    // the board's path swinging from side to side, over a log
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-46, 0);
    for (let x = -46; x <= 46; x += 3) g.lineTo(x, -22 * Math.sin(((x + 46) / 92) * 3 * Math.PI) * (0.3 + (0.7 * (x + 46)) / 92));
    g.stroke();
    g.beginPath();
    g.ellipse(-28, 40, 22, 7, 0, 0, Math.PI * 2);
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
  let [title, ...lines] = text;
  if (kind === 'pump' || kind === LONG || kind === BRIDGE || kind === HILL || kind === FLOW || kind === SIDE) {
    // two words of title: PUMP over TRACK, LONG over STEEP, LONG over BRIDGE, GRAND over HILL, FLOW over SECTION
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = `800 52px ${FONT}`;
    const [w1, w2] = kind === 'pump' ? ['PUMP', 'TRACK'] : title.split(' ');
    g.fillText(w1, 128, 208);
    if (kind === BRIDGE) g.font = `800 46px ${FONT}`; // (BRIDGE is a long word)
    if (kind === FLOW) g.font = `800 42px ${FONT}`; // (and SECTION longer)
    g.fillText(w2, 128, 256);
    if (kind === BRIDGE || kind === HILL || kind === FLOW || kind === SIDE) {
      // (two lines of caption, each shrunk to fit the panel)
      for (const [text, px, y] of [[lines[0], 26, 296], [lines[1], 22, 324]]) {
        g.font = `800 ${px}px ${FONT}`;
        const w = g.measureText(text).width;
        if (w > 196) g.font = `800 ${Math.floor((px * 196) / w)}px ${FONT}`;
        g.fillText(text, 128, y);
      }
      return;
    }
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
    // (the slow areas': the word, then 12 MPH MAX large, then a short line)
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

/** The atlas painted on `cv` (a new canvas, or the same one again after a lost context: Signs.restore). */
function paintAtlas(cv = document.createElement('canvas')) {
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
  for (const [kind, [col, row]] of Object.entries(TUT_EXTRA)) {
    g.save();
    g.translate(col * CELL_W, row);
    g.scale(SCALE, SCALE);
    paintTutorial(g, kind);
    g.restore();
  }
  ROW3K.forEach((kind, i) => {
    g.save();
    g.translate(i * CELL_W, ROW3);
    g.scale(SCALE, SCALE);
    paintTutorial(g, kind);
    g.restore();
  });
  g.save();
  g.translate(BRIDGE_COL * CELL_W, ROW3);
  g.scale(SCALE, SCALE);
  paintTutorial(g, BRIDGE);
  g.restore();
  return cv;
}

/** The atlas as a texture. Memory wins (memwins.js, B): its canvas (33 MB) is shrunk to one pixel once on the GPU. */
function atlasTexture() {
  const tex = new THREE.CanvasTexture(paintAtlas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (memwins.on) {
    tex.onUpdate = () => {
      const cv = tex.image;
      if (cv.width <= 1) return;
      memwins.freed.signCanvas += imageBytes(cv.width, cv.height);
      cv.width = cv.height = 1; // (the same canvas: repainted on a restore)
    };
  }
  return tex;
}

/** The tutorial playground's own faces (FIELD_KINDS), side by side over a strip of wood for the backs: { map, w, h }. */
function paintFieldAtlas(kinds) {
  const cv = document.createElement('canvas');
  cv.width = kinds.length * CELL_W;
  cv.height = CELL_H + 48;
  const g = cv.getContext('2d');
  g.fillStyle = WOOD;
  g.fillRect(0, 0, cv.width, cv.height);
  kinds.forEach((kind, i) => {
    g.save();
    g.translate(i * CELL_W, 0);
    g.scale(SCALE, SCALE);
    paintTutorial(g, kind);
    g.restore();
  });
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { map, w: cv.width, h: cv.height };
}

/** The face of one kind of sign: the panel and its back. `atlas` ({ w, h, tx, back }): a field face's own picture. */
function faceGeometry(kind, atlas = null) {
  const top = TOP.includes(kind);
  const slow = ROW3K.includes(kind) || kind === BRIDGE;
  const tut = top || slow || TUT_KINDS.includes(kind); // (the STEEP DROP, trailhead, LONG STEEP and slow areas' signs are tutorial-sized panels)
  const pos = [];
  const nrm = [];
  const uv = [];
  const idx = [];
  const U = (px) => px / (atlas ? atlas.w : ATLAS_W);
  const V = (py) => 1 - py / (atlas ? atlas.h : ATLAS_H); // (the canvas is flipped on upload: its top row is v = 1)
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
  const BACK = atlas ? atlas.back : [[700, 728], [760, 728], [760, 756], [700, 756]]; // (the wood between the rows)
  // bottom left, bottom right, top right, top left (the viewer's left is -x)
  const P = signPanel(kind);
  const w = P.w / 2;
  const h = P.h / 2;
  const c = P.centre;
  const d = [[-w, c - h], [w, c - h], [w, c + h], [-w, c + h]];
  const extra = TUT_EXTRA[kind];
  const tx = atlas ? atlas.tx : (extra ? extra[0] : kind === BRIDGE ? BRIDGE_COL : top ? 4 + TOP.indexOf(kind) : slow ? ROW3K.indexOf(kind) : (tut ? TUT_KINDS : KINDS).indexOf(kind)) * CELL_W;
  const ty = atlas ? 0 : extra ? extra[1] : slow ? ROW3 : tut && !top ? ROW2 : 0;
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
    this.kind = 'sign'; // crash cause reported by the physics for a post or a panel
    this.group = new THREE.Group();
    this.group.name = 'signs';
    scene.add(this.group);
    const map = (this.atlas = atlasTexture());
    // The paint also glows a little by itself: a sign that goes dark under the canopy cannot be read.
    this.faceMaterial = new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.45 });
    this.postMaterial = new THREE.MeshLambertMaterial({ color: KIT === 'pixar' ? 0x9a5f34 : 0x5e4527 });
    const instanced = (geometry, material, castShadow) => {
      const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY);
      mesh.count = 0;
      mesh.frustumCulled = false; // (count is managed here: only the few signs about are in the buffer)
      mesh.castShadow = castShadow; // the post only: a shadow draw for each kind of face is not worth its panel on the ground
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    this.posts = instanced((KIT === 'pixar' ? chunk(POST * 1.3, POST_TOP + 0.5, POST * 1.3, POST * 0.4) : new THREE.BoxGeometry(POST, POST_TOP + 0.5, POST)).translate(0, (POST_TOP - 0.5) / 2, 0), this.postMaterial, true);
    this.faces = {};
    for (const kind of [...KINDS, ...TUT_KINDS, ...Object.keys(TUT_EXTRA), ...TOP, ...ROW3K, BRIDGE]) this.faces[kind] = instanced(faceGeometry(kind), this.faceMaterial, false);
    // the tutorial's playground (land.js setTutorialField): its signs, drawn with the rest; PUSHBACK and WOBBLE from an atlas of their own
    const field = tutorialField();
    this.fieldSigns = field ? field.signs : [];
    const own = FIELD_KINDS.filter((k) => this.fieldSigns.some((g) => g.kind === k));
    if (own.length) {
      const a = paintFieldAtlas(own);
      const mat = new THREE.MeshLambertMaterial({ map: a.map, emissive: 0xffffff, emissiveMap: a.map, emissiveIntensity: 0.45 });
      const back = [[10, CELL_H + 12], [60, CELL_H + 12], [60, CELL_H + 36], [10, CELL_H + 36]];
      own.forEach((k, i) => (this.faces[k] = instanced(faceGeometry(k, { w: a.w, h: a.h, tx: i * CELL_W, back }), mat, false)));
    }
    this.instanced = instanced;
    this.near = []; // the signs being drawn
    this.at = null; // camera z of the last look
  }

  /** After a lost WebGL context: paint the atlas again if its canvas was let go (memwins), for three to upload. */
  restore() {
    if (this.atlas.image.width > 1) return;
    paintAtlas(this.atlas.image);
    this.atlas.needsUpdate = true;
  }

  update(camera) {
    const z = camera.position.z;
    if (this.at !== null && Math.abs(z - this.at) < REBUILD) return;
    this.at = z;
    this.near.length = 0;
    for (const g of this.fieldSigns) if (Math.abs(g.z - z) < AHEAD) this.near.push(g); // (the tutorial's playground: first, so the trail's far off never crowd them out of CAPACITY)
    trailSigns(z - AHEAD, z + AHEAD, this.near);
    if (z - AHEAD < 200) for (const g of tutorialSigns()) if (g.s >= z - AHEAD && g.s < z + AHEAD) this.near.push(g); // the ones by the start line
    pumpSigns(z - AHEAD, z + AHEAD, this.near); // a pump track's, at its run-in
    trailSteepSigns(z - AHEAD, z + AHEAD, this.near); // STEEP DROP, before the lip of each steep drop
    trailLongSigns(z - AHEAD, z + AHEAD, this.near); // LONG STEEP, before the lip of each long steep
    trailHillSigns(z - AHEAD, z + AHEAD, this.near); // GRAND HILL, before the crest of each grand hill
    skillSigns(z - AHEAD, z + AHEAD, this.near); // SKILLS, before each feature in the trail (its post is the Skills' collider)
    trailheadSigns(z - AHEAD, z + AHEAD, this.near); // SIERRA SIDEWINDER, at the top of each
    trailSlowSigns(z - AHEAD, z + AHEAD, this.near); // FORD, BOULDERS, SPLIT: before each ford, boulder garden and trail split (world/slowplan.js)
    trailBridgeSigns(z - AHEAD, z + AHEAD, this.near); // LONG BRIDGE, before each long bridge's deck
    trailFlowSigns(z - AHEAD, z + AHEAD, this.near); // FLOW SECTION, where each begins
    const n = this.near.length;
    sideSigns(z - AHEAD, z + AHEAD, this.near); // SIDE TRAIL, before each fork of a side trail (world/sidetrailplan.js)
    for (let i = n; i < this.near.length; i++) {
      const kind = signFace(this.near[i]);
      if (this.faces[kind]) continue;
      // (its face: an atlas of its own, as the playground's, painted now that one is near; a destination's fork has words of its own)
      const a = paintFieldAtlas([kind]);
      const mat = new THREE.MeshLambertMaterial({ map: a.map, emissive: 0xffffff, emissiveMap: a.map, emissiveIntensity: 0.45 });
      this.faces[kind] = this.instanced(faceGeometry(SIDE, { w: a.w, h: a.h, tx: 0, back: [[10, CELL_H + 12], [60, CELL_H + 12], [60, CELL_H + 36], [10, CELL_H + 36]] }), mat, false);
    }
    const meshes = [this.posts, ...Object.values(this.faces)];
    for (const mesh of meshes) mesh.count = 0;
    for (const g of this.near) {
      const face = this.faces[signFace(g)];
      if (!face) continue;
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

  /** The panels, for a rider's body (physics.js; land.js signPanelCollide). */
  panel(x, z, radius, y0, y1, out, px, pz) {
    return signPanelCollide(x, z, radius, y0, y1, out, px, pz);
  }
}
