/**
 * ─── THE ROOM, DRAWN IN PENCIL ────────────────────────────────────────────
 *
 * The opening of the home page: pencil lines start at him and draw the hero room
 * outward over paper, cool from ink to each object's own colour, and then the light
 * spreads from his desk and the paper gives way to the real room, whose every edge
 * is where its line was (scripts/opening-lines.mjs takes the lines from it).
 *
 * A worker, because the room is being built on the main thread meanwhile: drawn
 * there, the lines froze for 0.5 to 1.7 s in every run. It is inlined into the page by scripts/opening.ts, strokes and all, so
 * the drawing waits for no file. One context, two draw calls a frame, gone after it.
 *
 * In:  { canvas, lines, portrait, width, height, ratio }, then "light" (the page is
 *      there, let it show) and "rush" (the visitor will not wait).
 * Out: "ready" (the lines are down: what is heavy can start now), "done", or "none" (no graphics card to draw with).
 */

/** Seconds: the last line is down, the earliest the light comes, and how long it takes. */
const DRAWN = 1.6;
const READY = 1.9;
const LIGHT = 0.95;
const END = READY + LIGHT;
/** How many times faster it all goes once the visitor has clicked, scrolled or typed. */
const RUSH = 6;

const PAPER = "#f5efe6"; // --color-beige-400, what the page itself stands on
const INK = "#2d2a24"; // --color-text-400
/** room, carpet, plant, flowers, picture frame, him, screens: the groups in opening-lines.mjs */
const TINTS = ["#5f5646", "#c8741a", "#5d8a12", "#3f5fa8", "#35609c", "#2d2a24", "#2d5f86"];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const ramp = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from)));
const smooth = (x) => x * x * (3 - 2 * x);

/** How far the pencil has got, 0 to 1, at `x` of its time: slow round him, quick over the floor and the walls. */
const reach = (x) => x ** 1.35;

/** The hero camera (three/core/camera.ts, animations/waypoints.ts), `pull` of the way in to what it looks at. */
const look = (portrait, aspect, pull) => {
  const focus = portrait ? [0, 5.2, 0] : [0, 3, 0];
  const eye = (portrait ? [0, 8.2, 16] : [0, 6, 10]).map((v, i) => v + (focus[i] - v) * pull);
  // it looks straight along -z and down, so its x axis is the room's
  const down = Math.hypot(eye[1] - focus[1], eye[2] - focus[2]), s = (eye[1] - focus[1]) / down, c = (eye[2] - focus[2]) / down;
  const k = 1 / Math.tan((19 * Math.PI) / 180), y = -(c * eye[1] - s * eye[2]), z = -(s * eye[1] + c * eye[2]);
  // projection times view, by columns; depth is not used
  return [k / aspect, 0, 0, 0, 0, k * c, 0, -s, 0, -k * s, 0, -c, 0, k * y, 0, -z];
};

/** The strokes back out of their bytes: one instance for each piece of line, its two ends, its pencil, a wobble. */
const unpack = (bytes) => {
  const view = new DataView(bytes.buffer), out = [];
  for (let at = 0; at < bytes.length; ) {
    const group = bytes[at], count = bytes[at + 1], late = Math.random(), tip = [0, 0, 0];
    at += 2;
    let last;
    for (let i = 0; i < count; i++) {
      for (let axis = 0; axis < 3; axis++, at += 2) tip[axis] += view.getInt16(at, true);
      const point = tip.map((v) => v / 400);
      if (last) out.push(...last, ...point, group, late);
      last = point;
    }
  }
  return new Float32Array(out);
};

const PAPER_FRAGMENT = `
  in vec2 at; out vec4 colour;
  uniform vec3 paper; uniform vec2 from; uniform float aspect, lit;
  float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    // the light: a wide soft edge that runs out from his desk
    float far = length((at - from) * vec2(aspect, 1.)) / max(1., aspect / 1.6);
    float a = smoothstep(lit * 3.9 - 1.5 * min(1., lit * 4.) - .001, lit * 3.9, far);
    // half a step of noise, or so wide a fade shows its bands
    if (a > 0. && a < 1.) a = clamp(a + (grain(gl_FragCoord.xy) - .5) / 128., 0., 1.);
    colour = vec4(paper * a, a);
  }`;
const PAPER_VERTEX = `
  out vec2 at;
  void main() { at = vec2[3](vec2(-1, -1), vec2(3, -1), vec2(-1, 3))[gl_VertexID]; gl_Position = vec4(at, 0, 1); }`;

