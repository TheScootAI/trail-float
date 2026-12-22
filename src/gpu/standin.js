// What a piece of the picture is until it is ported (docs/features/webgpu-port.md "Work packages").
import { MeshBasicMaterial, Points } from 'three';

/** A material that draws nothing: three skips an object whose material is not visible. */
export const hidden = (name = 'ow-hidden') => {
  const m = new MeshBasicMaterial();
  m.name = name;
  m.visible = false;
  return m;
};
/** Points that draw nothing: WebGPU's points are one pixel each, so every one of the game's has to become a quad. */
export const hiddenPoints = (geo) => new Points(geo, hidden());
