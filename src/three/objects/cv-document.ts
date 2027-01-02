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
  Raycaster,
  SRGBColorSpace,
  Vector3,
} from "three";
import { getMatcap, createContactShadow } from "./workstation/materials";
import { raycast } from "../utils/raycast";
import { camera } from "../core/camera";
import { lerp } from "../../utils/math";
import { cv } from "../../features/cv/state";
import { cvHeader, cvSections } from "../../content/cv";

import type { Material, Texture } from "three";
import type { ClickableBox3 } from "../types";

/**
 * ─── THE CV ON THE DESK ───────────────────────────────────────────────────
 *
 * The CV, printed: a short stack of paper with it on top, lying where a printout
 * lands when you put it down. Click it and the CV opens
 * (`features/cv/components/CvFolder.vue`).
 *
 * ── A SHEET OF PAPER, AND NOTHING LOUDER ──────────────────────────────────
 *
 * It has been a sealed envelope (nobody could tell what was in it), these
 * printed pages (2026-09-08), the bright blue folder it opens into ("see, this is
 * my resume", too loud for the room) and a quiet slate book. The owner had the
 * paper back (2026-12-20): a CV on a desk is a page, and you can see that it is
 * one. Saying that it can be opened is the label's job where there is one
 * (`components/SceneLabel.vue`), not the prop's.
 *
 * ── ONE BUILDER, TWO DESKS ────────────────────────────────────────────────
 *
 * There are two of these and they are the same document: one on the hero room's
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
  /** What can stand between it and the camera: its label hides while this does. */
  screenedBy?: () => Mesh | null;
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

/** In the reader's own frame: x to the right, the top of the page toward -z. A4 proportions (1 : 1.414). */
const WIDTH = 0.48;
const DEPTH = 0.68;
/** A few sheets, enough for an edge you can see from either camera. */
const CARD = 0.012;
const UNDER_SHEET = 0.007;

const PAPER = new Color(0xf4f6f9);
const PAPER_LIT = new Color(0xffffff);

/** The printed side, built once and shared: both documents show the same sheet. */
let print: Texture | null = null;

const TEXTURE_W = 512;
const PAGE_H = 724;

const wrap = (ctx: CanvasRenderingContext2D, text: string, width: number): string[] => {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
};

/**
 * THE CV, typeset from the same `content/cv.ts` the readable pages use, not a
 * picture of one: from either desk camera it reads as a document with a name, a
 * role line and headed sections, which is exactly the "yes, that is a CV" the
 * prop exists for.
 */
const drawPage = (ctx: CanvasRenderingContext2D) => {
  const font = "Urbanist, system-ui, sans-serif";
  ctx.fillStyle = "#f4f6f9";
  ctx.fillRect(0, 0, TEXTURE_W, PAGE_H);

  const left = 40;
  const width = TEXTURE_W - 80;
  const bottom = PAGE_H - 30;
  let y = 62;
  ctx.textBaseline = "alphabetic";

  // Oversized for a real CV (a printed name is ~4% of the page width, this is
  // ~9%), because the name is the one line that has to survive the distance.
  ctx.fillStyle = "#1d2b3a";
  ctx.font = `800 44px ${font}`;
  ctx.fillText(cvHeader.name, left, y + 8);
  y += 40;
  ctx.fillStyle = "#5b6b7a";
  ctx.font = `600 18px ${font}`;
  ctx.fillText(cvHeader.role, left, y);
  y += 22;
  ctx.fillStyle = "#7d8b99";
  ctx.font = `400 12px ${font}`;
  ctx.fillText(`${cvHeader.email}   ${cvHeader.address}`, left, y);
  y += 14;
  // The one cyan note on the sheet, the site's interactive colour.
  ctx.fillStyle = "#34bfff";
  ctx.fillRect(left, y, width, 4);
  y += 26;

  for (const section of cvSections) {
    if (y > bottom - 34) break;
    ctx.fillStyle = "#2b3a49";
    ctx.font = `800 13px ${font}`;
    ctx.fillText(section.label.toUpperCase(), left, y);
    y += 16;
    for (const entry of section.entries) {
      if (y > bottom - 18) break;
      ctx.fillStyle = "#1d2b3a";
      ctx.font = `700 12px ${font}`;
      ctx.fillText(entry.title, left, y);
      y += 14;
      if (entry.subtitle) {
        ctx.fillStyle = "#7d8b99";
        ctx.font = `400 11px ${font}`;
        ctx.fillText(entry.subtitle, left, y);
        y += 13;
      }
      ctx.fillStyle = "#3c4652";
      ctx.font = `400 10.5px ${font}`;
      for (const bullet of [...(entry.scores ?? []), ...(entry.bullets ?? [])]) {
        for (const line of wrap(ctx, bullet, width - 14)) {
          if (y > bottom) break;
          ctx.fillText(`• ${line}`, left + 4, y);
          y += 12.5;
        }
      }
      y += 6;
    }
    y += 10;
  }
};

