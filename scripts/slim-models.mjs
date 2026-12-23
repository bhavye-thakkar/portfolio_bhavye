/**
 * Rounds the numbers inside the 3D models so they compress well on the way to
 * the visitor. Same format, same vertices, no decoder in the page: a float
 * whose last bits are noise is what makes a .glb heavy, brotli has nothing to
 * find in them. Every step below is far under a pixel at the size he is drawn.
 *
 *   node scripts/slim-models.mjs            rounds src/assets/models/*.glb in place
 *   node scripts/slim-models.mjs --check    fails if a model still has unrounded numbers
 *
 * Run it after exporting a model. Running it twice changes nothing.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";

const DIR = new URL("../src/assets/models/", import.meta.url);
const check = process.argv.includes("--check");

/** Steps per unit, powers of two so the rounded float ends in zero bits. */
const STEPS = { POSITION: 2 ** 12, NORMAL: 2 ** 10, TEXCOORD_0: 2 ** 14, TEXCOORD_1: 2 ** 14, WEIGHTS_0: 2 ** 8 };
const PATHS = { rotation: 2 ** 14, translation: 2 ** 13, scale: 2 ** 12 };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

const weigh = (bytes) => brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length;

let failed = false;
for (const name of readdirSync(DIR).filter((file) => file.endsWith(".glb"))) {
  const file = readFileSync(new URL(name, DIR));
  const before = weigh(file);
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString());
  const bin = 20 + jsonLength + 8;

  const steps = new Map();
  for (const mesh of gltf.meshes ?? [])
    for (const { attributes } of mesh.primitives)
      for (const [key, step] of Object.entries(STEPS)) if (key in attributes) steps.set(attributes[key], step);
  for (const { samplers, channels } of gltf.animations ?? [])
    for (const { sampler, target } of channels) if (PATHS[target.path]) steps.set(samplers[sampler].output, PATHS[target.path]);

  let changed = 0;
  let worst = 0;
  for (const [index, step] of steps) {
    const { bufferView, byteOffset = 0, componentType, count, type } = gltf.accessors[index];
    if (componentType !== 5126) continue; // already packed
    const view = gltf.bufferViews[bufferView];
    const size = WIDTH[type] * 4;
    const start = bin + (view.byteOffset ?? 0) + byteOffset;
    for (let i = 0; i < count; i++)
      for (let k = 0; k < size; k += 4) {
        const at = start + i * (view.byteStride ?? size) + k;
        const value = file.readFloatLE(at);
        const rounded = Math.round(value * step) / step;
        if (rounded === value) continue;
        changed++;
        worst = Math.max(worst, Math.abs(rounded - value) * step);
        file.writeFloatLE(rounded, at);
      }
  }
  if (worst > 0.5001) throw new Error(`${name}: a value moved by more than half a step`);
  if (check) failed ||= changed > 0;
  else if (changed) writeFileSync(new URL(name, DIR), file);
  console.log(`${name}: ${changed} numbers ${check ? "not rounded" : "rounded"}, ${before} -> ${weigh(file)} bytes on the line`);
}
if (failed) {
  console.error("Run: node scripts/slim-models.mjs");
  process.exit(1);
}
