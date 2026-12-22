// The Workshop (the owner: "Add a workshop from main menu where you can customize your board by
// picking the color of your railguards and bumpers for now. It should be it's own screen with the
// board up on a workbench in the resting position").
//
// Its own scene and camera on the game's renderer: a garage workbench built in code (no downloads),
// the player's board resting on it, a colour panel on the right. main.js switches to it (state
// 'workshop'): while it is open the ride is neither stepped nor drawn, and when it closes nothing of
// it is drawn. The scene is built at idle while the title screen is up (prebuildStep(), a stage per
// idle callback) or, at the latest, on first open, and kept. The board on the bench is the hero board
// (makeBoard({ detail: 'hero' }): the riding board's outline with about seven times the triangles, see
// docs/features/board-model.md); the view can zoom in to it. What the colours mean, and what is
// saved, is boardstyle.js.
//
// Resting position: a onewheel with nobody on it sits on its tyre with one end tipped down onto its
// bumper. restAngle() finds that angle from the board's own geometry (tipping about the axle, which
// keeps the round tyre on the bench) so it rests ON the bench, neither floating nor sunk.

import { kit } from './gpu/kit.js';
import { PAPER_STYLE } from './timeofday.js';
import { papercraft } from './world/lowpoly.js';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeBoard, setBoardColors } from './rider/board.js';
import { mergeStatic } from './rider/merge.js';
import { STEER_STEPS, DEFAULT_STEER, normaliseSteer } from './controls.js';
import { CHARACTER, DEFAULT_STYLE, DEFAULT_TUNE, normaliseTune, GUARD_COLORS, GUARD_FALLBACK, PALETTE, bumperColor, colorName, normaliseStyle, railColor } from './boardstyle.js';

const TOP = 0.9; // bench top height (m)
const MAT_T = 0.006; // the rubber mat the board stands on
const TARGET = new THREE.Vector3(0.03, TOP + 0.16, 0.02); // what the camera looks at
const YAW_MAX = 1.2; // rad either side of straight in front (the wall is behind the bench)
const PITCH_MIN = 0.06;
const PITCH_MAX = 0.8;
const DIST = 1.4;
const ZOOM_MIN = 0.4; // pinch or scroll in to 40% of the distance (about 0.56 m: the wheel fills the view)
const FIT_FAR = 4.2; // m: never farther back than this (a narrow or low free space)
const LOW_TUNE = 0.7; // the tuning box starts above this share of the screen's height: a phone on its side, where it lies over the board
const TAIL_DOWN = -1; // which end rests on the bench: the tail (board -Z)

// ---------------------------------------------------------------------------------- textures

function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  return t;
}

