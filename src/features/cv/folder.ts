/**
 * ─── THE CV FOLDER: LAYOUT AND MOTION ─────────────────────────────────────
 *
 * Pure maths, no DOM; `CvFolder.vue` draws it. The scene is a flat lay seen
 * from above, so nothing falls: things slide on the table, swing on the spine
 * and settle on springs. `step` advances the springs, `pose` turns their state
 * into positions. The motion began as "Frosted Folder Lookbook"
 * (21st.dev/r/kedhareswer).
 *
 * ── ONE DOCUMENT, SEEN ONE PAGE OR TWO AT A TIME ──────────────────────────
 *
 * The CV is two pages, the same two as the PDF (owner, 2026-12-20: not sections
 * on separate cards). Where both fit side by side at a size you can read, the
 * open folder IS the double page: the first page on the inside of the cover, the
 * second on the back. Where they do not, one page comes out over the folder and
 * the visitor turns to the next. Nothing is ever shrunk below `MIN_SCALE` to
 * make it fit; what is taller than the screen scrolls.
 *
 * Checked by `scripts/cv-folder-check.ts`.
 */

/** Share of the folder's width. */
export const SPINE = 0.07;
/** A page is typeset this wide and scaled to the view. */
export const PAGE_W = 740;
/** The row of buttons at the bottom of the screen. */
export const ACTIONS_H = 40;

/** 14px type stays at 10px or more to have a whole page on the screen at once... */
const MIN_SCALE = 0.72;
/** ...and where it has to scroll anyway, two pages are only worth it at 11px. */
const MIN_SCROLLING = 0.8;
const MAX_SCALE = 1.1;
/** Plastic showing round a page in the open folder. */
const FRAME = 12;
const TOP = 16;
const BAR = ACTIONS_H + 20;
/** What the round close button needs in its corner. */
const CORNER = 72;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** On a phone a page is not scaled, it is set again at the width there is. */
export const pageWidthFor = (W: number) => (W - 40 < PAGE_W * MIN_SCALE ? W - 24 : PAGE_W);

/** How the two pages sit in the shut folder, a little past its edges: offsets in folder sizes, and degrees. */
const TUCKED = [
  { x: 0.012, y: -0.034, r: -1.2 },
  { x: 0.05, y: 0.004, r: 0.9 },
];

/** `heights`: the two pages as typeset, unscaled. */
export const layoutFor = (W: number, H: number, heights: number[]) => {
  const pw = pageWidthFor(W);
  const reflow = pw !== PAGE_W;
  const ph = Math.max(...heights);
  const free = H - TOP - BAR;

  // of the open folder's width, what one page and the plastic round it get
  const share = (1 - SPINE) / (2 - SPINE);
  const wide = ((W - CORNER * 2) * share - FRAME * 2) / pw;
  const double = !reflow && wide >= ((free - FRAME * 2) / ph >= MIN_SCALE ? MIN_SCALE : MIN_SCROLLING);
  const byWidth = double ? wide : (W - 40) / pw;
  const byHeight = (free - (double ? FRAME * 2 : 0)) / ph;
  // whole pages if they can be read whole; if they have to scroll anyway, at reading size
  const s = reflow ? 1 : byHeight >= MIN_SCALE ? Math.min(byWidth, byHeight, MAX_SCALE) : Math.min(byWidth, 1);

  const fh = double ? ph * s + FRAME * 2 : Math.min(free * 0.8, (W - 32) / 1.1 / 0.75);
  const fw = double ? (pw * s + FRAME * 2) / (1 - SPINE) : fh * 0.75;
  /** The shut folder is seen from further back; the camera comes in as it opens. */
  const shut = double ? Math.min(1, (H * 0.62) / fh) : 1;
  const shutTop = (H - BAR - fh * shut) / 2;
  const open = double ? fh : ph * s;
  const underClose = !double && W / 2 + (pw * s) / 2 > W - CORNER;
  const top = underClose ? CORNER : TOP + Math.max(0, (free - open) / 2);

  const clipW = fw * 0.24;
  const jaw = { x: fw - (clipW * 8) / 120, y: fh * 0.415 };
  // the clip is put down on the table beside the folder; where there is no room for it, out of the picture
  const beside = (W - (2 - SPINE) * fw) / 2;
  const rest = {
    x: double && beside > clipW * 0.85 ? fw + beside / 2 + clipW * 0.37 : W + clipW,
    y: fh * 0.86,
    r: 18,
  };
  return { W, H, pw, heights, double, s, fw, fh, shut, shutTop, top, clipW, jaw, rest };
};

export type Layout = ReturnType<typeof layoutFor>;

/** Where the stage ends: the open folder, or the page being read, and room for the buttons under it. */
export const stageHeight = (L: Layout, page: number) =>
  Math.max(L.H, Math.ceil(L.top + (L.double ? L.fh : L.heights[page]! * L.s) + BAR));

export type Motion = {
  clip: number;
  vk: number;
  cover: number;
  vc: number;
  /** 0 in the folder, 1 out. The first page lies on top. */
  pages: number[];
  vp: number[];
  /** Which page of the single view is up, as it turns. */
  turn: number;
  vt: number;
};

