import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshMatcapMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from "three";
import gsap from "gsap";
import { getMatcap, createContactShadow } from "./workstation/materials";
import { raycast } from "../utils/raycast";
import { lerp } from "../../utils/math";
import { cv, cvStage } from "../../features/cv/state";
import { cvHeader, cvSections } from "../../content/cv";

import type { Material, MeshBasicMaterialParameters, Texture } from "three";
import type { ClickableBox3 } from "../types";

/**
 * ─── THE CV ON THE DESK ───────────────────────────────────────────────────
 *
 * The blue folder the CV comes in, lying where you would put one down: pages
 * showing past its edges, an orange binder clip on the side, "CV" on the cover.
 * Click it and the clip comes off, the cover swings open and the CV inside tips
 * up to face you; a small prompt then offers the readable copy, which opens as
 * the same folder on the whole screen (`features/cv/components/CvFolder.vue`).
 *
 * ── WHY A FOLDER ──────────────────────────────────────────────────────────
 *
 * It was a sealed envelope, and nobody could tell what was in it; then a pile
 * of printed pages (2026-09-08), because a visitor should look at the desk and
 * see that it is a CV, not deduce it. The folder (owner, 2026-12-20) keeps that
 * rule, it says CV in letters a third of its size, and makes the prop the same
 * object as the one it opens into.
 *
 * ── ONE BUILDER, TWO DESKS ────────────────────────────────────────────────
 *
 * There are two of these and they are the same object: one on the hero room's
 * desk, so a visitor who never scrolls past the first screen can still find the
 * CV, and one on the Experience workstation. They are never both on screen,
 * `hero` and `experience` are mutually exclusive scene weights, so
 * `setCvDocumentsOpen` plays the move on both and whichever the visitor is
 * looking at is the one they see.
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

/**
 * All of it is in the reader's own frame: x to the right, the top of the page
 * toward -z, the reader at +z. A page is A4 (1 : 1.414), the folder a little
 * larger all round, and its area is what both measured desk positions clear.
 */
const PAGE_W = 0.48;
const PAGE_D = 0.68;
const FOLDER_W = 0.54;
const FOLDER_D = 0.74;
const SPINE_W = 0.04;
const COVER_W = FOLDER_W - SPINE_W;
const BOARD = 0.008;
const SHEET = 0.006;
/** The stack inside: two blank sheets, each a few degrees off square so they show past the cover, then the CV. */
const BLANKS = [
  { x: 0.03, z: -0.052, yaw: 0.034 },
  { x: 0.062, z: 0.006, yaw: -0.022 },
];
const CV_Y = BOARD + SHEET * BLANKS.length;
const COVER_Y = CV_Y + SHEET + 0.002;

/** Past upright, so it leans away from the page, and short of flat: what is beside it on both desks stays clear. */
const COVER_OPEN = 1.95;
/**
 * How far the CV tips up, off the desk. Not upright: a sheet standing to
 * attention reads as a sign. Around 55 degrees is a page held up to be read.
 */
const TILT = 0.95;
const LIFT = 0.03;
/** The clip, shut on the edge of the folder and then put down beside it. */
const CLIP_ON = new Vector3(FOLDER_W / 2 - 0.01, 0.03, -0.063);
const CLIP_OFF = new Vector3(FOLDER_W / 2 + 0.19, 0.025, 0.16);

const TEXTURE_W = 512;

