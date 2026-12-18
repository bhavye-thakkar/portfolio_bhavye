import { resources } from "../../../utils/resources";
import { Box3, BufferAttribute, CanvasTexture, LinearSRGBColorSpace, Mesh, RepeatWrapping, ShaderMaterial, Vector3, Vector4 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { room } from ".";
import fragmentShader from "../../shaders/desktops/fragment.glsl";
import vertexShader from "../../shaders/desktops/vertex.glsl";
import gsap from "gsap";
import { sceneWeights } from "../../../animations/scenes";
import { animations as avatarAnimations } from "../avatar/animations";
import { leftDesktop as avatarLeftDesktop } from "../avatar/left-desktop";
import { playSound } from "../../../features/sounds/utils/sounds";
import { camera } from "../../core/camera";

import type { Object3D, Material, BufferGeometry } from "three";

let mesh: Mesh | null = null;
let material: Material | null = null;
let geometry: BufferGeometry | null = null;

let messageTween: gsap.core.Tween | null = null;
let scrollInterval: gsap.core.Tween | null = null;

const uniforms = {
  uScrollDepth: { value: 0 },
  uMessageIntensity: { value: 0 },
  uGameRect: { value: new Vector4(0, 0, 1, 1) },
  uGameHover: { value: 0 },
};

/**
 * ─── THE LEFT MONITOR IS PLAYING THE GAME ─────────────────────────────────
 *
 * Owner, 2026-12-18: the left screen shows the game being played as the output
 * of the code on the right-hand screen, dark like that editor, the game in its
 * own colours; a click dives into it. So the screen is a dev-server preview
 * drawn on a canvas: localhost:5173/game with a run button (Play) in a dark bar,
 * and the red yard under it, the toy car lapping BHAVYE and ramming one letter
 * a lap into the game's fireball; a letter that is gone stays gone until the
 * name is cleared and a new round drops in.
 * It redraws at 30 fps only while the hero is on screen; with reduced motion
 * it is one still frame. The shader samples it over the screen's own UV
 * rectangle in the atlas, and room/hotspots.ts makes the screen clickable.
 *
 * The visible part matters: from the hero camera the avatar's head covers the
 * lower right of this screen, so the title bar runs across the top and the
 * letters sit high on the left, where the car's top pass runs along them.
 */
let gameCanvas: HTMLCanvasElement | null = null;
let gameTexture: CanvasTexture | null = null;
const gameLocal = new Box3();
const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// The code on the right-hand screen, and its output on this one (owner, 2026-12-18: "I'm coding and along with
// that I'm seeing its output, and the output is the game ... like the actual game"). A dark preview window in the
// editor's colours (sampled off desktops.webp), and inside it the yard in the game's own colours (sampled off a
// /game screenshot): red ground, pink-lavender letters with purple tops, the yellow toy car, brown crates.
const CHROME = "#1f2023";
const FIELD = "#35383f";
const DIM = "#9aa0a8";
const GREEN = "#98c379";
const GROUND = "#cf3426";
const TILE = "#c22e22";
const FRONT = "#e0a9b6";
const TOP = "#a877d2";
const SHADOW = "rgba(90, 8, 8, 0.38)";
const DIRT = "#642d18";
const GRASS = "#b7702a";
const CRATE = "#c15f39";
const CRATE_DARK = "#8a3a1e";
const BODY = "#f6b02a";
const CABIN = "#f4d6cb";
const HOOD = "#d53c29";
const WHEEL = "#23141b";
const FONT = '"Urbanist", "Segoe UI", sans-serif';
const NAME = "BHAVYE";
const LAP = 5.2; // seconds a lap
const STILL_AT = LAP * 0.8; // the first frame, and the only one with reduced motion: the car on its top pass, in view
// `hits`: when each letter was blown up (Infinity while it stands); `round`: when the current set dropped in
const play = { last: -1, px: NaN, hover: 0, round: -9, lap: -1, hits: Array.from(NAME, () => Infinity), booms: [] as { x: number; y: number; t: number }[] };
const GONE = 0.5; // seconds a blown-up letter takes to leave
const NEXT_ROUND = 1.6; // seconds of empty yard before a new set drops in
// the yard's litter: fixed leaves and specks, as in the game
const SPECKS = Array.from({ length: 34 }, (_, i) => [((i * 0.6180339) % 1), ((i * 0.7548776 + 0.13) % 1), i % 3] as const);

const crate = (g: CanvasRenderingContext2D, x: number, y: number, s: number) => {
  g.fillStyle = SHADOW;
  g.fillRect(x + s * 0.18, y + s * 0.18, s, s);
  g.fillStyle = CRATE_DARK;
  g.fillRect(x, y - s * 0.28, s, s * 0.28); // the lid, seen from above
  g.fillStyle = CRATE;
  g.fillRect(x, y, s, s);
  g.strokeStyle = CRATE_DARK;
  g.lineWidth = Math.max(1.5, s * 0.1);
  g.strokeRect(x + g.lineWidth / 2, y + g.lineWidth / 2, s - g.lineWidth, s - g.lineWidth);
  g.beginPath();
  g.moveTo(x + s * 0.1, y + s * 0.9);
  g.lineTo(x + s * 0.9, y + s * 0.1);
  g.stroke();
};

const drawGame = (now: number) => {
  const g = gameCanvas?.getContext("2d");
  if (!g || !gameCanvas) return;
  const W = gameCanvas.width,
    H = gameCanvas.height;
  // sized for the 150-250 px the screen really covers
  const bar = H * 0.17;
  const top = bar;

  // the yard: red ground in a two-tone tile grid, a dirt bed with dry grass, the litter
  g.fillStyle = GROUND;
  g.fillRect(0, top, W, H - top);
  const tile = H / 6.5;
  g.fillStyle = TILE;
  for (let ty = 0; ty * tile < H; ty++) for (let tx = ty % 2; tx * tile < W; tx += 2) g.fillRect(tx * tile, top + ty * tile, tile, tile);
  g.fillStyle = DIRT;
  g.beginPath();
  g.ellipse(W * 0.86, top + H * 0.02, W * 0.22, H * 0.13, -0.1, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = GRASS;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const gx = W * 0.7 + i * W * 0.019,
      gy = top + H * (0.02 + (i % 3) * 0.025);
    g.moveTo(gx, gy + H * 0.04);
    g.lineTo(gx + (i % 2 ? 3 : -3), gy);
  }
  g.stroke();
  for (const [sx, sy, k] of SPECKS) {
    g.fillStyle = k === 0 ? "#7a2010" : k === 1 ? "#e0904a" : "#e8d6f2";
    g.fillRect(sx * W, top + sy * (H - top), H * 0.014, H * 0.009);
  }

  // a lamp post on the left, as in the yard
  const lx = W * 0.05,
    ly = top + H * 0.1;
  g.fillStyle = SHADOW;
  g.fillRect(lx + H * 0.02, ly + H * 0.12, H * 0.16, H * 0.02);
  g.fillStyle = WHEEL;
  g.fillRect(lx, ly, H * 0.022, H * 0.15);
  g.fillRect(lx - H * 0.018, ly - H * 0.04, H * 0.058, H * 0.05);
  g.fillStyle = "#ffe2a0";
  g.fillRect(lx - H * 0.008, ly - H * 0.033, H * 0.038, H * 0.034);

  // the name: chunky letters, a pink-lavender front under a purple top, each casting a shadow
  const fs = H * 0.19;
  g.font = `900 ${fs}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const gap = fs * 0.14;
  const widths = Array.from(NAME, (ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (NAME.length - 1);
  const cy = H * 0.47;
  const x0 = W * 0.12;
  const cx = x0 + total / 2;
  const lefts: number[] = [];
  let x = x0;
  for (const w of widths) {
    lefts.push(x + w / 2);
    x += w + gap;
  }

  // the car's lap: on its top pass it rams the next standing letter, one a lap, left to right (owner: a letter
  // that is gone stays gone); when the name is cleared, a new round drops a fresh set in, or the screen would
  // sit empty for good
  const u = H * 0.038;
  const rx = total / 2 + W * 0.08,
    lcy = H * 0.62,
    ry = lcy - (cy - fs * 0.35);
  const th = ((now / LAP) % 1) * Math.PI * 2;
  const px = cx + Math.cos(th) * rx,
    py = lcy + Math.sin(th) * ry;
  const next = play.hits.indexOf(Infinity);
  const lap = Math.floor(now / LAP);
  if (!still && next >= 0 && lap !== play.lap && Math.sin(th) < -0.6 && play.px === play.px && (play.px - lefts[next]!) * (px - lefts[next]!) <= 0) {
    play.lap = lap;
    play.hits[next] = now;
    play.booms.push({ x: lefts[next]!, y: cy - fs * 0.2, t: now });
  }
  if (next < 0 && now - Math.max(...play.hits) > NEXT_ROUND) {
    play.hits.fill(Infinity);
    play.round = now;
  }
  play.px = px;

  const car = () => {
    g.save();
    g.translate(px, py);
    g.rotate(Math.atan2(Math.cos(th) * ry, -Math.sin(th) * rx));
    g.fillStyle = SHADOW;
    g.beginPath();
    g.roundRect(-2.6 * u + u * 0.3, -1.5 * u + u * 0.45, 5.2 * u, 3 * u, u);
    g.fill();
    g.fillStyle = WHEEL;
    for (const [wx, wy] of [[-1.5, -1.45], [1.5, -1.45], [-1.5, 1.45], [1.5, 1.45]] as const) g.fillRect(wx * u - 0.6 * u, wy * u - 0.34 * u, 1.2 * u, 0.68 * u);
    g.fillStyle = BODY;
    g.beginPath();
    g.roundRect(-2.5 * u, -1.35 * u, 5 * u, 2.7 * u, u * 0.7);
    g.fill();
    g.fillStyle = HOOD;
    g.fillRect(1.2 * u, -0.55 * u, 1.1 * u, 1.1 * u);
    g.fillStyle = CABIN;
    g.beginPath();
    g.roundRect(-1.5 * u, -1.05 * u, 2.3 * u, 2.1 * u, u * 0.45);
    g.fill();
    g.fillStyle = WHEEL;
    g.fillRect(0.55 * u, -0.9 * u, 0.25 * u, 1.8 * u); // the windscreen's dark edge
    g.restore();
  };

  if (py < cy) car(); // behind the letters
  for (let i = 0; i < NAME.length; i++) {
    const bx = lefts[i]!;
    // blown up: a scorch where it stood; for its first moments it rises into the fireball and shrinks away
    const gone = Math.min(1, Math.max(0, (now - play.hits[i]!) / GONE));
    if (play.hits[i]! <= now) {
      g.fillStyle = `rgba(40, 8, 8, ${0.4 * Math.min(1, gone * 2)})`;
      g.beginPath();
      g.ellipse(bx + fs * 0.08, cy + fs * 0.3, fs * 0.42, fs * 0.13, 0, 0, Math.PI * 2);
      g.fill();
      if (gone >= 1) continue;
    }
    // a new round: the set drops in one after another
    const drop = Math.min(1, Math.max(0, (now - play.round - i * 0.09) / 0.45));
    const lift = (1 - drop) ** 2 * fs * 1.8 + gone * fs * 0.9;
    const size = 1 - gone * 0.7;
    g.globalAlpha = 1 - gone;
    if (lift < fs * 0.2) {
      g.fillStyle = SHADOW;
      g.fillText(NAME[i]!, bx + fs * 0.12, cy + fs * 0.1);
    }
    g.save();
    g.translate(bx, cy - lift);
    g.scale(size, size);
    g.fillStyle = TOP;
    for (let d = 7; d > 0; d--) g.fillText(NAME[i]!, d * 0.25, -d * 0.9);
    g.fillStyle = FRONT;
    g.fillText(NAME[i]!, 0, 0);
    g.restore();
    g.globalAlpha = 1;
  }
  crate(g, W * 0.06, H * 0.66, H * 0.12);
  crate(g, W * 0.13, H * 0.7, H * 0.11);
  if (py >= cy) car(); // in front of them

  // the game's fireball: a bright core, orange, red, then soot that drifts up
  play.booms = play.booms.filter((b) => now - b.t < 1);
  for (const b of play.booms) {
    const k = (now - b.t) / 1;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + b.t * 3;
      const r = fs * (0.15 + k * 0.5);
      g.fillStyle = k < 0.18 ? "#fff1b8" : k < 0.4 ? (i % 2 ? "#ffd23d" : "#ff9a1f") : k < 0.6 ? "#e0471f" : `rgba(74, 52, 56, ${0.7 * (1 - k)})`;
      g.beginPath();
      g.arc(b.x + Math.cos(a) * r * 0.6, b.y + Math.sin(a) * r * 0.4 - k * fs * 0.6, fs * (0.2 - k * 0.1), 0, Math.PI * 2);
      g.fill();
    }
  }

  // the window: the preview of the dev server, and a run button that is the way in
  g.fillStyle = CHROME;
  g.fillRect(0, 0, W, bar);
  const ph = bar * 0.62,
    py0 = (bar - ph) / 2;
  const label = "Play";
  g.font = `800 ${bar * 0.42}px ${FONT}`;
  const lw = g.measureText(label).width;
  const tri = ph * 0.32,
    cw = ph * 0.45 + tri + ph * 0.22 + lw + ph * 0.45,
    chx = W - cw - bar * 0.25;
  g.fillStyle = FIELD;
  g.beginPath();
  g.roundRect(bar * 0.25, py0, chx - bar * 0.5, ph, ph / 2);
  g.fill();
  g.fillStyle = GREEN; // the dev server is running
  g.beginPath();
  g.arc(bar * 0.25 + ph * 0.5, bar / 2, ph * 0.14, 0, Math.PI * 2);
  g.fill();
  g.textAlign = "left";
  g.fillStyle = DIM;
  g.font = `700 ${bar * 0.4}px ${FONT}`;
  g.fillText("localhost:5173/game", bar * 0.25 + ph * 0.85, bar / 2 + 1);
  const lit = play.hover > 0.5;
  g.beginPath();
  g.roundRect(chx, py0, cw, ph, ph * 0.25);
  if (lit) {
    g.fillStyle = GREEN;
    g.fill();
  } else {
    g.strokeStyle = "rgba(152, 195, 121, 0.6)";
    g.lineWidth = 2;
    g.stroke();
  }
  const tx = chx + ph * 0.45;
  g.fillStyle = lit ? CHROME : GREEN;
  g.beginPath();
  g.moveTo(tx, bar / 2 - tri * 0.6);
  g.lineTo(tx + tri, bar / 2);
  g.lineTo(tx, bar / 2 + tri * 0.6);
  g.closePath();
  g.fill();
  g.font = `800 ${bar * 0.42}px ${FONT}`;
  g.fillStyle = lit ? CHROME : "#c7ccd2";
  g.fillText(label, tx + tri + ph * 0.22, bar / 2 + 1);
};

const tickGame = () => {
  if (!gameTexture || still || sceneWeights.hero < 0.01) return;
  const now = gsap.ticker.time;
  if (now - play.last < 1 / 30) return;
  play.last = now;
  drawGame(now);
  gameTexture.needsUpdate = true;
};

const init = () => {
  setupMesh();
  startScrollInterval();
};

const setupMesh = () => {
  const resource = resources.items["room-model"];

  const desktop1 = resource.scene.children.find((child: Object3D) => child.name === "desktop-plane-0");
  const desktop2 = resource.scene.children.find((child: Object3D) => child.name === "desktop-plane-1");

  desktop1.geometry.translate(desktop1.position);
  desktop2.geometry.translate(desktop2.position);

  // Add scrollIntensity attribute to geometries
  const scrollIntensity1 = new Float32Array(desktop1.geometry.attributes.position.count).fill(1);
  const scrollIntensity2 = new Float32Array(desktop2.geometry.attributes.position.count).fill(0);
  desktop1.geometry.setAttribute("scrollIntensity", new BufferAttribute(scrollIntensity1, 1));
  desktop2.geometry.setAttribute("scrollIntensity", new BufferAttribute(scrollIntensity2, 1));

  // add messageIntensity attribute to geometries
  const messageIntensity1 = new Float32Array(desktop1.geometry.attributes.position.count).fill(0);
  const messageIntensity2 = new Float32Array(desktop2.geometry.attributes.position.count).fill(1);
  desktop1.geometry.setAttribute("messageIntensity", new BufferAttribute(messageIntensity1, 1));
  desktop2.geometry.setAttribute("messageIntensity", new BufferAttribute(messageIntensity2, 1));

  // the left screen: its UV rectangle (for the shader), its box (for the click) and its shape (for the picture)
  const uv = desktop2.geometry.attributes.uv;
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i));
  }
  uniforms.uGameRect.value.set(u0, v0, u1 - u0, v1 - v0);
  desktop2.geometry.computeBoundingBox();
  gameLocal.copy(desktop2.geometry.boundingBox);
  const size = gameLocal.getSize(new Vector3());
  // 512 across is about twice the screen's size on a large display, and small enough to upload 30 times a second
  gameCanvas = document.createElement("canvas");
  gameCanvas.width = 512;
  gameCanvas.height = Math.round(512 / (Math.max(size.x, size.z) / size.y || 1.6));
  gameTexture = new CanvasTexture(gameCanvas);
  gameTexture.colorSpace = LinearSRGBColorSpace;
  gameTexture.flipY = false;
  // the screen is seen at an angle: without anisotropic filtering its type smears sideways
  gameTexture.anisotropy = 8;
  drawGame(STILL_AT);
  // again once the display face is in, the first draw may have used a fallback
  document.fonts
    ?.load(`900 100px ${FONT}`)
    .then(() => {
      if (!gameTexture) return;
      drawGame(STILL_AT);
      gameTexture.needsUpdate = true;
    })
    .catch(() => {});

  geometry = mergeGeometries([desktop1.geometry, desktop2.geometry]);

  // The baked artwork straight off the atlas: the code editor on the right-hand
  // screen (the atlas's chat app, under the left screen, is covered by the game
  // above). The CV is not on the monitors, it is the document lying on the desk
  // (`objects/cv-document.ts`).
  const texture = resources.items["desktops-texture"];
  texture.colorSpace = LinearSRGBColorSpace;
  texture.flipY = false;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;

  material = new ShaderMaterial({
    fragmentShader,
    vertexShader,
    uniforms: {
      uTexture: { value: texture },
      uGame: { value: gameTexture },
      ...uniforms,
    },
  });

  mesh = new Mesh(geometry, material);

  room.group.add(mesh);
};

const startScrollInterval = () => {
  if (scrollInterval) scrollInterval.kill();

  scrollInterval = gsap.delayedCall(Math.random() * 2 + 3, () => {
    startScrollInterval();

    if (sceneWeights.hero < 0.95) return;

    const idleAction = avatarAnimations.actions.get("desktop-idle");
    if (!idleAction || idleAction.weight < 0.95) return;

    const isAtLeftDesktop = avatarLeftDesktop.getIsActive();
    if (isAtLeftDesktop) return;

    scroll();

    //double scroll
    if (Math.random() <= 0.33) {
      gsap.delayedCall(0.6, () => {
        if (sceneWeights.hero < 0.2) return;
        if (!idleAction || idleAction.weight < 0.95) return;
        scroll();
      });
    }
  });
};

const scroll = () => {
  const scrollDepth = Math.random() * (-0.25 - 0.25) + 0.25;

  gsap.to(uniforms.uScrollDepth, { value: scrollDepth, duration: 1 });

  playSound("mouseWheel");
};

const showMessage = () => {
  if (messageTween) messageTween.kill();
  messageTween = gsap.fromTo(uniforms.uMessageIntensity, { value: 1 }, { value: 0, duration: 1, delay: 2 });
};

/** The left screen's world box, for the hotspot that opens /game (null before the room is built). */
const gameScreen = () => (mesh ? { mesh, local: gameLocal } : null);
const setGameHover = (hover: number) => {
  uniforms.uGameHover.value = hover;
  play.hover = hover;
};

/**
 * The click: the screen's picture lifts off the monitor and grows to fill the window, going the game's red
 * as it does; the route changes under it once it covers everything, and it fades off the yard. A plain
 * route change with reduced motion. The sheet is one fixed element moved by WAAPI transforms (compositor
 * work, like the project sheet).
 */
let diving = false;
const dive = (go: () => void) => {
  if (!mesh || !gameCanvas || still) return go();
  if (diving) return;
  diving = true;
  mesh.updateWorldMatrix(true, false);
  const box = new Box3().copy(gameLocal).applyMatrix4(mesh.matrixWorld);
  const v = new Vector3();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    const p = camera.project(v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  const W = innerWidth, H = innerHeight;
  // camera.project measures from the middle of the canvas, which fills the window
  x0 += W / 2; x1 += W / 2; y0 += H / 2; y1 += H / 2;
  const w = Math.max(8, x1 - x0), h = Math.max(8, y1 - y0);

  const sheet = document.createElement("div");
  sheet.setAttribute("aria-hidden", "true");
  Object.assign(sheet.style, {
    position: "fixed", left: `${x0}px`, top: `${y0}px`, width: `${w}px`, height: `${h}px`, zIndex: "10000",
    pointerEvents: "none", background: "#e5402c", borderRadius: "6px", overflow: "hidden", willChange: "transform",
  });
  const shot = document.createElement("canvas");
  shot.width = gameCanvas.width;
  shot.height = gameCanvas.height;
  shot.getContext("2d")?.drawImage(gameCanvas, 0, 0);
  Object.assign(shot.style, { display: "block", width: "100%", height: "100%" });
  sheet.append(shot);
  document.body.append(sheet);

  const s = Math.max(W / w, H / h) * 1.04;
  const to = `translate(${W / 2 - (x0 + w / 2)}px, ${H / 2 - (y0 + h / 2)}px) scale(${s})`;
  const grow = sheet.animate([{ transform: "none" }, { transform: to }], { duration: 720, easing: "cubic-bezier(0.7, 0, 0.2, 1)", fill: "forwards" });
  shot.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 720, fill: "forwards" });
  playSound("click");
  grow.finished
    .then(() => {
      go();
      // the game's page fades in over --transition-route-duration (0.5 s) under the red, then the red goes
      return sheet.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, delay: 450, fill: "forwards" }).finished;
    })
    .catch(() => go())
    .finally(() => {
      sheet.remove();
      diving = false;
    });
};

const destroy = () => {
  gameTexture?.dispose();
  gameTexture = null;
  gameCanvas = null;
  material?.dispose();
  material = null;
  geometry?.dispose();
  geometry = null;
  mesh = null;
  scrollInterval?.kill();
  scrollInterval = null;
  messageTween?.kill();
  messageTween = null;
};

export const desktops = { init, destroy, scroll, showMessage, gameScreen, setGameHover, tickGame, dive };