const LINE_VERTEX = `
  layout(location = 0) in vec3 a; layout(location = 1) in vec3 b; layout(location = 2) in vec2 kind;
  uniform mat4 view; uniform vec2 size; uniform float thick;
  out vec3 at; out float across; flat out float pencil; flat out float late;
  void main() {
    vec2 corner = vec2[6](vec2(0, -1), vec2(1, -1), vec2(0, 1), vec2(0, 1), vec2(1, -1), vec2(1, 1))[gl_VertexID];
    vec4 p = view * vec4(a, 1), q = view * vec4(b, 1);
    vec2 from = p.xy / p.w * size * .5, to = q.xy / q.w * size * .5, along = to - from;
    along /= max(length(along), 1e-4);
    across = corner.y * thick * 1.6;
    vec2 place = mix(from, to, corner.x) + along * (corner.x * 2. - 1.) * thick * .2 + vec2(-along.y, along.x) * across;
    at = mix(a, b, corner.x); pencil = kind.x; late = kind.y;
    gl_Position = vec4(place / (size * .5), 0, 1);
  }`;
const LINE_FRAGMENT = `
  in vec3 at; in float across; flat in float pencil; flat in float late; out vec4 colour;
  uniform vec3 him, ink, tints[7]; uniform float radius, fade, cool, thick;
  void main() {
    float behind = radius - length(at - him) - late * .55;
    if (behind < 0.) discard;
    // dark where the pencil is, then lighter and in the object's own colour
    float fresh = exp(-behind * 1.5);
    float a = (1. - smoothstep(.55, 1.25, abs(across) / thick)) * smoothstep(0., .18, behind) * fade * (.55 + .45 * fresh);
    colour = vec4(mix(ink, tints[int(pencil + .5)], cool * (1. - fresh)) * a, a);
  }`;

const start = ({ canvas, lines, portrait, width, height, ratio }) => {
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false });
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  // not on a CPU renderer (the test in three/core/webgl.ts): its compiles stall the browser's whole compositor
  if (!gl || /swiftshader|basic render|llvmpipe|softpipe|software/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) return postMessage("none");

  const program = (vertex, fragment) => {
    const built = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, `#version 300 es\nprecision highp float;\n${source}`);
      gl.compileShader(shader);
      gl.attachShader(built, shader);
    }
    gl.linkProgram(built);
    return { built, at: (name) => gl.getUniformLocation(built, name) };
  };
  const paper = program(PAPER_VERTEX, PAPER_FRAGMENT), line = program(LINE_VERTEX, LINE_FRAGMENT);

  const pieces = unpack(lines);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, pieces, gl.STATIC_DRAW);
  [[3, 0], [3, 12], [2, 24]].forEach(([size, offset], i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 32, offset);
    gl.vertexAttribDivisor(i, 1);
  });
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  // portrait stands the room 2.1 further left
  const left = portrait ? 2.1 : 0, aspect = width / height;
  gl.useProgram(paper.built);
  gl.uniform3fv(paper.at("paper"), rgb(PAPER));
  gl.uniform1f(paper.at("aspect"), aspect);
  gl.useProgram(line.built);
  gl.uniform2f(line.at("size"), canvas.width, canvas.height);
  gl.uniform1f(line.at("thick"), Math.max(1, canvas.height / 900) * (portrait ? 0.92 : 1.15));
  gl.uniform3f(line.at("him"), 1.75 - left, 2.4, 0.2);
  gl.uniform3fv(line.at("ink"), rgb(INK));
  gl.uniform3fv(line.at("tints"), TINTS.flatMap(rgb));
  const at = { lit: paper.at("lit"), from: paper.at("from"), view: line.at("view"), radius: line.at("radius"), fade: line.at("fade"), cool: line.at("cool") };

  const draw = (t) => {
    // it starts a little closer and is exactly the room's camera by the time the room shows
    const view = look(portrait, aspect, 0.15 * (1 - ramp(t, 0, READY)) ** 3);
    const desk = [0, 1, 3].map((i) => view[i] * (2.5 - left) + view[4 + i] * 2.2 - view[8 + i] + view[12 + i]);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(paper.built);
    gl.uniform2f(at.from, desk[0] / desk[2], desk[1] / desk[2]);
    gl.uniform1f(at.lit, smooth(ramp(t, READY, END)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(line.built);
    gl.uniformMatrix4fv(at.view, false, view);
    gl.uniform1f(at.radius, 10.5 * reach(ramp(t, 0.05, DRAWN)));
    gl.uniform1f(at.fade, 1 - smooth(ramp(t, READY, READY + LIGHT * 0.75)));
    gl.uniform1f(at.cool, smooth(ramp(t, 0.5, READY - 0.2)));
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, pieces.length / 8);
  };

  let t = 0, last, rate = 1, lit = false, told = false, running = true;
  const frame = (now) => {
    // at most a tenth of a second at a time: a stall is waited out, not skipped over
    t += Math.min((now - (last ?? now)) / 1000, 0.1) * rate;
    last = now;
    if (!lit) t = Math.min(t, READY);
    draw(t);
    if (t >= DRAWN && !told) { told = true; postMessage("ready"); }
    if (t >= END) return postMessage("done");
    // drawn, and the page is not there yet: nothing moves until the light
    running = lit || t < READY;
    if (running) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  onmessage = ({ data }) => {
    if (data === "rush") rate = RUSH;
    if (data === "light") lit = true;
    if (running || !lit) return;
    running = true;
    last = undefined;
    requestAnimationFrame(frame);
  };
};

onmessage = ({ data }) => start(data);
