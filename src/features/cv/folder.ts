/**
 * ─── THE CV FOLDER: LAYOUT AND MOTION ─────────────────────────────────────
 *
 * The geometry of "Frosted Folder Lookbook" (21st.dev/r/kedhareswer), ported
 * as it is: pure maths, no DOM. `CvFolder.vue` draws it.
 *
 * The scene is a flat lay seen from above, so nothing falls: things slide on
 * the table, swing on the spine and settle on springs. `step` advances the
 * springs, `pose` turns their state into positions.
 *
 * Checked by `scripts/cv-folder-check.ts`.
 */
const ASPECT = 0.75;
export const SPINE = 0.07;
/** The row of buttons under the folder. */
export const ACTIONS_H = 40;
const PRINT_RATIO = 1.36;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Blank pages that stay in the folder: centre offset, size (fractions of the folder) and angle. */
export const BLANKS = [
  { dx: 0.05, dy: -0.04, w: 0.9, h: 0.955, r: -1.6 },
  { dx: 0.062, dy: 0.004, w: 0.94, h: 0.93, r: 1.1 },
  { dx: 0.055, dy: 0.036, w: 0.86, h: 0.96, r: -0.5 },
];
/** The prints on top of them: sideways offset (of the folder width) and angle of each in the stack. */
const STACK = [
  { dx: -0.02, r: -2.2 },
  { dx: 0.025, r: 1.4 },
  { dx: -0.01, r: -0.8 },
  { dx: 0.015, r: 0.6 },
];
const SPREAD_R = [-3, 1.6, -1.4, 2.8];

export const layoutFor = (W: number, H: number, n: number) => {
  const compact = W < 700;
  const g = compact ? 16 : W < 1100 ? 40 : 56;
  const vp = compact ? 18 : 28;
  // midway between the top of the stage and the buttons under it
  const cy = (H - vp - ACTIONS_H) / 2;
  const areaH = cy * 2 - vp * 2;
  // wide stages fit the open spread and the set-aside clip beside it; on phones the opened cover hangs off the left edge
  const fh = Math.max(
    120,
    Math.round(
      compact
        ? Math.min(areaH / 1.14, (W - g * 2) / 1.1 / ASPECT)
        : Math.min(areaH / 1.3, H * 0.66, (W / 2 - g) / 1.23 / ASPECT),
    ),
  );
  const fw = Math.round(fh * ASPECT);
  const closed = { x: W / 2 - fw / 2, y: cy - fh / 2 };
  // prints keep one size, in the folder and on the table
  const cols = compact ? 2 : Math.max(1, n);
  const rows = Math.ceil(Math.max(1, n) / cols);
  const gap = Math.max(12, Math.round(fw * 0.06));
  // a turned print is wider than its box: keep the turned corners inside the gutter too
  const turn = Math.sin(((compact ? 1.5 : 3) * Math.PI) / 180) * (PRINT_RATIO / 2);
  const pw = Math.floor(
    Math.min(
      (W - g * 2 - gap * (cols - 1)) / (cols + turn * 2),
      fw * 0.66,
      compact ? (fh * 1.1 - gap * (rows - 1)) / rows / PRINT_RATIO : fw,
    ),
  );
  const ph = Math.round(pw * PRINT_RATIO);
  const cards = Array.from({ length: n }, (_, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const inRow = Math.min(cols, n - r * cols);
    return {
      x: W / 2 + (c - (inRow - 1) / 2) * (pw + gap),
      y: cy + (r - (rows - 1) / 2) * (ph + gap),
      r: SPREAD_R[i % 4]! * (compact ? 0.5 : 1),
    };
  });
  // binder clip: where its jaw sits on the folder edge, and where it comes to rest on the table once pulled off
  const bcW = fw * (compact ? 0.24 : 0.27);
  const jaw = { x: closed.x + fw - (bcW * 8) / 120, y: closed.y + fh * 0.415 };
  const actionsTop = H - vp - ACTIONS_H;
  const rest = compact
    ? { x: W / 2 + fw * 0.3, y: closed.y + fh + (actionsTop - closed.y - fh) * 0.52, r: -16 }
    : { x: jaw.x + fw * 0.43 + bcW * 0.92, y: closed.y + fh * 0.97, r: 18 };
  const via = compact
    ? { x: jaw.x + bcW * 0.55, y: jaw.y + (rest.y - jaw.y) * 0.35 }
    : { x: jaw.x + (rest.x - jaw.x) * 0.85, y: jaw.y };
  return { W, H, compact, vp, cy, fw, fh, closed, pw, ph, cards, n, bcW, jaw, rest, via };
};

export type Layout = ReturnType<typeof layoutFor>;
export type Motion = { cover: number; vc: number; clip: number; vk: number; prints: number[]; vp: number[] };

export const restState = (n: number, open: boolean): Motion => {
  const v = open ? 1 : 0;
  return { cover: v, vc: 0, clip: v, vk: 0, prints: Array(n).fill(v), vp: Array(n).fill(0) };
};

