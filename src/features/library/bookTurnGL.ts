import * as THREE from "three";
import { ease, vanishing } from "./pageTurn";

/**
 * The page turn of the reference magazine (the "Team Zine" artifact), ported:
 * while a sheet turns, its DOM leaf is hidden and a bent paper mesh made from
 * snapshots of its two faces turns in its place, lit by a warm key light,
 * casting a soft shadow onto the book. Everything else stays DOM (BookFlip.vue,
 * and the CV's CvFolder.vue).
 *
 * Snapshots: each face is cloned with its computed styles inlined, the fonts it
 * is set in embedded as data URLs, and drawn into a canvas through an SVG
 * foreignObject. The cover is drawn from its <img>. Where any of that fails
 * (a browser that taints the canvas, no WebGL), `turn` returns false and the
 * caller falls back to its CSS turn.
 */

/** Columns and rows of the paper mesh. */
const C = 36;
const R = 8;
/** Camera distance in page widths, the same as the leaves' CSS perspective (BookFlip.vue). */
export const DEPTH = 5.8;
/** The most the canvas draws: a phone's CV page is nearly two screens of sheet at full density. */
const MAX_PIXELS = 2.5e6;

export type PageFont = { family: string; weight: number; file: string };
/** What the books are set in (BookFlip.vue: text 400, title 900). */
const BOOK_FONTS: PageFont[] = [400, 900].map((weight) => ({ family: "Urbanist", weight, file: `urbanist-${weight}` }));
const idle = (run: () => void) =>
  "requestIdleCallback" in window ? requestIdleCallback(run, { timeout: 500 }) : setTimeout(run, 50);
const fontRules = new Map<string, Promise<string>>();
const fontRule = ({ family, weight, file }: PageFont) => {
  const have = fontRules.get(file);
  if (have) return have;
  const rule = (async () => {
    const response = await fetch(`/fonts/${file}.woff2`);
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    const blob = await response.blob();
    const url = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsDataURL(blob);
    });
    return `@font-face{font-family:"${family}";font-weight:${weight};src:url(${url}) format("woff2")}`;
  })();
  fontRules.set(file, rule);
  // one that did not arrive is asked for again, not remembered as missing
  rule.catch(() => fontRules.delete(file));
  return rule;
};
const embedFonts = async (fonts: PageFont[]) => (await Promise.all(fonts.map(fontRule))).join("");

/**
 * The styles a printed page is made of. All ~590 of an element's, which is what
 * was copied at first, made a megabyte of one page of the CV and a 200 ms stall
 * reading, writing and parsing it back.
 */