/** A canvas as a texture, drawn now and again once its fonts are in. */
const canvasTexture = (height: number, fonts: string[], draw: (ctx: CanvasRenderingContext2D) => void) => {
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_W;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  draw(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  Promise.all(fonts.map((font) => document.fonts.load(font))).then(
    () => {
      draw(ctx);
      texture.needsUpdate = true;
    },
    () => {},
  );
  return texture;
};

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
 * The page inside. THE CV, typeset from the same `content/cv.ts` the readable
 * panel uses, not a picture of one: from either desk camera it reads as a
 * document with a name, a role line and headed sections. The legible copy is
 * still the panel.
 */
const PAGE_H = 724;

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
      for (const bullet of entry.bullets ?? []) {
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

/**
 * The cover, in the colours of the folder on the screen (`CvFolder.vue`). Its
 * lettering is set far larger than there: the hero camera sees the whole prop
 * about a hundred pixels wide, and "CV" is the word that has to survive that.
 */
const COVER_H = Math.round((TEXTURE_W * FOLDER_D) / COVER_W);

const drawCover = (ctx: CanvasRenderingContext2D) => {
  const gradient = (x1: number, y1: number, stops: [number, string][]) => {
    const fill = ctx.createLinearGradient(0, 0, x1, y1);
    for (const [at, color] of stops) fill.addColorStop(at, color);
    return fill;
  };
  const cover = (fill: CanvasGradient) => {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, TEXTURE_W, COVER_H);
  };

  // the plastic: lit along its edges, deep in the middle
  cover(
    gradient(0, COVER_H, [
      [0, "#4aaee8"],
      [0.2, "#0c4fa6"],
      [0.56, "#022a7c"],
      [0.8, "#0a4797"],
      [1, "#38a5e4"],
    ]),
  );
  cover(
    gradient(TEXTURE_W, 0, [
      [0, "rgba(52, 191, 255, 0.5)"],
      [0.1, "rgba(52, 191, 255, 0)"],
      [0.9, "rgba(52, 191, 255, 0)"],
      [1, "rgba(52, 191, 255, 0.45)"],
    ]),
  );
  const sheen = ctx.createRadialGradient(230, 250, 0, 230, 250, 320);
  sheen.addColorStop(0, "rgba(160, 222, 255, 0.28)");
  sheen.addColorStop(1, "rgba(160, 222, 255, 0)");
  cover(sheen);
  ctx.strokeStyle = "rgba(140, 220, 255, 0.9)";
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, TEXTURE_W - 8, COVER_H - 8);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 44px ProFontWindows, monospace`;
  ctx.fillText("CURRICULUM VITAE", 52, 256);
  ctx.fillStyle = "#e1f5ff";
  ctx.font = `700 30px ProFontWindows, monospace`;
  ctx.fillText(cvHeader.name.toUpperCase(), 52, 310);
  ctx.fillText(cvHeader.role.toUpperCase(), 52, 350);

  // the chrome letters
  ctx.save();
  ctx.translate(0, COVER_H - 250);
  ctx.textAlign = "right";
  ctx.font = `900 250px Urbanist, system-ui, sans-serif`;
  ctx.lineJoin = "round";
  ctx.lineWidth = 20;
  ctx.shadowColor = "rgba(0, 12, 50, 0.6)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  ctx.strokeStyle = gradient(0, 200, [
    [0, "#ffffff"],
    [0.42, "#9fd2ec"],
    [0.56, "#ffffff"],
    [1, "#62cbff"],
  ]);
  ctx.strokeText("CV", TEXTURE_W - 42, 190);
  ctx.restore();

  // the paperclip, over the top edge
  ctx.save();
  ctx.translate(46, -12);
  ctx.scale(1.7, 1.7);
  ctx.lineWidth = 2.8;
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(0, 12, 50, 0.6)";
  ctx.shadowBlur = 5;
  ctx.strokeStyle = "#eef8ff";
  ctx.stroke(new Path2D("M9 26V72a4.5 4.5 0 0 0 9 0V12a8 8 0 0 0-16 0V80a10 10 0 0 0 20 0V30"));
  ctx.restore();
};

/** Built once and shared: both folders are the same folder. */
let textures: { page: Texture | null; cover: Texture | null } | null = null;

const getTextures = () =>
  (textures ??= {
    page: canvasTexture(PAGE_H, ["700 44px Urbanist"], drawPage),
    cover: canvasTexture(COVER_H, ["700 44px ProFontWindows", "900 200px Urbanist"], drawCover),
  });

/**
 * Written out rather than inferred with `ReturnType<typeof createCvDocument>`:
 * the factory pushes itself into `instances`, so inferring the type from the
 * factory that references the list that is typed by the inference is a cycle
 * TypeScript refuses.
 */
export type CvDocument = {
  init: () => void;
  destroy: () => void;
  tick: (delta: number) => void;
  group: Group;
  setOpen: (value: number, duration: number) => void;
  setOpacity: (value: number) => void;
  /** Whether this one's scene is on screen. See the dismiss rule in `tick`. */
  isOnStage: () => boolean;
};

/** Every instance built, so the CV panel can open them without knowing which. */
const instances: CvDocument[] = [];

export const createCvDocument = (options: CvDocumentOptions): CvDocument => {
  const order = options.renderOrder ?? 12.6;

  const group = new Group();
  /** Everything above the desk, so hover lifts the prop as one piece. */
  const body = new Group();
  /** The folder without its clip: what the pointer has to hit. */
  const folder = new Group();
  /** The loose sheets and the CV, so hover can draw them out of the top together. */
  const pages = new Group();
  /** Hinged along its bottom edge; rotating it tips the CV up at the reader. */
  const page = new Group();
  /** Hinged along the spine. */
  const cover = new Group();
  const clip = new Group();

  let disposables: (BufferGeometry | Material | Texture)[] = [];
  /** Every material the prop owns, so a scene fade can be applied to it. */
  let materials: Material[] = [];
  /** The ones built with `depthWrite` on (not the multiply shadows), see the fade in `tick`. */
  let depthWriters: Material[] = [];
  let coverMaterial: MeshBasicMaterial | null = null;
  /** Kept out of `materials` so the tilt's own reveal can drive it. */
  let leanShadow: MeshBasicMaterial | null = null;

  const box = new Box3() as ClickableBox3;
  const boxCentre = new Vector3();
  const boxSize = new Vector3();

  /** Eased toward 1 while the pointer is over it. */
  let hover = 0;
  /** 0 shut, 1 open with the CV tipped up. Driven by `setOpen`, not hover. */
  const open = { value: 0 };
  /** The scene's own reveal, mirrored here, see `setOpacity`. */
  let opacity = 1;

  const build = () => {
    const own = <T extends Material>(material: T): T => {
      material.transparent = true;
      materials.push(material);
      disposables.push(material);
      return material;
    };
    const solid = (kind: "matte" | "plastic" | "metal", color: number) =>
      own(new MeshMatcapMaterial({ matcap: getMatcap(kind), color }));
    /** Unlit, so it keeps its colour at any angle: the two prints, and the cover that swings away from the light. */
    const flat = (params: MeshBasicMaterialParameters) =>
      own(new MeshBasicMaterial({ ...params, toneMapped: false }));

    let drawn = 0;
    const add = (parent: Group, geometry: BufferGeometry, material: Material) => {
      const mesh = new Mesh(geometry, material);
      mesh.renderOrder = order + drawn++ * 0.01;
      mesh.frustumCulled = false;
      parent.add(mesh);
      disposables.push(geometry);
    };
    /** A flat box, `y` being its underside. */
    const slab = (w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0) =>
      new BoxGeometry(w, h, d).rotateY(yaw).translate(x, y + h / 2, z);
    const print = (w: number, d: number) => new PlaneGeometry(w, d).rotateX(-Math.PI / 2);

    const plastic = solid("plastic", 0x2f9be6);
    const paper = solid("matte", 0xf4f6f9);

    add(folder, slab(FOLDER_W, BOARD, FOLDER_D, 0, 0, 0), plastic);
    add(
      folder,
      slab(SPINE_W, COVER_Y + BOARD, FOLDER_D, (SPINE_W - FOLDER_W) / 2, 0, 0),
      solid("plastic", 0xd6f0ff),
    );

    BLANKS.forEach((sheet, i) => {
      add(pages, slab(0.5, SHEET * 0.8, 0.7, sheet.x, BOARD + i * SHEET, sheet.z, sheet.yaw), paper);
    });

    // A thin box for the sheet's edge and back, and a plane a hair above it for
    // the print: a box's one material would wrap the CV round every face.
    page.position.set(SPINE_W / 2, CV_Y, PAGE_D / 2);
    add(page, slab(PAGE_W, SHEET * 0.8, PAGE_D, 0, 0, -PAGE_D / 2), paper);
    add(page, print(PAGE_W, PAGE_D).translate(0, SHEET * 0.8 + 0.0015, -PAGE_D / 2), flat({ map: getTextures().page }));
    pages.add(page);

    cover.position.set(SPINE_W - FOLDER_W / 2, COVER_Y, 0);
    add(cover, slab(COVER_W, BOARD, FOLDER_D, COVER_W / 2, 0, 0), flat({ color: 0x1763bd }));
    coverMaterial = flat({ map: getTextures().cover });
    add(cover, print(COVER_W, FOLDER_D).translate(COVER_W / 2, BOARD + 0.0015, 0), coverMaterial);

    folder.add(pages, cover);

    // ── the binder clip: the folder's one orange note, and where the eye lands
    add(clip, new BoxGeometry(0.07, 0.05, 0.13), solid("matte", 0xff9420));
    const wire = [
      [-0.02, -0.046],
      [-0.08, -0.022],
      [-0.13, -0.025],
      [-0.162, 0],
      [-0.13, 0.025],
      [-0.08, 0.022],
      [-0.02, 0.046],
    ].map(([x, z]) => new Vector3(x, 0.022, z));
    add(clip, new TubeGeometry(new CatmullRomCurve3(wire), 28, 0.006, 5), solid("metal", 0xf2fbff));

    body.add(folder, clip);
    group.add(body);

    /**
     * A second pool, under where the page leans once lifted. Without it the one
     * thing on the desk standing UP was the only thing not casting anything.
     * Its opacity follows the tilt.
     */
    if (options.shadow) {
      const lean = createContactShadow(FOLDER_W * 1.5, FOLDER_D * 1.25, 0, 0.0035, -0.06, 0.4);
      if (lean) {
        leanShadow = lean.mesh.material as MeshBasicMaterial;
        group.add(lean.mesh);
        disposables.push(...lean.disposables);
      }
    }

    // ── the thing that stops it hovering above the desk. It draws at 12.5,
    // ahead of every part above, so a multiply blend can only ever darken the
    // surface it is cast on, never the folder standing in it.
    if (options.shadow) {
      const shadow = createContactShadow(FOLDER_W * 1.55, FOLDER_D * 1.4, 0.015, 0.003, 0.02, 0.42);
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

    box.onClick = () => {
      // An off-screen box is collapsed and cannot be hit either (see `tick`),
      // but the guard is cheap and the failure mode, the CV opening from
      // halfway down the site, is bad.
      if (!options.isOnStage()) return;
      // First click opens the folder in the scene; a second one opens the
      // reader. See `features/cv/state.ts`.
      cv.activate();
    };
    box.hoverSound = "hover";
    // Cyan, not the default dark ring: the Experience stage is deep blue and a
    // dark ring on it is invisible. Same call the certificate cards make, and
    // it keeps the prop inside the site's blue interactive language rather
    // than borrowing the orange project arrow.
    box.cursor = "circle-cyan";
    raycast.boxesToCheck.push(box);
  };

  /**
   * The opening move, and the only animation this owns. One value runs the whole
   * of it, `tick` gives the clip, the cover and the page their share. Nothing
   * crosses the screen: the CV panel is what the visitor is about to read, and a
   * sheet flying at the camera would be competing with it.
   */
  const setOpen = (value: number, duration: number) => {
    gsap.to(open, { value, duration, ease: "sine.inOut", overwrite: "auto" });
  };

  /** Mirrors a scene's own fade onto this prop's materials. */
  const setOpacity = (value: number) => {
    opacity = value;
  };

  const tick = (delta: number) => {
    const visible = options.isOnStage();
    group.visible = visible;

    if (!visible) {
      box.makeEmpty();
      /**
       * Scrolling away from BOTH scenes closes it: leaving the prompt bar up
       * over a page whose document is nowhere on screen is worse than losing
       * the state, and the state is one click to get back.
       *
       * The `some` is load-bearing. Without it the OTHER document, the one
       * whose scene is off screen, ran this branch on the very next frame and
       * dismissed the state the on-screen one had just opened. The click
       * worked, the store updated, and a tick later it was closed again, which
       * looked exactly like the click never registering.
       */
      if (cvStage.value === "open" && !instances.some((item) => item.isOnStage())) cv.dismiss();
      return;
    }

    // The parent group is re-posed every frame in both scenes, so the hit box
    // is measured from the live world matrix rather than cached.
    group.updateWorldMatrix(true, true);
    box.setFromObject(folder);

    /**
     * ── THE HIT BOX IS A VOLUME, NOT THE PROP ─────────────────────────────
     *
     * A folder lying flat is a few centimetres thick, and both cameras look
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

    const goal = raycast.getHoveringBox() === box ? 1 : 0;
    hover = Math.abs(hover - goal) < 0.002 ? goal : lerp(hover, goal, 0.16 * delta);

    // Hover: two millimetres of lift, two per cent of scale, and the pages
    // sliding a little out of the top, the same answer the folder on the screen
    // gives. Enough to say "this is clickable" from the corner of the eye, not
    // enough to pull the shot off the avatar.
    body.position.y = hover * 0.022;
    body.scale.setScalar(1 + hover * 0.022);

    // The clip comes off, the cover swings, the CV tips up: each starts while the one before is finishing.
    const off = MathUtils.smoothstep(open.value, 0, 0.4);
    const swing = MathUtils.smoothstep(open.value, 0.15, 0.8);
    const tilt = MathUtils.smoothstep(open.value, 0.45, 1);

    clip.position.lerpVectors(CLIP_ON, CLIP_OFF, off);
    clip.position.y += Math.sin(off * Math.PI) * 0.06;
    clip.rotation.y = off * -0.55;

    cover.rotation.z = swing * COVER_OPEN;
    coverMaterial?.color.setScalar(1 + hover * 0.14);

    pages.position.z = hover * (1 - swing) * -0.045;
    page.position.y = CV_Y + tilt * LIFT;
    page.rotation.x = tilt * TILT;
    // a couple of degrees of roll, because nothing a person lifts is perfectly square
    page.rotation.z = tilt * 0.04;

    for (const material of materials) material.opacity = opacity;
    /**
     * Depth only once it is nearly solid, the rule the rest of the office
     * follows (workstation/index.ts). Faded out, the pile kept writing depth:
     * invisible, but drawn before the hologram, so on the Experience close it
     * cut a dark paper-shaped hole through his legs (owner, 2026-12-18).
     */
    for (const material of depthWriters) material.depthWrite = opacity > 0.9;
    if (leanShadow) leanShadow.opacity = opacity * tilt;
  };

  const destroy = () => {
    const index = raycast.boxesToCheck.indexOf(box);
    if (index !== -1) raycast.boxesToCheck.splice(index, 1);
    gsap.killTweensOf(open);
    open.value = 0;
    hover = 0;
    disposables.forEach((item) => item.dispose());
    disposables = [];
    materials = [];
    depthWriters = [];
    coverMaterial = null;
    leanShadow = null;
    for (const part of [page, pages, cover, clip, folder, body, group]) part.clear();

    const at = instances.indexOf(instance);
    if (at !== -1) instances.splice(at, 1);
  };

  const instance: CvDocument = { init, destroy, tick, group, setOpen, setOpacity, isOnStage: options.isOnStage };
  instances.push(instance);
  return instance;
};

/**
 * Plays the move on every document in the scene graph. The CV panel calls this
 * rather than holding a reference: only one is ever on screen, so animating
 * both is correct and saves threading "which one did the visitor click"
 * through the click handler and the panel.
 */
export const setCvDocumentsOpen = (value: number, duration: number) => {
  for (const item of instances) item.setOpen(value, duration);
};

/** The shared textures; each instance disposes only what it built. */
export const disposeCvDocumentAssets = () => {
  textures?.page?.dispose();
  textures?.cover?.dispose();
  textures = null;
};