/** Seeded random so the bench looks the same every time. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bench top: five planks along the length, grain, a couple of knots, dark seams, some wear. */
function woodTexture() {
  return canvasTex(1024, 512, (g, w, h) => {
    const r = rng(7);
    const planks = 5;
    const ph = h / planks;
    for (let p = 0; p < planks; p++) {
      const y0 = p * ph;
      const l = 40 + r() * 9;
      g.fillStyle = `hsl(${29 + r() * 6}, ${44 + r() * 10}%, ${l}%)`;
      g.fillRect(0, y0, w, ph);
      // grain: long wavy lines, darker and lighter
      for (let i = 0; i < 46; i++) {
        const yy = y0 + r() * ph;
        const amp = 1 + r() * 4;
        const f = 0.004 + r() * 0.01;
        const phs = r() * 7;
        g.strokeStyle = r() < 0.7 ? `rgba(60, 32, 12, ${0.12 + r() * 0.22})` : `rgba(255, 220, 170, ${0.06 + r() * 0.1})`;
        g.lineWidth = 0.6 + r() * 2.2;
        g.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const y = yy + Math.sin(x * f + phs) * amp + Math.sin(x * f * 3.1 + phs * 2) * amp * 0.3;
          if (x === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
      // a knot or two, with grain rings round it
      const knots = r() < 0.6 ? 1 : 2;
      for (let k = 0; k < knots; k++) {
        const kx = 60 + r() * (w - 120);
        const ky = y0 + ph * (0.3 + r() * 0.4);
        for (let ring = 7; ring >= 0; ring--) {
          g.strokeStyle = `rgba(70, 36, 14, ${0.1 + (7 - ring) * 0.05})`;
          g.lineWidth = 1.4;
          g.beginPath();
          g.ellipse(kx, ky, 4 + ring * 5, 2.5 + ring * 1.6, 0, 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = 'rgba(55, 28, 10, 0.85)';
        g.beginPath();
        g.ellipse(kx, ky, 5, 3, 0, 0, Math.PI * 2);
        g.fill();
      }
      // seam
      g.fillStyle = 'rgba(25, 14, 6, 0.9)';
      g.fillRect(0, y0, w, 3);
    }
    // wear: scratches, a few stains
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(255, 235, 200, ${0.05 + r() * 0.08})`;
      g.lineWidth = 0.7;
      const x = r() * w;
      const y = r() * h;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 10);
      g.stroke();
    }
    for (let i = 0; i < 5; i++) {
      g.fillStyle = `rgba(30, 18, 8, ${0.06 + r() * 0.08})`;
      g.beginPath();
      g.arc(r() * w, r() * h, 12 + r() * 30, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Pegboard: tan hardboard with a grid of holes (one texture = 32 x 16 holes). */
function pegTexture() {
  return canvasTex(512, 256, (g, w, h) => {
    const r = rng(3);
    g.fillStyle = '#9c7748';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(60, 40, 20, 0.12)' : 'rgba(255, 230, 190, 0.08)';
      g.fillRect(r() * w, r() * h, 2, 2);
    }
    for (let y = 8; y < h; y += 16) {
      for (let x = 8; x < w; x += 16) {
        g.fillStyle = 'rgba(255, 230, 190, 0.18)';
        g.beginPath();
        g.arc(x + 0.8, y + 0.8, 3.4, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#1a120a';
        g.beginPath();
        g.arc(x, y, 3.1, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
}

function concreteTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(11);
    g.fillStyle = '#5d5a55';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '30, 28, 26' : '120, 116, 108'}, ${0.04 + r() * 0.08})`;
      g.beginPath();
      g.arc(r() * w, r() * h, 20 + r() * 80, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '20, 20, 20' : '160, 156, 150'}, ${0.1 + r() * 0.2})`;
      g.fillRect(r() * w, r() * h, 1.5, 1.5);
    }
    g.strokeStyle = 'rgba(20, 18, 16, 0.5)';
    g.lineWidth = 2;
    g.strokeRect(0, 0, w, h); // control joints in the slab
  }, [3, 3]);
}

function paintedWall() {
  return canvasTex(256, 256, (g, w, h) => {
    const r = rng(5);
    g.fillStyle = '#3a3530';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,240,220'}, 0.05)`;
      g.fillRect(r() * w, r() * h, 2, 2);
    }
  }, [4, 2]);
}

// ---------------------------------------------------------------------------------- the shop

function buildShop(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0a08);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const wood = woodTexture();
  wood.anisotropy = aniso;
  const M = {
    top: new THREE.MeshStandardMaterial({ map: wood, bumpMap: wood, bumpScale: 1.2, roughness: 0.72, metalness: 0 }),
    timber: new THREE.MeshStandardMaterial({ color: 0x8a6038, roughness: 0.8 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.5, metalness: 0.75 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xc9ccd1, roughness: 0.25, metalness: 1 }),
    peg: new THREE.MeshStandardMaterial({ map: pegTexture(), roughness: 0.9 }),
    wall: new THREE.MeshStandardMaterial({ map: paintedWall(), roughness: 0.95 }),
    floor: new THREE.MeshStandardMaterial({ map: concreteTexture(), roughness: 0.85 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.95 }),
    red: new THREE.MeshStandardMaterial({ color: 0xc8231c, roughness: 0.45, metalness: 0.1 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.5 }),
    orange: new THREE.MeshStandardMaterial({ color: 0xff6a10, roughness: 0.6 }),
    green: new THREE.MeshStandardMaterial({ color: 0x2f5d3a, roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide }),
    handle: new THREE.MeshStandardMaterial({ color: 0xa8743e, roughness: 0.6 }),
    rag: new THREE.MeshStandardMaterial({ color: 0xb3262a, roughness: 1, side: THREE.DoubleSide }),
    mug: new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.35 }),
    can: new THREE.MeshStandardMaterial({ color: 0x3a6ea5, roughness: 0.4, metalness: 0.5 }),
    bulb: new THREE.MeshBasicMaterial({ color: 0xfff1d0 }),
  };
  M.peg.map.repeat.set(4.6, 2.3);
  const shop = new THREE.Group(); // everything that stands still: merged into one mesh per material below
  scene.add(shop);

  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = shop) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d, mat, x, y, z, rx, ry, rz, p) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz, p);
  const cyl = (rt, rb, h, mat, x, y, z, rx, ry, rz, p, seg = 16) => add(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, rx, ry, rz, p);

  // --- room: floor, back wall, a side wall far off to the left
  const floor = add(new THREE.PlaneGeometry(10, 10), M.floor, 0, 0, 0, -Math.PI / 2);
  floor.castShadow = false;
  const wall = add(new THREE.PlaneGeometry(10, 4), M.wall, 0, 2, -0.5);
  wall.castShadow = false;
  const side = add(new THREE.PlaneGeometry(6, 4), M.wall, -2.6, 2, 2.5, 0, Math.PI / 2);
  side.castShadow = false;

  // --- the bench: a thick plank top on a welded steel frame, a shelf below
  const W = 1.9;
  const D = 0.76;
  const T = 0.06;
  const top = box(W, T, D, M.top, 0, TOP - T / 2, 0);
  // the top's front edge shows end grain: a darker strip
  box(W + 0.002, T * 0.9, 0.004, M.timber, 0, TOP - T / 2, D / 2 + 0.001);
  top.receiveShadow = true;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) box(0.05, TOP - T, 0.05, M.steel, sx * (W / 2 - 0.08), (TOP - T) / 2, sz * (D / 2 - 0.06));
    // end frame: top and bottom cross rails
    box(0.05, 0.05, D - 0.12, M.steel, sx * (W / 2 - 0.08), TOP - T - 0.04, 0);
    box(0.05, 0.05, D - 0.12, M.steel, sx * (W / 2 - 0.08), 0.18, 0);
    // levelling feet
    for (const sz of [-1, 1]) cyl(0.03, 0.035, 0.02, M.rubber, sx * (W / 2 - 0.08), 0.01, sz * (D / 2 - 0.06));
  }
  for (const sz of [-1, 1]) {
    box(W - 0.16, 0.05, 0.05, M.steel, 0, TOP - T - 0.04, sz * (D / 2 - 0.06)); // apron
    box(W - 0.16, 0.04, 0.04, M.steel, 0, 0.18, sz * (D / 2 - 0.06)); // stretcher
  }
  box(W - 0.2, 0.025, D - 0.14, M.timber, 0, 0.215, 0); // lower shelf
  // a red toolbox and a crate of parts on the shelf
  const tb = new THREE.Group();
  tb.position.set(-0.45, 0.228, 0.02);
  shop.add(tb);
  box(0.5, 0.2, 0.24, M.red, 0, 0.1, 0, 0, 0, 0, tb);
  box(0.5, 0.012, 0.25, M.steel, 0, 0.13, 0, 0, 0, 0, tb);
  box(0.3, 0.02, 0.02, M.rubber, 0, 0.23, 0, 0, 0, 0, tb);
  for (const sx of [-1, 1]) box(0.02, 0.03, 0.02, M.rubber, sx * 0.14, 0.21, 0, 0, 0, 0, tb);
  box(0.36, 0.16, 0.3, M.timber, 0.4, 0.31, 0, 0, 0.12);

  // --- pegboard on battens, with tools on hooks
  const PEG_Y = 1.55;
  const peg = box(2.1, 1.05, 0.006, M.peg, 0, PEG_Y, -0.44);
  peg.castShadow = false;
  for (const y of [-1, 1]) box(2.16, 0.04, 0.03, M.timber, 0, PEG_Y + y * 0.545, -0.445);
  for (const x of [-1, 1]) box(0.04, 1.13, 0.03, M.timber, x * 1.07, PEG_Y, -0.445);
  const Z = -0.425; // in front of the board
  const hook = (x, y) => cyl(0.003, 0.003, 0.05, M.chrome, x, y, Z + 0.01, Math.PI / 2, 0, 0, shop, 6);
  // hammer
  hook(-0.82, 1.62);
  cyl(0.013, 0.016, 0.32, M.handle, -0.82, 1.43, Z + 0.025);
  box(0.13, 0.035, 0.03, M.steel, -0.82, 1.6, Z + 0.025);
  box(0.05, 0.02, 0.025, M.steel, -0.88, 1.615, Z + 0.025, 0, 0, 0.35);
  // spanners, three sizes
  [0.17, 0.21, 0.25].forEach((len, i) => {
    const x = -0.6 + i * 0.07;
    hook(x, 1.86);
    box(0.02, len, 0.006, M.chrome, x, 1.86 - 0.02 - len / 2, Z + 0.02);
    add(new THREE.TorusGeometry(0.017 + i * 0.002, 0.006, 6, 16), M.chrome, x, 1.84, Z + 0.02);
    box(0.045 + i * 0.005, 0.03, 0.006, M.chrome, x, 1.86 - 0.03 - len, Z + 0.02);
  });
  // screwdrivers
  [[M.red, -0.3], [M.yellow, -0.24], [M.red, -0.18]].forEach(([mat, x], i) => {
    hook(x, 1.88);
    cyl(0.013, 0.012, 0.1, mat, x, 1.83, Z + 0.025);
    cyl(0.003, 0.003, 0.11 + i * 0.03, M.chrome, x, 1.83 - 0.05 - (0.11 + i * 0.03) / 2, Z + 0.025);
  });
  // pliers: two red grips in a V
  hook(-0.03, 1.8);
  for (const s of [-1, 1]) box(0.014, 0.16, 0.01, M.red, -0.03 + s * 0.018, 1.7, Z + 0.02, 0, 0, s * 0.12);
  box(0.028, 0.06, 0.012, M.steel, -0.03, 1.8, Z + 0.02);
  // a coiled orange extension cord
  hook(0.34, 1.86);
  for (let i = 0; i < 3; i++) add(new THREE.TorusGeometry(0.15 - i * 0.008, 0.011, 8, 32), M.orange, 0.34 + i * 0.006, 1.7 - i * 0.008, Z + 0.025 + i * 0.012, 0, 0.15 * (i - 1), 0);
  // a hand saw
  hook(0.72, 1.82);
  const saw = new THREE.Shape();
  saw.moveTo(0, 0);
  saw.lineTo(0.09, 0);
  saw.lineTo(0.035, -0.46);
  saw.lineTo(0, -0.46);
  saw.closePath();
  add(new THREE.ExtrudeGeometry(saw, { depth: 0.002, bevelEnabled: false }), M.chrome, 0.66, 1.74, Z + 0.015);
  box(0.12, 0.09, 0.025, M.handle, 0.71, 1.78, Z + 0.025);
  // a small shelf of cans along the top
  box(0.6, 0.02, 0.14, M.timber, 0.65, 2.16, -0.38);
  [[0.45, M.can, 0.055, 0.13], [0.6, M.red, 0.04, 0.17], [0.73, M.yellow, 0.05, 0.11], [0.86, M.can, 0.035, 0.15]].forEach(([x, mat, r, h]) => cyl(r, r, h, mat, x, 2.17 + h / 2, -0.37));

  // --- on the bench: a rubber mat for the board, a rag, a T-tool, a screwdriver, a parts tray, a mug, the charger
  const mat = box(0.98, MAT_T, 0.42, M.rubber, 0.03, TOP + MAT_T / 2, 0.02);
  mat.castShadow = false;
  // the rag: a crumpled cloth
  const ragGeo = new THREE.PlaneGeometry(0.3, 0.24, 14, 12);
  ragGeo.rotateX(-Math.PI / 2);
  {
    const r = rng(21);
    const p = ragGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setY(i, 0.003 + Math.max(0, Math.sin(x * 26 + z * 11) * 0.022 + Math.sin(z * 37 - x * 17) * 0.014 + Math.sin(x * 61) * 0.006 + r() * 0.006));
    }
    ragGeo.computeVertexNormals();
  }
  add(ragGeo, M.rag, -0.66, TOP, 0.16, 0, 0.5, 0);
  // the Onewheel T-tool: yellow handle, steel shaft, lying flat
  cyl(0.011, 0.011, 0.1, M.yellow, 0.6, TOP + 0.011, 0.2, 0, 0, Math.PI / 2);
  cyl(0.003, 0.003, 0.09, M.chrome, 0.6, TOP + 0.011, 0.245, Math.PI / 2, 0, 0);
  // screwdriver lying down
  const sd = new THREE.Group();
  sd.position.set(-0.45, TOP + 0.012, 0.26);
  sd.rotation.y = 0.9;
  shop.add(sd);
  cyl(0.012, 0.012, 0.1, M.red, 0, 0, 0, 0, 0, Math.PI / 2, sd);
  cyl(0.003, 0.003, 0.14, M.chrome, 0.12, -0.008, 0, 0, 0, Math.PI / 2, sd);
  // parts tray with a few bolts
  const tray = new THREE.Group();
  tray.position.set(-0.68, TOP, -0.18);
  tray.rotation.y = -0.15;
  shop.add(tray);
  box(0.2, 0.004, 0.13, M.steel, 0, 0.002, 0, 0, 0, 0, tray);
  for (const s of [-1, 1]) {
    box(0.2, 0.03, 0.004, M.steel, 0, 0.015, s * 0.063, 0, 0, 0, tray);
    box(0.004, 0.03, 0.13, M.steel, s * 0.098, 0.015, 0, 0, 0, 0, tray);
  }
  {
    const r = rng(9);
    for (let i = 0; i < 9; i++) cyl(0.004, 0.004, 0.03, M.chrome, (r() - 0.5) * 0.16, 0.008, (r() - 0.5) * 0.09, Math.PI / 2, r() * 3, 0, tray, 6);
  }
  // a mug
  cyl(0.04, 0.036, 0.095, M.mug, 0.78, TOP + 0.0475, -0.2);
  add(new THREE.TorusGeometry(0.025, 0.007, 6, 12), M.mug, 0.822, TOP + 0.05, -0.2, 0, 0, 0);
  // the charger: a black brick and a cable
  box(0.14, 0.04, 0.08, M.rubber, -0.32, TOP + 0.02, -0.24, 0, 0.3, 0);
  const cable = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.25, TOP + 0.01, -0.21), new THREE.Vector3(-0.15, TOP + 0.006, -0.12), new THREE.Vector3(-0.22, TOP + 0.006, 0.0),
    new THREE.Vector3(-0.33, TOP + 0.006, 0.05), new THREE.Vector3(-0.3, TOP + 0.006, 0.15),
  ]);
  add(new THREE.TubeGeometry(cable, 40, 0.005, 6), M.rubber, 0, 0, 0);

  // --- a hanging shop lamp over the board
  const LAMP = new THREE.Vector3(0.05, 1.86, 0.08);
  const shade = add(new THREE.CylinderGeometry(0.05, 0.2, 0.17, 28, 1, true), M.green, LAMP.x, LAMP.y + 0.06, LAMP.z);
  shade.castShadow = false;
  cyl(0.05, 0.05, 0.03, M.green, LAMP.x, LAMP.y + 0.16, LAMP.z);
  cyl(0.004, 0.004, 1.2, M.rubber, LAMP.x, LAMP.y + 0.77, LAMP.z, 0, 0, 0, shop, 5);
  const bulb = add(new THREE.SphereGeometry(0.035, 16, 10), M.bulb, LAMP.x, LAMP.y + 0.02, LAMP.z);
  bulb.castShadow = false;

  // --- light: warm and pooled on the bench, dim beyond it
  const spot = new THREE.SpotLight(0xffd5a0, 7, 6, 0.95, 0.65, 2);
  spot.position.copy(LAMP);
  spot.target.position.set(0.03, TOP, 0.05);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.camera.near = 0.1;
  spot.shadow.camera.far = 4;
  spot.shadow.bias = -0.0004;
  spot.shadow.normalBias = 0.01;
  scene.add(spot, spot.target);
  scene.add(new THREE.HemisphereLight(0xffe0bc, 0x2a2018, 0.35));
  const fill = new THREE.PointLight(0xffb36b, 2.2, 0, 2);
  fill.position.set(-1.0, 1.5, 1.6);
  scene.add(fill);
  const rim = new THREE.PointLight(0x9ab6ff, 1.3, 0, 2);
  rim.position.set(1.3, 1.5, -0.1);
  scene.add(rim);

  // soft reflections for the board's metal and plastic (a room made in code, no file)
  const pmrem = new (kit.PMREMGenerator || THREE.PMREMGenerator)(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.22;
  pmrem.dispose();

  // about 140 little meshes become one per material (from 141 draw calls with the shadow pass to about 40)
  mergeStatic(shop);
  // the low-poly style: the bench, the tools and the wall as flat paper (their photos' mean colours), a little more light
  if (PAPER_STYLE) {
    papercraft(shop, { tone: false });
    scene.add(new THREE.HemisphereLight(0xfff0dc, 0x6a5a4a, 0.9));
  }
  for (const m of shop.children) if ([M.floor, M.wall, M.peg, M.bulb, M.green].includes(m.material)) m.castShadow = false;
  return scene;
}