/**
 * Advance the springs by `ms`. Order comes from conditions, not from a clock,
 * so it can be reversed at any moment:
 *   opening: the clip comes off, then the cover swings and lands, then prints leave from the top of the stack;
 *   closing: prints go home from the bottom of the stack, then the cover swings shut, then the clip goes back on.
 * Returns true once everything is at rest.
 */
export const step = (S: Motion, open: boolean, ms: number): boolean => {
  const n = S.prints.length;
  let left = Math.min(ms, 100) / 1000;
  while (left > 1e-6) {
    const dt = Math.min(left, 0.008);
    left -= dt;
    // clip: critically damped slide
    const clipTo = open || S.cover > 0.02 ? 1 : 0;
    S.vk += ((clipTo - S.clip) * 110 - S.vk * 19) * dt;
    S.clip += S.vk * dt;
    // cover: swings on the spine toward a point just past the table, so it lands with speed and bounces once or twice
    const home = S.prints.every((p) => p <= 0.06);
    const coverTo = open ? (S.clip > 0.4 || S.cover > 0.001 ? 1.07 : -0.07) : home ? -0.07 : 1.07;
    S.vc += ((coverTo - S.cover) * 22 - S.vc * 5.4) * dt;
    S.cover += S.vc * dt;
    if (S.cover > 1) {
      S.cover = 1;
      S.vc = S.vc > 0.3 ? -S.vc * 0.3 : 0;
    } else if (S.cover < 0) {
      S.cover = 0;
      S.vc = S.vc < -0.3 ? -S.vc * 0.24 : 0;
    }
    // prints: each waits for its neighbour to get going, then slides out on a slightly springy pull
    for (let i = 0; i < n; i++) {
      const p = S.prints[i]!;
      const to = open
        ? (S.cover > 0.56 && (i === n - 1 || S.prints[i + 1]! > 0.2)) || p > 0.02
          ? 1
          : 0
        : i === 0 || S.prints[i - 1]! < 0.8 || p < 0.98
          ? 0
          : 1;
      const v = S.vp[i]! + ((to - p) * 90 - S.vp[i]! * 15.5) * dt;
      S.vp[i] = v;
      S.prints[i] = p + v * dt;
    }
  }
  const goal = open ? 1 : 0;
  const still =
    Math.abs(S.clip - goal) < 0.002 &&
    Math.abs(S.vk) < 0.02 &&
    S.cover === goal &&
    S.vc === 0 &&
    S.prints.every((p, i) => Math.abs(p - goal) <= 0.002 && Math.abs(S.vp[i]!) <= 0.02);
  if (still) Object.assign(S, restState(n, open));
  return still;
};

/** `lift`: 0..1, how far a hover has raised the prints inside the closed folder. */
export const pose = (L: Layout, S: Motion, lift: number) => {
  const angle = clamp01(S.cover) * 180;
  const cos = Math.cos((angle * Math.PI) / 180);
  // the camera keeps the whole folder centred as the cover unfolds to the left; on phones the back cover stays put
  const leftEdge = L.compact ? 0 : Math.min(0, SPINE * L.fw + (1 - SPINE) * L.fw * cos);
  const bx = L.W / 2 - (leftEdge + L.fw) / 2;
  const by = L.closed.y;
  const prints = L.cards.map((c, i) => {
    const k = STACK[i % 4]!;
    const p = S.prints[i]!;
    const hx = bx + L.fw * (0.535 + k.dx);
    const hy =
      by + L.fh * (0.04 + i * 0.012) + L.ph / 2 - lift * (1 - clamp01(S.cover * 6)) * (0.06 + 0.012 * i) * L.fh;
    // a sliding print swings a little against its direction of travel and straightens as it stops
    const swing = Math.max(-5, Math.min(5, S.vp[i]! * 1.5)) * (c.x < hx ? 1 : -1);
    return {
      x: hx + (c.x - hx) * p,
      y: hy + (c.y - hy) * p,
      r: k.r + (c.r - k.r) * p + swing * Math.sin(clamp01(p) * Math.PI),
      p,
    };
  });
  // clip: along a curve from the jaw position to its resting place, turning as it goes
  const u = Math.max(0, Math.min(1.02, S.clip));
  const curve = (a: number, b: number, c: number) => (1 - u) * (1 - u) * a + 2 * (1 - u) * u * b + u * u * c;
  return {
    bx,
    by,
    angle,
    // the cover is edge-on at 90deg: its printed face and the print order change there, where neither shows
    front: angle < 90,
    // glare as the plastic swings through the light
    flash: Math.sin((angle * Math.PI) / 180) * 0.2,
    clip: { x: curve(L.jaw.x, L.via.x, L.rest.x), y: curve(L.jaw.y, L.via.y, L.rest.y), r: L.rest.r * u },
    prints,
  };
};
