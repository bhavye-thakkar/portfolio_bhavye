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
 * Owner, 2026-12-18: the left screen should show the game being played, dark
 * like the code on the right-hand screen, not a poster; a click dives into it.
 * So the screen is that editor running the game, drawn on a canvas: a
 * "Toybox Drive" tab with a run button (Play), line numbers in the gutter, and
 * the toy car lapping BHAVYE in syntax-coloured blocks, ramming each one it
 * reaches (a small fireball, a point).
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

// The game runs inside the same dark editor as the code on the right-hand screen (owner, 2026-12-18: "a
// gameplay there with something dark like we have in coding"). Colours sampled off desktops.webp: the editor's
// #35383f, its gutter and line numbers, the side panel's near-black, and the syntax colours, which paint the blocks.
const BG = "#35383f";
const GUTTER = "#2e2f34";
const CHROME = "#1f2023";
const DIM = "#5b5e66";
const TEXT = "#c7ccd2";
const GREEN = "#98c379";
const SYNTAX = ["#c792ea", "#82aaff", "#98c379", "#e5c07b", "#f07178", "#d19a66"];
const CAR = "#ff8400";
const FONT = '"Urbanist", "Segoe UI", sans-serif';
const NAME = "BHAVYE";
const LAP = 5.2; // seconds a lap
const STILL_AT = LAP * 0.8; // the first frame, and the only one with reduced motion: the car on its top pass, in view
const play = { last: -1, px: NaN, score: 7, hover: 0, bumps: Array.from(NAME, () => -9), booms: [] as { x: number; y: number; t: number; c: string }[] };

