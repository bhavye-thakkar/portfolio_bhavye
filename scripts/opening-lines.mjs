/**
 * ─── THE LINES OF THE OPENING ─────────────────────────────────────────────
 *
 * The opening draws the hero room in pencil (src/opening/worker.js). These are its
 * strokes, worked out from the live room, so they lie on the real objects when the
 * page shows through. Run it again after anything in the hero room changes place:
 *
 *   npm run dev        then        node scripts/opening-lines.mjs http://localhost:3000
 *
 * For each of the two hero cameras: every visible mesh, in world space, out of a
 * headless Chrome; its edges (creases and outlines); only the parts nothing stands in
 * front of; chained into strokes, simplified to under a pixel, and written as
 * [colour group, points, then x y z as int16 steps of 1/400] to src/opening/*.bin.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliCompressSync } from "node:zlib";

const SITE = process.argv[2] ?? "http://localhost:3000";
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
/** The hero waypoints (src/animations/waypoints.ts) and the camera's angle (three/core/camera.ts). */
const VIEWS = {
  landscape: { position: [0, 6, 10], focus: [0, 3, 0], window: [1440, 900] },
  portrait: { position: [0, 8.2, 16], focus: [0, 5.2, 0], window: [390, 844] },
};
const FOV = 38;
/** Faces that meet at more than this make a line. */
const CREASE = Math.cos((38 * Math.PI) / 180);
/** What is seen through, printed on, or only a shadow: no lines of its own. */
const SKIP = ["shadow-catcher", "base", "shine", "display", "electric", "spectacles-lenses", "nose", "watch-screen"];
const SKIP_ORDER = [-1, 22];
const PERSON = ["head", "black", "gray", "skin", "white", "face", "spectacles-frame", "watch-body"];

/** Which pencil: the order of TINTS in src/opening/worker.js. */
const ROOM = 0, CARPET = 1, PLANT = 2, FLOWER = 3, FRAME = 4, HIM = 5, SCREENS = 6;
const pencil = (mesh) =>
  mesh.name === "carpet" ? CARPET
  : mesh.name === "plant" ? PLANT
  : /Physical|Lambert/.test(mesh.type) ? FLOWER
  : mesh.name === "frame" ? FRAME
  : PERSON.includes(mesh.name) ? HIM
  : mesh.type === "ShaderMaterial" ? SCREENS
  : ROOM;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const flat = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ── the room, out of the browser ──

/** Runs in the page (`?qa=1` puts the scene on window.__qa): every mesh on show, bones and instances applied. */
const readMeshes = () => {
  const { scene, camera } = window.__qa;
  const shown = (o) => !o || (o.visible && shown(o.parent));
  const meshes = [];
  scene.instance.updateMatrixWorld(true);
  scene.instance.traverse((o) => {
    const at = o.geometry?.attributes.position;
    if (!o.isMesh || !at || !shown(o)) return;
    const copies = o.isInstancedMesh ? o.count : 1, points = [], faces = [];
    const v = camera.instance.position.clone(), m = o.matrixWorld.clone();
    const index = o.geometry.index ? Array.from(o.geometry.index.array) : Array.from({ length: at.count }, (_, i) => i);
    const { start, count } = o.geometry.drawRange;
    const drawn = index.slice(start, start + Math.min(count, index.length));
    for (let k = 0; k < copies; k++) {
      if (o.isInstancedMesh) o.getMatrixAt(k, m);
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i);
        if (o.isSkinnedMesh) o.applyBoneTransform(i, v);
        if (o.isInstancedMesh) v.applyMatrix4(m);
        points.push(v.applyMatrix4(o.matrixWorld).toArray().map((c) => +c.toFixed(4)));
      }
      for (const i of drawn) faces.push(i + k * at.count);
    }
    meshes.push({ name: o.name, type: o.material?.type, order: o.renderOrder, points, faces });
  });
  return JSON.stringify(meshes);
};