/**
 * The board's outline as a few points: its farthest vertex in each of `DIRS` directions, in world space (the board stands
 * still on the bench). Any view of these spans what a view of all its vertices does, to within a few millimetres.
 */
function outline(board) {
  const dirs = [];
  for (let i = 0; i < 96; i++) {
    const y = 1 - (2 * (i + 0.5)) / 96; // (a sphere evenly dotted: the golden spiral)
    const r = Math.sqrt(1 - y * y);
    dirs.push([Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r]);
  }
  const best = dirs.map(() => -Infinity);
  const at = dirs.map(() => new THREE.Vector3());
  const v = new THREE.Vector3();
  board.traverse((m) => {
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      for (let d = 0; d < dirs.length; d++) {
        const s = v.x * dirs[d][0] + v.y * dirs[d][1] + v.z * dirs[d][2];
        if (s > best[d]) {
          best[d] = s;
          at[d].copy(v);
        }
      }
    }
  });
  return at;
}

/**
 * Where to stand so the board fills a w x h px space, and where in the picture it then is. The camera looks at TARGET from
 * (yaw, pitch); `zoom` 1 stands back just far enough. H: the picture's height in px, tanV: half its field of view.
 * @returns { d, x, y } the distance (m), and the board's middle in px right of and above the picture's
 */