/** Darker shade of a hex colour, for a block's side. */
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${((n >> 16) & 255) * k | 0}, ${((n >> 8) & 255) * k | 0}, ${(n & 255) * k | 0})`;
};

/** A five-point star, drawn (no glyph). */
const star = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const k = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  g.closePath();
  g.fill();
};

const drawGame = (now: number) => {
  const g = gameCanvas?.getContext("2d");
  if (!g || !gameCanvas) return;
  const W = gameCanvas.width,
    H = gameCanvas.height;
  // sized for the 150-250 px the screen really covers
  const bar = H * 0.18;
  const gut = W * 0.07;

  // the editor: its background, a gutter of line numbers, faint indent guides as the yard's grid
  g.fillStyle = BG;
  g.fillRect(0, 0, W, H);
  g.fillStyle = GUTTER;
  g.fillRect(0, bar, gut, H - bar);
  const line = (H - bar) / 9;
  g.fillStyle = DIM;
  g.font = `700 ${line * 0.42}px ${FONT}`;
  g.textAlign = "right";
  g.textBaseline = "middle";
  for (let i = 0; i < 9; i++) g.fillText(String(i + 1), gut - W * 0.015, bar + line * (i + 0.5));
  g.strokeStyle = "rgba(199, 204, 210, 0.05)";
  g.lineWidth = 1.5;
  g.beginPath();
  for (let x = gut + line; x < W; x += line * 1.4) g.moveTo(x, bar), g.lineTo(x, H);
  g.stroke();

  // the name as blocks in the syntax colours; a rammed block flies up, spins and lands
  const fs = H * 0.17;
  g.font = `900 ${fs}px ${FONT}`;
  g.textAlign = "center";
  const gap = fs * 0.14;
  const widths = Array.from(NAME, (ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (NAME.length - 1);
  const cy = H * 0.42;
  let x = gut + W * 0.05;
  const cx = x + total / 2;
  const lefts: number[] = [];
  for (let i = 0; i < NAME.length; i++) {
    const w = widths[i]!;
    lefts.push(x + w / 2);
    const k = Math.min(1, Math.max(0, (now - play.bumps[i]!) / 0.75));
    const hop = k < 1 ? Math.sin(k * Math.PI) : 0;
    g.fillStyle = "rgba(0, 0, 0, 0.3)";
    g.beginPath();
    g.ellipse(x + w / 2 + fs * 0.05, cy + fs * 0.44, w * 0.52 * (1 - hop * 0.4), fs * 0.09, 0, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.translate(x + w / 2, cy - hop * fs * 0.7);
    g.rotate(k < 1 ? k * Math.PI * 2 * (i % 2 ? 1 : -1) : 0);
    g.fillStyle = shade(SYNTAX[i]!, 0.45);
    for (let d = 6; d > 0; d--) g.fillText(NAME[i]!, d * 0.8, d * 1.2);
    g.fillStyle = SYNTAX[i]!;
    g.fillText(NAME[i]!, 0, 0);
    g.restore();
    x += w + gap;
  }

  // the car laps the name; on its top pass it rams each block it reaches
  const u = H * 0.036;
  const rx = total / 2 + W * 0.07,
    lcy = H * 0.6,
    ry = lcy - (cy - fs * 0.25);
  const th = ((now / LAP) % 1) * Math.PI * 2;
  const px = cx + Math.cos(th) * rx,
    py = lcy + Math.sin(th) * ry;
  if (!still && Math.sin(th) < -0.6 && play.px === play.px) {
    lefts.forEach((lx, i) => {
      if ((play.px - lx) * (px - lx) > 0) return;
      play.bumps[i] = now;
      play.score++;
      play.booms.push({ x: lx, y: cy - fs * 0.1, t: now, c: SYNTAX[i]! });
    });
  }
  play.px = px;

  // the bang: a little fireball, then smoke, and the point scored
  play.booms = play.booms.filter((b) => now - b.t < 0.9);
  for (const b of play.booms) {
    const k = (now - b.t) / 0.9;
    const r = fs * (0.25 + k * 0.45);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + b.t;
      const bx = b.x + Math.cos(a) * r * 0.6,
        by = b.y + Math.sin(a) * r * 0.45 - k * fs * 0.3;
      g.fillStyle = k < 0.35 ? (i % 2 ? "#ffd27a" : "#ff9a3c") : `rgba(120, 124, 132, ${0.5 * (1 - k)})`;
      g.beginPath();
      g.arc(bx, by, fs * (0.16 - k * 0.08), 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = `rgba(152, 195, 121, ${1 - k})`;
    g.font = `800 ${H * 0.09}px ${FONT}`;
    g.fillText("+1", b.x, b.y - fs * 0.75 - k * fs * 0.5);
  }

  g.save();
  g.translate(px, py);
  g.rotate(Math.atan2(Math.cos(th) * ry, -Math.sin(th) * rx));
  g.fillStyle = "rgba(0, 0, 0, 0.35)";
  g.beginPath();
  g.roundRect(-2.6 * u + u * 0.2, -1.5 * u + u * 0.35, 5.2 * u, 3 * u, u);
  g.fill();
  g.fillStyle = CHROME;
  for (const [wx, wy] of [[-1.5, -1.45], [1.5, -1.45], [-1.5, 1.45], [1.5, 1.45]] as const) g.fillRect(wx * u - 0.6 * u, wy * u - 0.32 * u, 1.2 * u, 0.64 * u);
  g.fillStyle = CAR;
  g.beginPath();
  g.roundRect(-2.5 * u, -1.35 * u, 5 * u, 2.7 * u, u * 0.8);
  g.fill();
  g.fillStyle = TEXT;
  g.beginPath();
  g.roundRect(-1.2 * u, -1 * u, 2.1 * u, 2 * u, u * 0.5);
  g.fill();
  g.restore();

  // the score, top right of the yard
  g.fillStyle = TEXT;
  g.font = `800 ${H * 0.085}px ${FONT}`;
  g.textAlign = "right";
  const score = String(play.score).padStart(2, "0");
  g.fillText(score, W - bar * 0.35, bar + H * 0.08);
  g.fillStyle = "#e5c07b";
  star(g, W - bar * 0.35 - g.measureText(score).width - H * 0.05, bar + H * 0.077, H * 0.03);

  // the editor's tab bar: the game's tab, and a run button that is the way in
  g.fillStyle = CHROME;
  g.fillRect(0, 0, W, bar);
  g.font = `800 ${bar * 0.44}px ${FONT}`;
  g.textAlign = "left";
  const title = "Toybox Drive";
  const tabW = g.measureText(title).width + bar * 0.9;
  g.fillStyle = BG;
  g.fillRect(0, bar * 0.14, tabW, bar * 0.86);
  g.fillStyle = "#c792ea";
  g.fillRect(0, bar * 0.14, tabW, bar * 0.06);
  g.fillStyle = TEXT;
  g.fillText(title, bar * 0.45, bar * 0.6);
  const label = "Play";
  const lw = g.measureText(label).width;
  const ch = bar * 0.64,
    tri = ch * 0.32,
    cw = ch * 0.45 + tri + ch * 0.22 + lw + ch * 0.45,
    chx = W - cw - bar * 0.25,
    chy = (bar - ch) / 2;
  const lit = play.hover > 0.5;
  g.beginPath();
  g.roundRect(chx, chy, cw, ch, ch * 0.25);
  if (lit) {
    g.fillStyle = GREEN;
    g.fill();
  } else {
    g.strokeStyle = "rgba(152, 195, 121, 0.55)";
    g.lineWidth = 2;
    g.stroke();
  }
  g.fillStyle = lit ? CHROME : GREEN;
  const tx = chx + ch * 0.45;
  g.beginPath();
  g.moveTo(tx, bar / 2 - tri * 0.6);
  g.lineTo(tx + tri, bar / 2);
  g.lineTo(tx, bar / 2 + tri * 0.6);
  g.closePath();
  g.fill();
  g.fillStyle = lit ? CHROME : TEXT;
  g.fillText(label, tx + tri + ch * 0.22, bar / 2 + 1);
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
