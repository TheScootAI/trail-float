# Water (LOOK2)

The owner: "I want this to be at the level of quality where someone who does this for a living would be impressed... Start by
studying references of the real thing... Render it, zoom in, and compare it to your references. Check back-to-back frames for
flicker and strange motion... I'll notice small details like if one tree or the water in the background looks fake. If something
still looks off after a few tweaks, it's fine to throw it out and rebuild it."

Original with Clear Light only, behind `LOOK2` (`src/styles.js`): `?look=0` is the water and ground before. GLSL in
`world/water.js`, `world/terrain.js`; the same in TSL in `gpu/water.js`, `gpu/terrain.js`. **Change one, change the other.**

## The mirror: `world/watermirror.js`

No reflection pass. A flat sheet shows what a camera as far under the water as the real one is over it would see, so all it needs
is a skyline: for each direction, the slope of the highest thing. Every frame the CPU lays the trees within 34 m of a shore (from
`forest.cells`: real place, height, width, kind, burnt) and the banks (lines along the shore at 0.4, 2.6 and 7 m up) into a
768 x 16 half-float texture: 8 distances of trees, 8 of banks. A row holds the highest thing further off than its distance, so a
tree on the near bank is not mirrored in the water beyond it.

- Directions sit on a fixed grid of angles and each tree's ragged edge is its own, so nothing crawls as the camera turns.
- A bank counts only seen from the water's side (`across` > 0).
- `owBetween`: the edge of a trunk is the share of the skyline between two reads that is over the mirrored slope. Plain steps at
  three reads gave dotted lines down every gap between trunks.
- Under a green tree's crown there is light between the trunks (the bank rows' 4th channel: where the crowns begin,
  evened over between trees close by, or the light patches have edges like cut paper).
- A cell the forest has not grown is looked for again every 20 frames (`RETRY`).
- Nothing near water: `update` returns before any work, no upload.

## The surface

- Two layers of `rippleTexture()` (a slope sea, tileable, 256 x 256) with gusts from the noise texture. Waves too small for a
  pixel fade out (`lost`) and become roughness: softer edges, higher sky, less Fresnel at a graze.
- `aShore` carries minus the metres of water over the bed (`waterDepth`, the bed of `land.js` `groundHeight`; the test checks
  they agree). Clear in the shallows, its own dark green deep down.
- Sun sparks need one more read, only near the sun's direction, and never through a tree or a bank.
- Colours: `WATER` in `world/water.js`, linear, before `LIGHT`.

## The shore (terrain) and the fords

- The ground's height over its water goes in `aBerm.x` as a code under 0 (`shoreCode`): no new attribute. Gravel under the water
  and just over it, a dark wet strip, and a thin broken foam line where the bed is nearly flat.
- A ford's slabs are drawn once more as a transparent "wash" (`Water._wash`): wet to just over the water, a foam line round each.
  At most 6 draws, only by a ford. It copies the slabs' size and squash from `groundcover.js`: change both.

## Cost

3 reads (noise, 2 ripples) and 4 to 6 of the mirror a pixel, against 2 to 4 before. CPU 0.3 to 1.6 ms a frame (median) by water on the
container (a loaded shared machine), 0 elsewhere; 98 KB uploaded a frame. Phone frame rate: not measured.

## Not mirrored

The rider and friends, bridges, docks, boats, reeds, boulders, far mountains and clouds.