const room = async ([width, height], port) => {
  const profile = mkdtempSync(join(tmpdir(), "opening-lines-"));
  const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--mute-audio", "--no-first-run", "--enable-gpu", "about:blank"], { stdio: "ignore" });
  try {
    let page;
    for (let i = 0; i < 60 && !page; i++) {
      await sleep(250);
      page = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).then((all) => all.find((t) => t.type === "page"), () => undefined);
    }
    const socket = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map();
    await new Promise((resolve) => (socket.onopen = resolve));
    socket.onmessage = ({ data }) => { const { id, result } = JSON.parse(data); waiting.get(id)?.(result); };
    const send = (method, params) => new Promise((resolve) => { waiting.set(waiting.size + 1, resolve); socket.send(JSON.stringify({ id: waiting.size, method, params })); });
    const run = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true })).result?.value;
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: height > width });
    await send("Page.navigate", { url: `${SITE}/?qa=1` });
    for (let i = 0; ; i++) {
      await sleep(500);
      if (await run("!!window.__qa && !document.querySelector('.preloader')")) break;
      if (i > 80) throw new Error(`the room never came up at ${SITE}`);
    }
    await sleep(3000); // him too, sat down and typing
    const meshes = JSON.parse(await run(`(${readMeshes})()`));
    await send("Browser.close");
    return meshes.filter((mesh) => !SKIP.includes(mesh.name) && !SKIP_ORDER.includes(mesh.order));
  } finally {
    chrome.kill();
    await sleep(500);
    try { rmSync(profile, { recursive: true, force: true }); } catch {} // Chrome may still hold a file of it
  }
};

// ── the strokes ──

