import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshMatcapMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getMatcap, createContactShadow } from "./workstation/materials";
import { raycast } from "../utils/raycast";
import { lerp } from "../../utils/math";
import { cv } from "../../features/cv/state";
import { cvHeader } from "../../content/cv";

import type { Material, Texture } from "three";
import type { ClickableBox3 } from "../types";

/**
 * ─── THE CV ON THE DESK ───────────────────────────────────────────────────
 *
 * A book lying on the desk, with his CV's title on its cover. Click it and the
 * CV opens (`features/cv/components/CvFolder.vue`).
 *
 * ── IT IS ONE OF THE THINGS ON THE DESK ───────────────────────────────────
 *
 * It was a sealed envelope, then a pile of printed pages, then for a day the
 * bright blue folder it opens into, with CV across it in chrome. That one shouted
 * "see, this is my resume" over the room (owner, 2026-12-20). So: a slate cloth
 * cover from the same quiet family as the books on the shelf, lettered the way a
 * book is, and nothing on it that glows. Saying that it can be opened is the
 * label's job ("See my CV", `components/SceneLabel.vue`), not the prop's.
 *
 * ── ONE BUILDER, TWO DESKS ────────────────────────────────────────────────
 *
 * There are two of these and they are the same book: one on the hero room's
 * desk, so a visitor who never scrolls past the first screen can still find the
 * CV, and one on the Experience workstation. They are never both on screen,
 * `hero` and `experience` are mutually exclusive scene weights.
 *
 * ── WHY IT IS A PROP AND NOT A BUTTON ─────────────────────────────────────
 *
 * The scenes are places you look around, not HUDs. So this is discovered the
 * way the orchid and the painting are, same `raycast.boxesToCheck` list, same
 * restraint on hover. It is deliberately NOT a `Clickable` /
 * `data-cursor="arrow"` element: that is the orange project arrow, and the
 * orange arrow means "this opens a case study".
 */

export type CvDocumentOptions = {
  /** Where it lies, in the parent group's own space. */
  position: [number, number, number];
  /**
   * Who it faces: at 0 the bottom edge is toward +Z, and a camera over there
   * reads the cover the right way up.
   */
  yaw: number;
  /**
   * Whether the scene this belongs to is on screen. The hit box is collapsed
   * and the prop hidden whenever it is false, an empty Box3 never intersects
   * a ray, which is how a prop stops being clickable once its scene has
   * scrolled away.
   */
  isOnStage: () => boolean;
  /**
   * A multiply-blended pool under it. The Experience office has none of its
   * own so it needs one; the hero room is fully baked and already has contact
   * shadows painted into its atlas, so a second one there reads as a smudge.
   */
  shadow?: boolean;
  /**
   * Draw order. Both scenes sort against a `depthTest: false` composite, so
   * this is not optional, see the note next to the contact shadow below.
   */
  renderOrder?: number;
};

/** In the reader's own frame: x to the right, the top of the book toward -z. About A4. */
const WIDTH = 0.5;
const DEPTH = 0.7;
const BOARD = 0.01;
const BLOCK = 0.036;
/** How far the boards stand proud of the pages. */
const INSET = 0.014;

const CLOTH = new Color(0x7d8aa1);
const CLOTH_LIT = new Color(0x929fb6);

/** The lettering, cream on nothing: the cloth is the book's own. Built once and shared. */
let lettering: Texture | null = null;

const TEXTURE_W = 512;
const TEXTURE_H = Math.round((TEXTURE_W * DEPTH) / WIDTH);

const drawLettering = (ctx: CanvasRenderingContext2D) => {
  ctx.clearRect(0, 0, TEXTURE_W, TEXTURE_H);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = ctx.strokeStyle = "#efe9dd";

  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 3;
  ctx.strokeRect(30, 30, TEXTURE_W - 60, TEXTURE_H - 60);

  ctx.globalAlpha = 1;
  ctx.font = "700 78px Urbanist, system-ui, sans-serif";
  ctx.fillText("Curriculum", 60, 158);
  ctx.fillText("Vitae", 60, 242);
  ctx.fillRect(63, 282, 80, 6);

  ctx.font = "700 38px Urbanist, system-ui, sans-serif";
  ctx.fillText(cvHeader.name, 62, TEXTURE_H - 112);
  ctx.globalAlpha = 0.8;
  ctx.font = "400 31px Urbanist, system-ui, sans-serif";
  ctx.fillText(cvHeader.role, 62, TEXTURE_H - 68);
  ctx.globalAlpha = 1;
};