export function fitBoard(points, yaw, pitch, w, h, H, tanV, zoom = 1) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // each point right of, above and toward the camera from TARGET
  const q = points.map((p) => {
    const x = p.x - TARGET.x, y = p.y - TARGET.y, z = p.z - TARGET.z;
    const out = x * sy + z * cy;
    return [x * cy - z * sy, y * cp - out * sp, y * sp + out * cp];
  });
  const px = H / 2 / tanV;
  const span = (d) => {
    let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity;
    for (const [x, y, z] of q) {
      const k = px / Math.max(0.05, d - z);
      l = Math.min(l, x * k); r = Math.max(r, x * k); b = Math.min(b, y * k); t = Math.max(t, y * k);
    }
    return { w: r - l, h: t - b, x: (l + r) / 2, y: (b + t) / 2 };
  };
  let d = DIST;
  for (let i = 0; i < 8; i++) {
    const s = span(d);
    d = Math.max(0.8, Math.min(FIT_FAR, d * Math.max(s.w / w, s.h / h)));
  }
  // zoomed in, what the camera looks at (the wheel) comes to the middle, and no closer than the zoom ever went
  const s = span(d);
  const in01 = (1 - zoom) / (1 - ZOOM_MIN);
  return { d: Math.max(DIST * ZOOM_MIN, d * zoom), x: s.x * (1 - in01), y: s.y * (1 - in01) };
}

/**
 * The angle (rad, about the axle) at which the board's frame first touches the ground when tipped
 * toward `sign` (-1 the tail, +1 the nose): its resting position. Also says which part touches.
 */