const getPrint = () => {
  if (print) return print;
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  drawPage(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  // and again in the real face, if it was not in yet
  Promise.all(["400", "700"].map((weight) => document.fonts.load(`${weight} 32px Urbanist`))).then(
    () => {
      drawPage(ctx);
      texture.needsUpdate = true;
    },
    () => {},
  );
  return (print = texture);
};

export type CvDocument = {
  init: () => void;
  destroy: () => void;
  tick: (delta: number) => void;
  group: Group;
  setOpacity: (value: number) => void;
};

/** The CV on stage, as its label needs it: where it is, and a way to light it. */
const instances: { isOnStage: () => boolean; bounds: Box3 }[] = [];
let hinted = false;

const sight = new Raycaster();
const from = new Vector3();
const toward = new Vector3();

/** Most of it is behind `mesh`: of its middle and the four points round it, fewer than two show. */
const isScreened = (bounds: Box3, mesh: Mesh) => {
  camera.instance.getWorldPosition(from);
  let seen = 0;
  for (const [x, z] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
    toward.set(
      bounds.min.x + (bounds.max.x - bounds.min.x) * x,
      bounds.max.y,
      bounds.min.z + (bounds.max.z - bounds.min.z) * z,
    );
    sight.far = toward.sub(from).length();
    sight.set(from, toward.normalize());
    if (!sight.intersectObject(mesh, false).length) seen++;
  }
  return seen < 2;
};

export const cvOnDesk = {
  /** Its world box; empty while it is faded out or out of sight, null while neither desk is on stage. */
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
  /** The ones built with `depthWrite` on (not the multiply shadow), see the fade in `tick`. */
  let depthWriters: Material[] = [];
  let paper: MeshMatcapMaterial | null = null;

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
    const own = <T extends Material>(material: T): T => {
      materials.push(material);
      disposables.push(material);
      return material;
    };
    let drawn = 0;
    const add = (geometry: BufferGeometry, material: Material) => {
      const mesh = new Mesh(geometry, material);
      mesh.renderOrder = order + drawn++ * 0.01;
      mesh.frustumCulled = false;
      body.add(mesh);
      disposables.push(geometry);
    };

    const sheet = own(new MeshMatcapMaterial({ matcap: getMatcap("matte"), color: PAPER.getHex(), transparent: true }));
    paper = sheet;
    // Two sheets under the top one, each a few degrees off square and a little
    // offset: a printout put down on a desk is never a single aligned page.
    const under = [
      { yaw: -0.05, x: -0.012, z: 0.006 },
      { yaw: 0.035, x: 0.008, z: -0.01 },
    ];
    under.forEach(({ yaw, x, z }, i) => {
      add(new BoxGeometry(WIDTH, UNDER_SHEET, DEPTH).rotateY(yaw).translate(x, UNDER_SHEET * (i + 0.5), z), sheet);
    });
    // The CV itself: a thin box for its edge, and a plane a hair above it for the
    // print. A box's one material would wrap the CV round every face.
    const top = UNDER_SHEET * under.length;
    add(new BoxGeometry(WIDTH, CARD, DEPTH).translate(0, top + CARD / 2, 0), sheet);
    add(
      new PlaneGeometry(WIDTH * 0.985, DEPTH * 0.985).rotateX(-Math.PI / 2).translate(0, top + CARD + 0.0015, 0),
      own(new MeshBasicMaterial({ map: getPrint(), transparent: true, toneMapped: false })),
    );
    // A page marker on its top edge, the one bright note: the site's interactive
    // language is cyan, so anyone who has clicked the orchid knows this colour.
    add(
      new BoxGeometry(0.075, CARD + 0.008, 0.028).translate(WIDTH * 0.3, top + (CARD + 0.008) / 2 - 0.002, -DEPTH / 2 + 0.006),
      own(new MeshBasicMaterial({ color: 0x34bfff, transparent: true, toneMapped: false })),
    );
    group.add(body);

    // ── the thing that stops it hovering above the desk. It draws at 12.5,
    // ahead of every part above, so a multiply blend can only ever darken the
    // surface it is cast on, never the paper lying in it.
    if (options.shadow) {
      const shadow = createContactShadow(WIDTH * 1.5, DEPTH * 1.35, 0.015, 0.003, 0.02, 0.34);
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

    // Nor while the office has faded out round it: an invisible page is not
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
       * A sheet lying flat is a few centimetres thick, and both cameras look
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

      const screen = options.screenedBy?.();
      if (screen && isScreened(bounds, screen)) bounds.makeEmpty();
    }
    if (!visible) return;

    const goal = hinted || raycast.getHoveringBox() === box ? 1 : 0;
    hover = Math.abs(hover - goal) < 0.002 ? goal : lerp(hover, goal, 0.16 * delta);

    // Hover: two millimetres of lift, two per cent of scale, and the paper
    // warming toward white. Enough to answer "is this clickable" from the corner of
    // the eye, not enough to pull the shot off the avatar.
    body.position.y = hover * 0.022;
    body.scale.setScalar(1 + hover * 0.022);
    paper?.color.lerpColors(PAPER, PAPER_LIT, hover);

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
    paper = null;
    body.clear();
    group.clear();
  };

  return { init, destroy, tick, group, setOpacity };
};

/** The shared print; each document disposes only what it built. */
export const disposeCvDocumentAssets = () => {
  print?.dispose();
  print = null;
};