const getLettering = () => {
  if (lettering) return lettering;
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_W;
  canvas.height = TEXTURE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  drawLettering(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  // and again in the real face, if it was not in yet
  Promise.all(["400", "700"].map((weight) => document.fonts.load(`${weight} 32px Urbanist`))).then(
    () => {
      drawLettering(ctx);
      texture.needsUpdate = true;
    },
    () => {},
  );
  return (lettering = texture);
};

export type CvDocument = {
  init: () => void;
  destroy: () => void;
  tick: (delta: number) => void;
  group: Group;
  setOpacity: (value: number) => void;
};

/** The book on stage, as its label needs it: where it is, and a way to light it. */
const instances: { isOnStage: () => boolean; bounds: Box3 }[] = [];
let hinted = false;

export const cvBook = {
  /** Its world box; empty while it is faded out, null while neither desk is on stage. */
  bounds: () => instances.find((item) => item.isOnStage())?.bounds ?? null,
  hint: (on: boolean) => {
    hinted = on;
  },
};

export const createCvDocument = (options: CvDocumentOptions): CvDocument => {
  const order = options.renderOrder ?? 12.6;

  const group = new Group();
  /** Everything above the desk, so hover lifts the prop as one piece. */
  const body = new Group();

  let disposables: (BufferGeometry | Material | Texture)[] = [];
  /** Every material the prop owns, so a scene fade can be applied to it. */
  let materials: Material[] = [];
  /** The ones built with `depthWrite` on (not the lettering or the multiply shadow), see the fade in `tick`. */
  let depthWriters: Material[] = [];
  let cloth: MeshMatcapMaterial | null = null;

  const box = new Box3() as ClickableBox3;
  const bounds = new Box3();
  const boxCentre = new Vector3();
  const boxSize = new Vector3();
  const entry = { isOnStage: options.isOnStage, bounds };

  /** Eased toward 1 while the pointer is over it, or over its label. */
  let hover = 0;
  /** The scene's own reveal, mirrored here, see `setOpacity`. */
  let opacity = 1;

  const build = () => {
    const add = (geometry: BufferGeometry, material: Material, at: number) => {
      const mesh = new Mesh(geometry, material);
      mesh.renderOrder = order + at * 0.01;
      mesh.frustumCulled = false;
      body.add(mesh);
      materials.push(material);
      disposables.push(geometry, material);
    };
    /** A flat box, `y` being its underside. */
    const slab = (w: number, h: number, d: number, x: number, y: number) =>
      new BoxGeometry(w, h, d).translate(x, y + h / 2, 0);

    add(
      slab(WIDTH - BOARD - INSET, BLOCK, DEPTH - INSET * 2, (BOARD - INSET) / 2, BOARD),
      new MeshMatcapMaterial({ matcap: getMatcap("matte"), color: 0xf3efe6, transparent: true }),
      0,
    );
    cloth = new MeshMatcapMaterial({ matcap: getMatcap("matte"), color: CLOTH.getHex(), transparent: true });
    const thickness = BLOCK + BOARD * 2;
    const boards = [
      slab(WIDTH, BOARD, DEPTH, 0, 0),
      slab(WIDTH, BOARD, DEPTH, 0, BOARD + BLOCK),
      slab(BOARD, thickness, DEPTH, (BOARD - WIDTH) / 2, 0),
    ];
    add(mergeGeometries(boards), cloth, 1);
    boards.forEach((board) => board.dispose());
    add(
      new PlaneGeometry(WIDTH, DEPTH).rotateX(-Math.PI / 2).translate(0, thickness + 0.0015, 0),
      new MeshBasicMaterial({ map: getLettering(), transparent: true, toneMapped: false, depthWrite: false }),
      2,
    );
    group.add(body);

    // ── the thing that stops it hovering above the desk. It draws at 12.5,
    // ahead of every part above, so a multiply blend can only ever darken the
    // surface it is cast on, never the book standing in it.
    if (options.shadow) {
      const shadow = createContactShadow(WIDTH * 1.55, DEPTH * 1.4, 0.015, 0.003, 0.02, 0.42);
      if (shadow) {
        group.add(shadow.mesh);
        materials.push(shadow.mesh.material as Material);
        disposables.push(...shadow.disposables);
      }
    }

    group.position.set(options.position[0], options.position[1], options.position[2]);
    group.rotation.y = options.yaw;
    depthWriters = materials.filter((material) => material.depthWrite);
  };

  const init = () => {
    if (group.children.length) return;
    build();

    // An off-screen box is collapsed and cannot be hit either (see `tick`),
    // but the guard is cheap and the failure mode, the CV opening from
    // halfway down the site, is bad.
    box.onClick = () => {
      if (options.isOnStage()) cv.open();
    };
    box.hoverSound = "hover";
    // Cyan, not the default dark ring: the Experience stage is deep blue and a
    // dark ring on it is invisible. Same call the certificate cards make, and
    // it keeps the prop inside the site's blue interactive language rather
    // than borrowing the orange project arrow.
    box.cursor = "circle-cyan";
    raycast.boxesToCheck.push(box);
    instances.push(entry);
  };

  /** Mirrors a scene's own fade onto this prop's materials. */
  const setOpacity = (value: number) => {
    opacity = value;
  };

  const tick = (delta: number) => {
    const visible = options.isOnStage();
    group.visible = visible;

    // Nor while the office has faded out round it: an invisible book is not
    // something to click, or to hang a label on.
    if (!visible || opacity < 0.9) {
      box.makeEmpty();
      bounds.makeEmpty();
    } else {
      // The parent group is re-posed every frame in both scenes, so the hit box
      // is measured from the live world matrix rather than cached.
      group.updateWorldMatrix(true, true);
      bounds.setFromObject(body);
      box.copy(bounds);

      /**
       * ── THE HIT BOX IS A VOLUME, NOT THE PROP ─────────────────────────────
       *
       * A book lying flat is a few centimetres thick, and both cameras look
       * along the desk, so its true bounds project to a thin strip. Two things
       * went wrong with that: it is too small to find, and the hover lift moved
       * the box by more than the strip was tall, the pointer fell out of it, the
       * lift reversed, and the hover flickered at several hertz.
       *
       * So the box is grown mostly UPWARD: a shallow column standing on the desk
       * where the document is. The lift is then a rounding error inside it.
       *
       * Height is the knob, and it is a trade rather than a free win, a box seen
       * from an elevated camera projects WIDER as it gets taller, and 0.55 of
       * extra height reached across the Experience monitor, so a pointer on the
       * screen bezel got the pointer cursor.
       */
      box.getCenter(boxCentre);
      box.getSize(boxSize);
      boxCentre.y += 0.14;
      boxSize.x += 0.08;
      boxSize.y += 0.3;
      boxSize.z += 0.08;
      box.setFromCenterAndSize(boxCentre, boxSize);
    }
    if (!visible) return;

    const goal = hinted || raycast.getHoveringBox() === box ? 1 : 0;
    hover = Math.abs(hover - goal) < 0.002 ? goal : lerp(hover, goal, 0.16 * delta);

    // Hover: two millimetres of lift, two per cent of scale and a little more
    // light on the cloth. Enough to answer "is this clickable" from the corner of
    // the eye, not enough to pull the shot off the avatar.
    body.position.y = hover * 0.022;
    body.scale.setScalar(1 + hover * 0.022);
    cloth?.color.lerpColors(CLOTH, CLOTH_LIT, hover);

    for (const material of materials) material.opacity = opacity;
    /**
     * Depth only once it is nearly solid, the rule the rest of the office
     * follows (workstation/index.ts). Faded out, the prop kept writing depth:
     * invisible, but drawn before the hologram, so on the Experience close it
     * cut a dark paper-shaped hole through his legs (owner, 2026-12-18).
     */
    for (const material of depthWriters) material.depthWrite = opacity > 0.9;
  };

  const destroy = () => {
    const index = raycast.boxesToCheck.indexOf(box);
    if (index !== -1) raycast.boxesToCheck.splice(index, 1);
    const at = instances.indexOf(entry);
    if (at !== -1) instances.splice(at, 1);
    hover = 0;
    disposables.forEach((item) => item.dispose());
    disposables = [];
    materials = [];
    depthWriters = [];
    cloth = null;
    body.clear();
    group.clear();
  };

  return { init, destroy, tick, group, setOpacity };
};

/** The shared lettering; each book disposes only what it built. */
export const disposeCvDocumentAssets = () => {
  lettering?.dispose();
  lettering = null;
};