export function restAngle(board, sign = TAIL_DOWN) {
  const { tilt, wheel, bumperMat } = board.userData;
  const parts = tilt.children.filter((c) => c.isMesh && c !== wheel);
  // every frame vertex's (y, z) in the tilt frame, once: tipping is a turn about the axle (x), so the
  // lowest point at any angle is one of them (the hero board has some 150k: no Box3 per step)
  const n = parts.reduce((k, m) => k + m.geometry.attributes.position.count, 0);
  const ys = new Float32Array(n);
  const zs = new Float32Array(n);
  const owner = new Uint16Array(n);
  const v = new THREE.Vector3();
  let k = 0;
  parts.forEach((m, j) => {
    m.updateMatrix();
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++, k++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrix);
      ys[k] = v.y;
      zs[k] = v.z;
      owner[k] = j;
    }
  });
  const lowest = (theta) => {
    const a = sign * theta; // rotation.x > 0 puts the nose (+Z) down: y' = y cos a - z sin a
    const c = Math.cos(a);
    const s = Math.sin(a);
    let y = Infinity;
    let at = 0;
    for (let i = 0; i < n; i++) {
      const yy = ys[i] * c - zs[i] * s;
      if (yy < y) {
        y = yy;
        at = i;
      }
    }
    const m = parts[owner[at]];
    const who = m.material === bumperMat ? 'bumper' : m.material.color ? '#' + m.material.color.getHexString() : 'part';
    return { y: y + tilt.position.y, who };
  };
  let a = 0;
  let b = 0.7;
  for (let i = 0; i < 30; i++) {
    const m = (a + b) / 2;
    if (lowest(m).y > 0) a = m;
    else b = m;
  }
  const res = lowest(b);
  tilt.rotation.set(sign * b, 0, 0); // (the board is left resting at that angle)
  tilt.updateMatrix();
  board.updateMatrixWorld(true);
  return { angle: b, touches: res.who, gap: res.y };
}

// ---------------------------------------------------------------------------------- UI

const CSS = `
#workshop { position: fixed; inset: 0; display: none; }
body.workshop #workshop { display: block; }
body.workshop #menu, body.workshop #hud, body.workshop #pauseBtn, body.workshop #jumpBtn { display: none !important; }
#wsView { position: absolute; inset: 0; touch-action: none; cursor: grab; }
#wsView.drag { cursor: grabbing; }
#wsBack { position: absolute; left: max(14px, env(safe-area-inset-left)); top: max(12px, env(safe-area-inset-top)); pointer-events: auto; cursor: pointer; font: inherit; font-size: 14px; font-weight: 650; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink); background: rgba(16, 12, 9, 0.62); border: 1.5px solid rgba(255, 255, 255, 0.3); border-radius: 999px; padding: 0 20px; height: 44px; backdrop-filter: blur(8px); }
#wsHint { position: absolute; left: max(16px, env(safe-area-inset-left)); bottom: max(10px, env(safe-area-inset-bottom)); font-size: 12px; color: var(--dim); letter-spacing: 0.06em; pointer-events: none; text-shadow: 0 1px 6px rgba(0, 0, 0, 0.8); }
#wsPanel { position: absolute; right: max(12px, env(safe-area-inset-right)); top: 50%; transform: translateY(-50%); max-height: calc(100% - 20px); width: min(440px, 52vw); overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 12px 14px 14px; text-align: left; background: rgba(18, 13, 9, 0.74); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 18px; backdrop-filter: blur(10px); box-shadow: 0 10px 40px rgba(0, 0, 0, 0.45); }
#wsPanel header { display: flex; align-items: center; justify-content: space-between; }
#wsPanel h2 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; }
#wsPanel h2 em { font-style: normal; color: var(--accent); }
#wsReset { cursor: pointer; font: inherit; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--dim); background: transparent; border: 1px solid rgba(255, 255, 255, 0.22); border-radius: 999px; padding: 0 14px; height: 32px; }
.wsLabel { display: flex; justify-content: space-between; gap: 8px; margin-top: 4px; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); }
.wsLabel b { color: var(--ink); font-weight: 600; letter-spacing: 0.04em; text-transform: none; white-space: nowrap; }
#wsTuneBox { position: absolute; left: max(14px, env(safe-area-inset-left)); bottom: max(34px, calc(env(safe-area-inset-bottom) + 26px)); display: flex; flex-direction: column; gap: 10px; padding: 8px 10px 10px 12px; background: rgba(18, 13, 9, 0.74); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 18px; backdrop-filter: blur(10px); }
.wsTuneHead { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); }
.wsTune { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 14px; color: var(--ink); }
#wsPb { cursor: pointer; font: inherit; font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; min-width: 76px; height: 44px; padding: 0 14px; border-radius: 999px; color: var(--ink); background: rgba(255, 255, 255, 0.08); border: 1.5px solid rgba(255, 255, 255, 0.3); touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
#wsPb[aria-checked="true"] { background: var(--accent); color: #1a1208; border-color: var(--accent); }
#wsSens { display: flex; gap: 4px; }
#wsSens button { cursor: pointer; font: inherit; font-size: 12px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; min-width: 54px; height: 44px; padding: 0 8px; border-radius: 999px; color: var(--ink); background: rgba(255, 255, 255, 0.08); border: 1.5px solid rgba(255, 255, 255, 0.3); touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
#wsSens button[aria-checked="true"] { background: var(--accent); color: #1a1208; border-color: var(--accent); }
/* Touch targets: each swatch is a 44 px wide, 44 px tall button (40 tall under 340 px of height: see the media query) with
   NO look of its own; the colour is the .sw inside it, a few px smaller, so the neighbours' hit areas touch and never overlap
   (docs/features/workshop.md, "Swatch hit areas"). */
.wsGrid { display: grid; grid-template-columns: repeat(9, 1fr); gap: 0; }
.wsGrid button { position: relative; min-width: 0; height: 44px; padding: 0; cursor: pointer; background: none; border: 0; display: block; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.wsGrid .sw { position: absolute; inset: 3px; display: flex; align-items: center; justify-content: center; box-sizing: border-box; border-radius: 11px; border: 2px solid rgba(255, 255, 255, 0.16); background: var(--c); box-shadow: inset 0 -6px 10px rgba(0, 0, 0, 0.22), inset 0 4px 8px rgba(255, 255, 255, 0.12); }
.wsGrid button.sel .sw { border-color: #fff; box-shadow: 0 0 0 2px var(--accent), inset 0 -6px 10px rgba(0, 0, 0, 0.22); }
.wsGrid button.sel .sw::after { content: ''; width: 9px; height: 9px; border-radius: 50%; background: #fff; border: 2px solid rgba(0, 0, 0, 0.55); box-sizing: content-box; }
.wsGrid button.char { grid-column: span 2; font: inherit; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #fff; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.75); }
.wsGrid button.char.sel .sw::after { display: none; }
.wsGrid button.char.sel { outline: none; }
/* a colour not found yet (boardstyle.js unlocks, world/finds.js): dimmed, a padlock; a tap shows where it lies */
.wsGrid button.locked .sw { filter: saturate(0.45) brightness(0.5); border-style: dashed; border-color: rgba(255, 255, 255, 0.28); box-shadow: none; }
.wsGrid button.locked .sw::before { content: ''; position: absolute; left: 50%; top: 50%; width: 10px; height: 8px; margin: -2px 0 0 -5px; border-radius: 2px; background: #fff; }
.wsGrid button.locked .sw::after { content: ''; position: absolute; left: 50%; top: 50%; width: 4px; height: 5px; margin: -8px 0 0 -4px; border: 2px solid #fff; border-bottom: 0; border-radius: 4px 4px 0 0; background: transparent; }
.wsLabel b.hint { color: var(--accent); white-space: normal; text-align: right; }
.wsCount { font-size: 11px; letter-spacing: 0.06em; color: var(--dim); text-transform: none; }
@media (max-height: 340px) {
  #wsPanel { width: min(468px, 55vw); gap: 5px; padding: 8px 12px 10px; }
  #wsPanel h2 { font-size: 16px; }
  #wsReset { height: 28px; }
  .wsGrid { grid-template-columns: repeat(10, 1fr); } /* 20 and 18 swatches: two rows each, 44 wide, 40 tall (292 px has no room for 44) */
  .wsGrid button { height: 40px; }
  #wsBack { height: 38px; }
  #wsHint { display: none; }
}
/* the loading veil (open() builds the room in a later frame; the owner: "we need a loading screen for the workshop because it takes a bit to load now") */
#wsLoading { position: absolute; inset: 0; z-index: 5; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 16px; background: #120d09; color: var(--ink); font-size: 15px; letter-spacing: 0.04em; }
#workshop.loading #wsLoading { display: flex; }
#wsLoading i { width: 34px; height: 34px; border-radius: 50%; border: 3px solid rgba(255, 255, 255, 0.16); border-top-color: var(--accent); animation: wsSpin 0.8s linear infinite; }
@keyframes wsSpin { to { transform: rotate(360deg); } }
#wsBack { z-index: 6; }
.wsSensRow { flex-wrap: wrap; }
@media (max-aspect-ratio: 1/1) {
  .wsGrid { grid-template-columns: repeat(7, 1fr); }
  #wsPanel { left: 12px; right: 12px; width: auto; top: auto; bottom: max(12px, env(safe-area-inset-bottom)); transform: none; max-height: 58%; }
  #wsHint { display: none; }
  #wsTuneBox { position: static; padding: 6px 10px 8px; gap: 4px; background: rgba(255, 255, 255, 0.05); border-radius: 14px; backdrop-filter: none; } /* (in the panel, right above the colours: placeTune) */
  .wsTuneHead { display: none; }
}
`;