const strokesOf = (meshes, { position, focus }) => {
  // wider than any window that is drawn in: a landscape screen sees past 16:9
  const W = 4200, H = 1700;
  const z = unit(sub(position, focus)), x = unit(cross([0, 1, 0], z)), y = cross(z, x), k = 1 / Math.tan((FOV * Math.PI) / 360);
  const project = (v) => { const d = sub(v, position), far = -dot(d, z); return [W / 2 + ((dot(d, x) * k) / far) * (H / 2), H / 2 - ((dot(d, y) * k) / far) * (H / 2), far]; };

  // every face into one depth picture, and who shares each edge
  const depth = new Float32Array(W * H).fill(Infinity);
  const solids = meshes.map((mesh) => {
    const seen = new Map(), points = [];
    const welded = mesh.points.map((v) => { const key = v.map((c) => Math.round(c * 500)).join(); if (!seen.has(key)) seen.set(key, points.push(v) - 1); return seen.get(key); });
    const at = points.map(project), edges = new Map();
    for (let i = 0; i < mesh.faces.length; i += 3) {
      const t = [0, 1, 2].map((j) => welded[mesh.faces[i + j]]);
      if (new Set(t).size < 3) continue;
      const normal = unit(cross(sub(points[t[1]], points[t[0]]), sub(points[t[2]], points[t[0]])));
      const face = { normal, front: dot(normal, sub(position, points[t[0]])) > 0 };
      for (let j = 0; j < 3; j++) {
        const a = t[j], b = t[(j + 1) % 3], key = a < b ? `${a}_${b}` : `${b}_${a}`;
        if (!edges.has(key)) edges.set(key, { a: points[a], b: points[b], faces: [] });
        edges.get(key).faces.push(face);
      }
      const [A, B, C] = t.map((j) => at[j]), area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(area) < 1e-6) continue;
      const from = (axis) => Math.max(0, Math.floor(Math.min(A[axis], B[axis], C[axis])));
      const to = (axis, size) => Math.min(size - 1, Math.ceil(Math.max(A[axis], B[axis], C[axis])));
      for (let py = from(1); py <= to(1, H); py++) for (let px = from(0); px <= to(0, W); px++) {
        const v = ((px - A[0]) * (C[1] - A[1]) - (py - A[1]) * (C[0] - A[0])) / area, w = ((B[0] - A[0]) * (py - A[1]) - (B[1] - A[1]) * (px - A[0])) / area;
        if (v < 0 || w < 0 || v + w > 1) continue;
        const far = 1 / ((1 - v - w) / A[2] + v / B[2] + w / C[2]);
        if (far < depth[py * W + px]) depth[py * W + px] = far;
      }
    }
    return { mesh, edges };
  });
  const visible = ([px, py, far]) => {
    for (const dy of [-2, 0, 2]) for (const dx of [-2, 0, 2]) {
      const at = depth[Math.round(py + dy) * W + Math.round(px + dx)];
      if (at === undefined || far < at + 0.03) return true;
    }
    return false;
  };

  const strokes = [];
  for (const { mesh, edges } of solids) {
    const group = pencil(mesh), outlineOnly = group === FLOWER || group === HIM, pieces = [];
    for (const { a, b, faces: [s, t] } of edges.values()) {
      const crease = t && !outlineOnly && (s.front || t.front) && dot(s.normal, t.normal) < CREASE;
      if (t && s.front === t.front && !crease) continue;
      // along the edge, the spans nothing covers
      const steps = Math.max(2, Math.ceil(flat(project(a), project(b)) / 3));
      let span = null;
      for (let i = 0; i <= steps; i++) {
        const v = a.map((c, j) => c + ((b[j] - c) * i) / steps), on = visible(project(v));
        if (on) span = [span?.[0] ?? v, v];
        if ((!on || i === steps) && span) { if (span[0] !== span[1]) pieces.push(span); span = null; }
      }
    }
    // chained end to end, straightest first
    const key = (v) => v.map((c) => Math.round(c * 200)).join(), ends = new Map(), used = new Set();
    pieces.forEach((piece, i) => piece.forEach((v) => ends.set(key(v), [...(ends.get(key(v)) ?? []), i])));
    pieces.forEach((piece, i) => {
      if (used.has(i)) return;
      used.add(i);
      const line = [...piece];
      for (const _ of "ab") {
        for (;;) {
          const tip = line.at(-1), along = unit(sub(tip, line.at(-2)));
          let best = null, straightest = 0.2;
          for (const j of ends.get(key(tip)) ?? []) {
            if (used.has(j)) continue;
            const next = key(pieces[j][0]) === key(tip) ? pieces[j][1] : pieces[j][0], straight = dot(along, unit(sub(next, tip)));
            if (straight > straightest) { straightest = straight; best = [j, next]; }
          }
          if (!best) break;
          used.add(best[0]);
          line.push(best[1]);
        }
        line.reverse();
      }
      strokes.push({ group, line });
    });
  }

  // crumbs out, and only the points that bend the line by a pixel
  const simplify = (line) => {
    const at = line.map(project), keep = new Set([0, line.length - 1]);
    const split = (i, j) => {
      const A = at[i], B = at[j], length = flat(A, B);
      let most = 0.9, far = -1;
      for (let q = i + 1; q < j; q++) {
        const off = length < 1e-3 ? flat(at[q], A) : Math.abs((B[0] - A[0]) * (A[1] - at[q][1]) - (A[0] - at[q][0]) * (B[1] - A[1])) / length;
        if (off > most) { most = off; far = q; }
      }
      if (far > 0) { keep.add(far); split(i, far); split(far, j); }
    };
    split(0, line.length - 1);
    return [...keep].sort((a, b) => a - b).map((i) => line[i]);
  };
  const length = (line) => line.reduce((sum, v, i) => (i ? sum + flat(project(v), project(line[i - 1])) : 0), 0);
  return strokes.filter(({ line }) => length(line) > 13).map(({ group, line }) => ({ group, line: simplify(line) }));
};

const pack = (strokes) => {
  const bytes = [];
  for (const { group, line } of strokes) {
    // the count is one byte: a longer stroke goes on in the next, from the same point
    for (let at = 0; at < line.length - 1; at += 254) {
      const part = line.slice(at, at + 255).map((v) => v.map((c) => Math.round(c * 400)));
      bytes.push(group, part.length);
      part.forEach((v, i) => v.forEach((c, axis) => { const step = c - (i ? part[i - 1][axis] : 0); bytes.push(step & 255, (step >> 8) & 255); }));
    }
  }
  return Buffer.from(bytes);
};

await Promise.all(Object.entries(VIEWS).map(async ([name, view], i) => {
  const strokes = strokesOf(await room(view.window, 9490 + i), view), data = pack(strokes);
  if (strokes.length < 200) throw new Error(`${name}: only ${strokes.length} strokes, the room was not all there`);
  writeFileSync(new URL(`../src/opening/${name}.bin`, import.meta.url), data);
  console.log(name, strokes.length, "strokes,", data.length, "bytes,", brotliCompressSync(data).length, "compressed");
}));
process.exit(0);
