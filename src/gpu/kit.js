// The WebGPU port's switch (docs/features/webgpu-port.md). No imports, so the world modules and the headless tests can load
// it for nothing: src/gpu/index.js, which only main.js imports, turns it on and fills it with the ported materials before
// anything is built. Off (?backend=classic, and every Node test) each `if (kit.on)` in the game falls through to the
// WebGL material beside it, whose GLSL text is untouched.
export const kit = { on: false };