const SENS_HTML = STEER_STEPS.map((st) => `<button role="radio" data-sens="${st.id}" aria-checked="${st.id === DEFAULT_STEER}">${st.label}</button>`).join('');

function buildUI() {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.id = 'workshop';
  el.innerHTML = `
    <div id="wsView" aria-label="Drag to look around the board"></div>
    <div id="wsLoading" role="status"><i></i><span>Loading the workshop…</span></div>
    <button id="wsBack" aria-label="Back to the title screen">&#8249; Back</button>
    <div id="wsHint">Drag to look around · pinch or scroll to zoom</div>
    <div id="wsTuneBox" role="group" aria-label="Board tuning"><span class="wsTuneHead">Board tuning</span><div class="wsTune"><span id="wsPbLabel">Pushback warning</span><button id="wsPb" role="switch" aria-checked="true" aria-labelledby="wsPbLabel" title="The buzz and rumble as you near the nosedive. Off: silent. The board itself does not change.">On</button></div><div class="wsTune wsSensRow"><span id="wsSensLabel" title="How much the right stick steers. Normal is how it always was. Keyboard and the speed stick do not change.">Sensitivity</span><div id="wsSens" role="radiogroup" aria-labelledby="wsSensLabel">${SENS_HTML}</div></div></div>
    <div id="wsPanel">
      <header><h2>The <em>Workshop</em></h2><button id="wsReset" title="Rail guards in your rider's colour, black bumpers">Reset</button></header>
      <div class="wsLabel"><span>Rail guards</span><b id="wsRailName"></b></div>
      <div class="wsGrid" id="wsRail"></div>
      <div class="wsLabel"><span>Bumpers</span><b id="wsBumperName"></b></div>
      <div class="wsGrid" id="wsBumper"></div>
    </div>`;
  document.body.appendChild(el);
  return el;
}

// ---------------------------------------------------------------------------------- the screen