const SIDES = ["top", "right", "bottom", "left"];
const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"];
const PRINTED = [
  ...["display", "position", "box-sizing", "width", "height", "min-width", "min-height", "max-width", "max-height"],
  ...SIDES,
  ...SIDES.flatMap((side) => [`margin-${side}`, `padding-${side}`, `border-${side}-width`, `border-${side}-style`, `border-${side}-color`]),
  ...CORNERS.map((corner) => `border-${corner}-radius`),
  ...["background-color", "background-image", "background-size", "background-position", "background-repeat", "box-shadow", "opacity", "overflow-x", "overflow-y"],
  ...["flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis", "order", "align-items", "align-content", "align-self", "justify-content", "justify-items", "justify-self", "row-gap", "column-gap"],
  ...["grid-template-columns", "grid-template-rows", "grid-auto-flow", "grid-row-start", "grid-row-end", "grid-column-start", "grid-column-end"],
  ...["font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "word-spacing", "color", "text-align", "text-transform", "text-indent", "text-wrap-mode", "text-wrap-style", "white-space-collapse", "overflow-wrap", "word-break", "vertical-align"],
  ...["text-decoration-line", "text-decoration-color", "text-decoration-style", "text-decoration-thickness", "text-underline-offset", "list-style-type", "list-style-position", "-webkit-font-smoothing"],
];

/** A deep copy whose every element carries its computed style inline. */
const inlined = (src: Element): Element => {
  const out = src.cloneNode(false) as Element;
  const style = getComputedStyle(src);
  let css = "";
  for (const name of PRINTED) {
    const value = style.getPropertyValue(name);
    if (value) css += `${name}:${value};`;
  }
  out.setAttribute("style", css);
  out.removeAttribute("class");
  for (const child of src.childNodes) {
    if (child.nodeType !== 1) out.appendChild(child.cloneNode());
    else if (!(child as Element).classList.contains("flip-corner")) out.appendChild(inlined(child as Element));
  }
  return out;
};

const toCanvas = (w: number, h: number, scale: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  return canvas;
};

async function snapshot(face: HTMLElement, scale: number, fonts: PageFont[]): Promise<HTMLCanvasElement> {
  const w = face.offsetWidth;
  const h = face.offsetHeight;
  const canvas = toCanvas(w, h, scale);
  // drawn by the processor: on the graphics card every shade and letter in it is a paint program built with the page standing still
  const g = canvas.getContext("2d", { willReadFrequently: true })!;

  const img = face.querySelector("img");
  if (img) {
    // The cover: its artwork, and the spine's shade the CSS lays over it.
    await img.decode();
    g.scale(scale, scale);
    g.drawImage(img, 0, 0, w, h);
    const shade = g.createLinearGradient(0, 0, w * 0.07, 0);
    shade.addColorStop(0, "rgba(0,0,0,0.26)");
    shade.addColorStop(0.6, "rgba(0,0,0,0.05)");
    shade.addColorStop(1, "rgba(255,255,255,0.08)");
    g.fillStyle = shade;
    g.fillRect(0, 0, w * 0.07, h);
    return canvas;
  }

  const copy = inlined(face) as HTMLElement;
  copy.style.transform = "none";
  copy.style.position = "relative";
  copy.style.inset = "auto";
  copy.style.margin = "0";
  copy.style.visibility = "visible";
  copy.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  const xml = new XMLSerializer().serializeToString(copy);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${w} ${h}">` +
    `<style>${await embedFonts(fonts)}</style><foreignObject x="0" y="0" width="${w}" height="${h}">${xml}</foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** One leaf's paper: a mesh for each face on one bendable geometry, kept for the visit. */
type Sheet = { geo: THREE.PlaneGeometry; front: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>; back: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> };

type Flip = {
  leaf: HTMLElement;
  sheet: Sheet;
  from: number;
  to: number;
  dir: number;
  dur: number;
  start: number;
  z0: number;
  vanish: boolean;
  done: () => void;
};

export type TurnGL = ReturnType<typeof createTurnGL>;

/** `book` is the element the leaves are laid in, two pages wide; `faces` are its pages in reading order. */
export function createTurnGL(book: HTMLElement, faces: HTMLElement[], fonts: PageFont[] = BOOK_FONTS) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "absolute", zIndex: "90", pointerEvents: "none", display: "none" });
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  // a soft, diffuse shadow, as paper casts in room light (the reference's PCF one is hard-edged at this size)
  renderer.shadowMap.type = THREE.VSMShadowMap;

  // Lit so a flat page facing the camera comes out at exactly its own colour,
  // or the sheet flashes as it takes over from the DOM page and hands back:
  // white lights, ambient + key + fill summing to 1 there (physical units, hence the PI).
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 0.42 * Math.PI));
  const key = new THREE.DirectionalLight(0xffffff, (0.5 / 0.8376) * Math.PI);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 14;
  key.shadow.blurSamples = 16;
  key.shadow.bias = -0.0006;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xffffff, (0.08 / 0.588) * Math.PI);
  scene.add(fill);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0 }));
  floor.receiveShadow = true;
  floor.position.z = -1;
  scene.add(floor);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 10);
  book.appendChild(canvas);

  const textures = new Map<number, { tex: THREE.Texture; w: number }>();
  let flips: Flip[] = [];
  let raf = 0;
  let busy = false;
  let dead = false;
  let failed = 0;
  let W = 0;
  let H = 0;

  const fit = () => {
    const w = book.offsetWidth / 2;
    const h = book.offsetHeight;
    if (!w || !h) return false;
    if (w === W && h === H) return true;
    W = w;
    H = h;
    const px = Math.round(W * 0.14);
    const py = Math.round(H * 0.17);
    const cw = 2 * W + 2 * px;
    const ch = H + 2 * py;
    const D = DEPTH * W;
    Object.assign(canvas.style, { left: `${-px}px`, top: `${-py}px`, width: `${cw}px`, height: `${ch}px` });
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (cw * ch))));
    renderer.setSize(cw, ch, false);
    camera.fov = (2 * Math.atan(ch / 2 / D) * 180) / Math.PI;
    camera.aspect = cw / ch;
    camera.near = D - 1.6 * W;
    camera.far = D + W;
    camera.position.set(0, 0, D);
    camera.updateProjectionMatrix();
    key.position.set(-0.35 * 3 * W, 0.55 * 3 * W, 3 * W);
    fill.position.set(0.8 * 3 * W, -0.2 * 3 * W, 0.6 * 3 * W);
    const sc = key.shadow.camera;
    sc.left = -W * 1.15;
    sc.right = W * 1.15;
    sc.top = H * 0.75;
    sc.bottom = -H * 0.75;
    sc.near = 0.1 * W;
    sc.far = 8 * W;
    sc.updateProjectionMatrix();
    floor.scale.set(2 * W, H, 1);
    // a phone's page is ~170 px: half the shadow map is plenty, and half the GPU work
    if (!key.shadow.map) key.shadow.mapSize.setScalar(W < 260 ? 512 : 1024);
    return true;
  };

  const has = (n: number) => textures.get(n)?.w === faces[n]?.offsetWidth;

  /** Snapshot the faces the next turns will need, one at a time, nearest first. */
  const prepare = async (order: number[]) => {
    if (busy || dead || flips.length) return;
    const n = order.find((face) => face >= 0 && face < faces.length && !has(face));
    const face = n === undefined ? undefined : faces[n];
    if (n === undefined || !face) return;
    busy = true;
    try {
      const tex = new THREE.CanvasTexture(await snapshot(face, Math.min(2, window.devicePixelRatio || 1), fonts));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      if (n % 2 && n !== faces.length - 1) {
        // a paper back face is seen through the sheet: mirror it. Not the last
        // face (the outer back cover): it is an opaque printed board, like the
        // front cover (face 0), so a real back-cover image must read the right
        // way round, not be flipped as it turns.
        tex.wrapS = THREE.RepeatWrapping;
        tex.repeat.x = -1;
        tex.offset.x = 1;
      }
      // Upload now, while the book is still: the turn's first frame would pay
      // for it otherwise. This also throws if the browser tainted the canvas.
      renderer.initTexture(tex);
      textures.get(n)?.tex.dispose();
      textures.set(n, { tex, w: face.offsetWidth });
    } catch (error) {
      busy = false;
      // A browser that taints the canvas always will. Anything else, a font or a
      // cover that did not arrive, may be over in a second: giving up on the first
      // one left a whole visit without the bent sheet.
      if ((error as Error).name === "SecurityError" || ++failed > 2) dead = true;
      else setTimeout(() => void prepare(order), 1000 * failed);
      return;
    }
    busy = false;
    // one snapshot per idle moment, never several in one long task
    idle(() => void prepare(order));
  };

  /** Bend the sheet: the free edge trails the spine by up to 0.7 rad mid-turn, with a slight twist. */
  const bend = (geo: THREE.PlaneGeometry, th: number, dir: number, z0: number) => {
    const pos = geo.attributes.position!;
    const sn = Math.sin(th);
    const B = 0.7 * sn * dir;
    const tw = 0.1 * sn * dir;
    const step = W / C;
    let i = 0;
    for (let r = 0; r <= R; r++) {
      const v = 1 - (2 * r) / R;
      let x = 0;
      let z = z0;
      for (let c = 0; c <= C; c++) {
        if (c) {
          const a = th - (B - tw * v) * ((c - 0.5) / C);
          x += Math.cos(a) * step;
          z += Math.sin(a) * step;
        }
        pos.setXYZ(i++, x, (v * H) / 2, z);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };

  // ponytail: one sheet per leaf, kept for the visit and never disposed mid-visit:
  // disposing a turn's materials let three.js delete their shader program, and
  // the next turn stalled ~50 ms recompiling it. A blank map until a turn sets
  // the real one keeps the program the same throughout.
  const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  blank.needsUpdate = true;
  const sheets = new Map<number, Sheet>();
  const sheetOf = (i: number): Sheet => {
    const have = sheets.get(i);
    if (have) return have;
    const geo = new THREE.PlaneGeometry(1, 1, C, R);
    const paper = (side: THREE.Side) =>
      new THREE.MeshStandardMaterial({ map: blank, roughness: 0.84, metalness: 0, side, transparent: true, alphaTest: 0.02 });
    const front = new THREE.Mesh(geo, paper(THREE.FrontSide));
    const back = new THREE.Mesh(geo, paper(THREE.BackSide));
    front.castShadow = true;
    front.material.shadowSide = THREE.DoubleSide;
    front.frustumCulled = back.frustumCulled = false;
    const sheet = { geo, front, back };
    sheets.set(i, sheet);
    return sheet;
  };

  /** The sheet at the angle `th`; how much it lifts, and so how deep its shadow is, is what comes back. */
  const draw = (f: Flip, th: number) => {
    bend(f.sheet.geo, th, f.dir, f.z0);
    const seen = f.vanish ? vanishing(th / Math.PI) : 1;
    f.sheet.front.material.opacity = f.sheet.back.material.opacity = seen;
    return Math.sin(th) * seen;
  };

  const drop = (f: Flip) => {
    scene.remove(f.sheet.front, f.sheet.back);
    f.leaf.style.visibility = "";
    f.done();
  };

  const tick = (now: number) => {
    raf = 0;
    let lift = 0;
    flips = flips.filter((f) => {
      const p = Math.max(0, Math.min(1, (now - f.start) / f.dur));
      lift = Math.max(lift, draw(f, f.from + (f.to - f.from) * ease(p)));
      if (p < 1) return true;
      drop(f);
      return false;
    });
    (floor.material as THREE.ShadowMaterial).opacity = 0.42 * lift ** 0.7;
    renderer.render(scene, camera);
    if (flips.length) raf = requestAnimationFrame(tick);
    else canvas.style.display = "none";
  };

  // Compile the paper's shaders and the shadow's now, while the book rises in,
  // not on the first turn's first frame.
  if (fit()) {
    const sheet = sheetOf(0);
    bend(sheet.geo, Math.PI / 2, 1, 0.5);
    scene.add(sheet.front, sheet.back);
    renderer.render(scene, camera);
    scene.remove(sheet.front, sheet.back);
  }

  return {
    prepare,
    /**
     * Turn leaf `i` (faces 2i and 2i+1) over; `vanish`, and it is gone by the time
     * it lies. False when the textures are not ready: use the CSS turn.
     */
    turn(leaf: HTMLElement, i: number, flipped: boolean, dur: number, done: () => void, vanish = false) {
      const front = textures.get(2 * i);
      const back = textures.get(2 * i + 1);
      if (dead || !front || !back || !has(2 * i) || !has(2 * i + 1) || !fit()) return false;
      flips = flips.filter((f) => (f.leaf === leaf ? (drop(f), false) : true));
      const sheet = sheetOf(i);
      sheet.front.material.map = front.tex;
      sheet.back.material.map = back.tex;
      const f: Flip = {
        leaf,
        sheet,
        from: flipped ? 0 : Math.PI,
        to: flipped ? Math.PI : 0,
        dir: flipped ? 1 : -1,
        dur,
        start: performance.now(),
        z0: 0.5 + flips.length * 0.4,
        vanish,
        done,
      };
      scene.add(sheet.front, sheet.back);
      flips.push(f);
      draw(f, f.from);
      canvas.style.display = "block";
      renderer.render(scene, camera);
      leaf.style.visibility = "hidden";
      if (!raf) raf = requestAnimationFrame(tick);
      return true;
    },
    dispose() {
      dead = true; // a snapshot still in flight stops at its next step
      cancelAnimationFrame(raf);
      flips.forEach(drop);
      flips = [];
      textures.forEach(({ tex }) => tex.dispose());
      textures.clear();
      sheets.forEach(({ geo, front, back }) => (geo.dispose(), front.material.dispose(), back.material.dispose()));
      blank.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