export const restState = (open: boolean, page = 0): Motion => {
  const v = open ? 1 : 0;
  return { clip: v, vk: 0, cover: v, vc: 0, pages: [v, v], vp: [0, 0], turn: page, vt: 0 };
};

/**
 * Advance the springs by `ms`. The order comes from conditions, not from a
 * clock: the clip comes off, then the cover swings and lands, then the pages
 * leave from the top of the stack. Returns true once everything is at rest.
 */
export const step = (S: Motion, open: boolean, page: number, ms: number): boolean => {
  let left = Math.min(ms, 100) / 1000;
  while (left > 1e-6) {
    const dt = Math.min(left, 0.008);
    left -= dt;
    S.vt += ((page - S.turn) * 70 - S.vt * 15) * dt;
    S.turn += S.vt * dt;
    if (!open) continue;

    // clip: critically damped slide
    S.vk += ((1 - S.clip) * 110 - S.vk * 19) * dt;
    S.clip += S.vk * dt;
    // cover: toward a point just past the table, so it lands with speed and bounces once or twice
    if (S.clip > 0.4) {
      S.vc += ((1.07 - S.cover) * 22 - S.vc * 5.4) * dt;
      S.cover += S.vc * dt;
      if (S.cover > 1) {
        S.cover = 1;
        S.vc = S.vc > 0.3 ? -S.vc * 0.3 : 0;
      }
    }
    // pages: each waits for the one above it to get going, then slides out on a slightly springy pull
    S.pages.forEach((p, i) => {
      const free = i === 0 ? S.cover > 0.56 : S.pages[i - 1]! > 0.2;
      const v = S.vp[i]! + (((free || p > 0.02 ? 1 : 0) - p) * 90 - S.vp[i]! * 15.5) * dt;
      S.vp[i] = v;
      S.pages[i] = p + v * dt;
    });
  }
  const still =
    Math.abs(S.turn - page) < 0.001 &&
    Math.abs(S.vt) < 0.01 &&
    (!open ||
      (Math.abs(S.clip - 1) < 0.002 &&
        Math.abs(S.vk) < 0.02 &&
        S.cover === 1 &&
        S.vc === 0 &&
        S.pages.every((p, i) => Math.abs(p - 1) <= 0.001 && Math.abs(S.vp[i]!) <= 0.01)));
  if (still) Object.assign(S, restState(open, page));
  return still;
};

export const pose = (L: Layout, S: Motion) => {
  const cover = clamp01(S.cover);
  const angle = cover * 180;
  const cos = Math.cos((angle * Math.PI) / 180);
  const zoom = lerp(L.shut, 1, cover);
  // the camera keeps the whole folder centred as the cover unfolds to the left; with a single page it stays put
  // the spine has a fold on each side, so the cover lands clear of it
  const hinge = SPINE * L.fw * (1 - cover);
  const leftEdge = L.double ? Math.min(0, hinge + (1 - SPINE) * L.fw * cos) : 0;
  const bx = L.W / 2 - ((leftEdge + L.fw) * zoom) / 2;
  const by = L.double ? lerp(L.shutTop, L.top, cover) : L.shutTop;

  // everything below is in the folder's own space: x, the middle of the page; y, its top
  const back = L.fw * (SPINE + (1 - SPINE) / 2);
  const inside = (-(1 - SPINE) * L.fw) / 2;
  const tuckedScale = L.double ? L.s : ((1 - SPINE) * L.fw * 0.92) / L.pw;
  const pages = L.heights.map((h, i) => {
    const p = S.pages[i]!;
    const from = TUCKED[i]!;
    const turn = L.double ? 0 : i === 0 ? S.turn : 0;
    const x = L.double ? (i === 0 ? inside : back) : L.W / 2 - bx - turn * (L.W / 2 + L.pw * L.s * 0.6);
    const y = L.double ? FRAME : L.top - by;
    const fromX = back + from.x * L.fw;
    // a sliding page swings a little against its direction of travel and straightens as it stops
    const swing = Math.max(-4, Math.min(4, S.vp[i]! * 1.2)) * (x < fromX ? 1 : -1) * Math.sin(clamp01(p) * Math.PI);
    return {
      x: lerp(fromX, x, p),
      y: lerp(FRAME + from.y * L.fh, y, p),
      k: lerp(tuckedScale, L.s, p),
      r: lerp(from.r, 0, p) + swing,
      // a page longer than the folder is cut to it while it is inside
      cut: Math.max(0, h - (L.fh * 0.95) / tuckedScale) * (1 - clamp01(p)),
    };
  });

  const u = clamp01(S.clip);
  return {
    bx,
    by,
    zoom,
    angle,
    /** How far the cover's fold has moved across the spine. */
    fold: hinge - SPINE * L.fw,
    // the cover is edge-on at 90deg: its printed face and the page order change there, where neither shows
    front: angle < 90,
    // glare as the plastic swings through the light
    flash: Math.sin((angle * Math.PI) / 180) * 0.2,
    clip: { x: (L.rest.x - L.jaw.x) * u * (2 - u), y: (L.rest.y - L.jaw.y) * u * u, r: L.rest.r * u },
    pages,
  };
};