export class Workshop {
  /** `onChange(style)` when a swatch is picked; `onBack()` when Back is pressed. */
  constructor(renderer, { onChange, onBack, onTune = () => {}, onSens = () => {}, label = (n) => n, locked = () => false, hint = () => '' }) {
    this.locked = locked; // (part, value) -> true for a colour not found yet (boardstyle.js isUnlocked)
    this.hint = hint; // (part, value) -> where its find lies (world/finds.js hintFor)
    this.renderer = renderer;
    this.onChange = onChange;
    this.onTune = onTune;
    this.onSens = onSens;
    this.label = label;
    this.isOpen = false;
    this.style = { ...DEFAULT_STYLE };
    this.rider = 'rootbeer';
    this.scene = null;
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.05, 30);
    this.yaw = 0.5;
    this.pitch = 0.3;
    this.idle = true; // the view swings slowly by itself until the player drags it
    this.zoom = 1; // times the standing-back distance (ZOOM_MIN .. 1): pinch or scroll
    this.buildMs = {}; // what each stage of building the scene took (ms): shop, board, rest
    this.t = 0;
    this.ready = false; // the room is built and has been drawn: open() builds it a frame after the loading veil is up
    this.el = buildUI();
    const $ = (id) => this.el.querySelector('#' + id);
    this.panel = $('wsPanel');
    $('wsBack').addEventListener('click', () => onBack());
    $('wsReset').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.pick({ ...DEFAULT_STYLE });
    });
    // board tuning (boardstyle.js tune): a look / sound setting, saved by main.js through onTune
    this.tune = { ...DEFAULT_TUNE };
    this.pbBtn = $('wsPb');
    this.pbBtn.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.setTune({ ...this.tune, pushbackWarning: !this.tune.pushbackWarning }, true);
    });
    // on a tall (portrait) screen the tuning sits inside the panel, right above the colours (the owner: "Put the setting right above the
    // color selection section"); on a wide one it keeps its corner
    this.tuneBox = $('wsTuneBox');
    const tall = matchMedia('(max-aspect-ratio: 1/1)');
    const placeTune = () => {
      if (tall.matches) this.panel.insertBefore(this.tuneBox, this.panel.querySelector('.wsLabel'));
      else this.el.insertBefore(this.tuneBox, this.panel);
    };
    placeTune();
    tall.addEventListener?.('change', placeTune);
    // board sensitivity (controls.js STEER_STEPS): the right stick's steering response, saved by main.js through onSens
    this.sens = DEFAULT_STEER;
    this.sensBtns = Array.from(document.querySelectorAll('#wsSens button'));
    for (const b of this.sensBtns) {
      b.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.setSens(b.dataset.sens, true);
      });
    }
    // swatches
    this.railGrid = $('wsRail');
    this.bumperGrid = $('wsBumper');
    this.railName = $('wsRailName');
    this.bumperName = $('wsBumperName');
    const swatch = (grid, part, value, name) => {
      const b = document.createElement('button');
      b.dataset.v = value;
      b.title = b.ariaLabel = name;
      const sw = document.createElement('span'); // the colour you see; the button around it is the 44 px hit area
      sw.className = 'sw';
      b.appendChild(sw);
      if (value !== CHARACTER) b.style.setProperty('--c', value);
      else {
        b.className = 'char';
        sw.textContent = 'Rider';
        b.title = b.ariaLabel = "Your rider's own colour";
      }
      b.addEventListener('click', () => {
        b.blur();
        if (this.locked(part, value)) return this.showHint(part, value); // (locked: only where to find it; nothing changes)
        this.pick({ ...this.style, [part]: value });
      });
      grid.appendChild(b);
    };
    swatch(this.railGrid, 'rail', CHARACTER, 'Character');
    for (const p of PALETTE) swatch(this.railGrid, 'rail', p.hex, p.name);
    for (const p of PALETTE) swatch(this.bumperGrid, 'bumper', p.hex, p.name);
    // drag to orbit; two fingers pinch to zoom, as does a mouse wheel
    const view = $('wsView');
    const pts = new Map(); // pointer id -> { x, y }
    let pinch = 0; // the distance between two fingers last time
    const spread = () => {
      const [a, b] = [...pts.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    view.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      view.setPointerCapture(e.pointerId);
      view.classList.add('drag');
      this.idle = false;
      if (pts.size === 2) pinch = spread();
    });
    view.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pts.size >= 2) {
        const d = spread();
        if (pinch > 0 && d > 0) this.setZoom((this.zoom * pinch) / d);
        pinch = d;
        return;
      }
      const k = 3.2 / Math.max(320, innerHeight);
      this.orbit(this.yaw - dx * k, this.pitch + dy * k);
    });
    const up = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = 0;
      if (!pts.size) view.classList.remove('drag');
    };
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
    view.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.idle = false;
        this.setZoom(this.zoom * Math.exp(Math.max(-100, Math.min(100, e.deltaY)) * 0.002));
      },
      { passive: false },
    );
  }

  /**
   * Build the next missing part of the scene (the shop, the hero board, its resting pose) and say
   * whether everything is built. main.js calls it from idle callbacks while the title screen is up,
   * one stage each, so the first open does not stall; open() finishes whatever is left at once.
   */
  prebuildStep() {
    const t0 = performance.now();
    if (!this.scene) {
      this.scene = buildShop(this.renderer);
      this.buildMs.shop = Math.round(performance.now() - t0);
    } else if (!this.board) {
      // the hero board (indoor light: not the sunset's brighter light bar)
      this.board = makeBoard({ led: 1, detail: 'hero' });
      this.buildMs.board = Math.round(performance.now() - t0);
    } else if (!this.rest) {
      this.rest = restAngle(this.board, TAIL_DOWN);
      this.board.position.set(0.03, TOP + MAT_T, 0.02);
      this.board.rotation.y = Math.PI / 2 + 0.12; // nose toward +x, a little toward the viewer
      this.board.updateMatrixWorld(true);
      this.scene.add(this.board);
      this.outline = outline(this.board);
      if (this.style) setBoardColors(this.board, railColor(this.style, this.rider), bumperColor(this.style));
      this.buildMs.rest = Math.round(performance.now() - t0);
    }
    return !!this.rest;
  }

  /** Build the shop and the board now if the idle build has not finished. */
  _build() {
    while (!this.prebuildStep());
  }

  /** Set the zoom (ZOOM_MIN .. 1 of the standing-back distance). */
  setZoom(z) {
    this.zoom = Math.max(ZOOM_MIN, Math.min(1, z));
  }

  /** Open the screen. The loading veil is up at once and the room is built a frame later (`sync`: now, for tests). */
  open(style, rider, sync = false) {
    const token = (this._token = (this._token || 0) + 1);
    this.ready = false;
    this.el.classList.toggle('loading', !sync); // (sync, for tests and screenshots: no veil)
    this.isOpen = true;
    this.idle = true;
    this.t = 0;
    this.yaw = 0.5;
    this.pitch = 0.3;
    this.zoom = 1;
    document.body.classList.add('workshop');
    this.show(style, rider);
    const build = () => {
      if (token !== this._token || !this.isOpen) return; // (closed meanwhile)
      const t0 = performance.now();
      this._build();
      this.buildMs.open = Math.round(performance.now() - t0);
      this.show(this.style, this.rider);
      this.ready = true;
      this._veil = sync ? 0 : 2; // the veil comes down after the room's first two frames are drawn (the shaders compile in the first)
    };
    if (sync) build();
    else requestAnimationFrame(() => setTimeout(build, 40)); // (a frame to paint the veil before the build blocks)
  }

  close() {
    this.isOpen = false;
    this.ready = false;
    this.el.classList.remove('loading');
    document.body.classList.remove('workshop');
  }

  /** Show (and with `notify`, report) the board tuning. */
  setTune(tune, notify = false) {
    this.tune = normaliseTune(tune);
    const on = this.tune.pushbackWarning;
    this.pbBtn.textContent = on ? 'On' : 'Off';
    this.pbBtn.setAttribute('aria-checked', on ? 'true' : 'false');
    if (notify) this.onTune(this.tune);
  }

  /** Show (and with `notify`, report) the board sensitivity step. */
  setSens(id, notify = false) {
    this.sens = normaliseSteer(id);
    for (const b of this.sensBtns) b.setAttribute('aria-checked', b.dataset.sens === this.sens ? 'true' : 'false');
    if (notify) this.onSens(this.sens);
  }

  /** Show this style on the bench board and in the panel (the rider decides the Character colour). */
  show(style, rider) {
    this.style = normaliseStyle(style);
    if (rider) this.rider = rider;
    if (this.board) setBoardColors(this.board, railColor(this.style, this.rider), bumperColor(this.style));
    const charHex = '#' + (GUARD_COLORS[this.rider] ?? GUARD_FALLBACK).toString(16).padStart(6, '0');
    for (const b of this.railGrid.children) {
      b.classList.toggle('sel', b.dataset.v === this.style.rail);
      if (b.dataset.v === CHARACTER) b.style.setProperty('--c', charHex);
    }
    for (const b of this.bumperGrid.children) b.classList.toggle('sel', b.dataset.v === this.style.bumper);
    // colours not found yet: dimmed with a padlock, aria-disabled (not disabled: a tap, or A on a controller, still shows the hint)
    for (const [grid, part] of [[this.railGrid, 'rail'], [this.bumperGrid, 'bumper']]) {
      for (const b of grid.children) {
        const lock = this.locked(part, b.dataset.v);
        b.classList.toggle('locked', lock);
        if (lock) b.setAttribute('aria-disabled', 'true');
        else b.removeAttribute('aria-disabled');
        const name = b.dataset.v === CHARACTER ? "Your rider's own colour" : colorName(b.dataset.v);
        b.title = b.ariaLabel = lock ? `${name}: locked. ${this.hint(part, b.dataset.v)}` : name;
      }
    }
    clearTimeout(this.hintTimer);
    this.railName.classList.remove('hint');
    this.bumperName.classList.remove('hint');
    this.railName.textContent = this.style.rail === CHARACTER ? `${this.label(this.rider)}'s colour` : colorName(this.style.rail);
    this.bumperName.textContent = colorName(this.style.bumper);
  }

  /** A locked swatch was picked: say where its find lies, in that part's label, for a few seconds. */
  showHint(part, value) {
    const el = part === 'rail' ? this.railName : this.bumperName;
    el.textContent = `${colorName(value)}: ${this.hint(part, value)}`;
    el.classList.add('hint');
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.show(this.style), 3200);
  }

  pick(style) {
    this.show(style);
    this.onChange(this.style);
  }

  /** Look from this yaw (0 = straight in front) and pitch, within the allowed range. */
  orbit(yaw, pitch = this.pitch) {
    this.yaw = Math.max(-YAW_MAX, Math.min(YAW_MAX, yaw));
    this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, pitch));
  }

  update(dt) {
    this.t += dt;
    if (this.idle) this.orbit(0.5 * Math.cos(this.t * 0.22), 0.3 + 0.05 * Math.sin(this.t * 0.15));
  }

  /** Draw one frame of the workshop to the canvas. */
  /** After a lost WebGL context: the room's reflections (a PMREM render target three cannot refill) made again. */
  restore() {
    if (!this.scene) return;
    const pmrem = new (kit.PMREMGenerator || THREE.PMREMGenerator)(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // (the old one died with the old context)
    pmrem.dispose();
  }

  render() {
    if (!this.scene || !this.ready) return;
    const r = this.renderer;
    const size = r.getSize((this._size ||= new THREE.Vector2())); // (one vector, not one a frame)
    const W = size.x || innerWidth;
    const H = size.y || innerHeight;
    const cam = this.camera;
    cam.aspect = W / H;
    // centre the board in the part of the screen the panel leaves free
    const p = this.panel.getBoundingClientRect();
    const cw = innerWidth || W;
    const ch = innerHeight || H;
    const scale = W / cw;
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const side = p.width > 0 && p.top <= ch * 0.3;
    const tune = this.tuneBox.getBoundingClientRect();
    let d;
    if (p.width > 0 && p.left > 60 && tune.width > 0 && tune.top < ch * LOW_TUNE && this.tuneBox.parentElement === this.el) {
      // a phone on its side: the tuning box fills the corner under the board, so what is free is left of the panel and above
      // the box. The whole board fits in that, whichever way it is turned, and its middle is that space's.
      const w = p.left - 44;
      const h = tune.top - 30;
      const f = fitBoard(this.outline, this.yaw, this.pitch, w * scale, h * scale, H, tanV, this.zoom);
      d = f.d;
      cam.setViewOffset(W, H, W / 2 + f.x - (22 + w / 2) * scale, H / 2 - f.y - (16 + h / 2) * scale, W, H);
    } else {
      if (p.width > 0 && p.top > ch * 0.3) cam.setViewOffset(W, H, 0, (p.height * scale) / 2 + 6, W, H);
      else if (p.width > 0) cam.setViewOffset(W, H, ((cw - p.left + 12) * scale) / 2, 0, W, H);
      else cam.clearViewOffset();
      // a narrow free area: stand back so the whole board (and a little bench) fits across it
      const free = side ? Math.max(0.25, (p.left - 12) / cw) : 1;
      d = this.zoom * Math.min(4.2, Math.max(DIST, 0.6 / (tanV * cam.aspect * free), 0.4 / tanV));
    }
    const cp = Math.cos(this.pitch);
    cam.position.set(TARGET.x + d * Math.sin(this.yaw) * cp, TARGET.y + d * Math.sin(this.pitch), TARGET.z + d * Math.cos(this.yaw) * cp);
    cam.lookAt(TARGET);
    cam.updateProjectionMatrix();
    r.setRenderTarget(null);
    const exposure = r.toneMappingExposure; // the ride's, which a sunset raises (timeofday.js): the shop has its own light
    r.toneMappingExposure = 1;
    r.render(this.scene, cam);
    r.toneMappingExposure = exposure;
    if (this._veil > 0 && --this._veil === 0) this.el.classList.remove('loading');
  }
}
