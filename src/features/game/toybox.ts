import * as THREE from "three";
import { webglSoftware } from "../../three/core/webgl";

/**
 * ─── /game: THE TOYBOX YARD ───────────────────────────────────────────────
 *
 * A low-poly toy yard on a red ground with the name standing in it as big
 * chunky 3D letters. The visitor drives a small toy car (arrow keys / WASD, or
 * a tap on the ground). Ram the name hard and it goes up in a cartoon
 * fireball: letters and crates are thrown into the air and land where they
 * land, and a scorch mark stays on the ground. Nothing resets. Left alone, the
 * car drives a loop around the name, so the screen is never still.
 *
 * Ported from the 21st.dev "Toybox Drive World" React component to plain
 * three.js: same scene, same hand-rolled physics. What changed for this site:
 *   · the letters spell BHAVYE (B, V and Y drawn here in the same style);
 *   · it is the whole page, so the keys drive whenever nothing else on the
 *     page has focus, and the IntersectionObserver gate is gone;
 *   · the pixel cap is the site's 1.5, and the site's CPU mode applies (no
 *     MSAA, 1x pixels on a software rasteriser, three/core/webgl.ts);
 *   · every program a crash needs is compiled up front and one fire material
 *     is held for the life of the page: per-boom materials are disposed when
 *     their fire burns out, and without a holder three.js deleted the program
 *     with the last one, so every crash recompiled the fire shader mid-frame.
 *
 * `mountToybox(root)` builds it into `root`'s `.tb-gl` element and returns
 * the teardown, which hands the WebGL context back (the home room has its own).
 */

// #region physics
type V = [number, number, number];
type Q = [number, number, number, number];
type Body = {
  p: V;
  q: Q;
  v: V;
  w: V;
  /** half extents */
  h: V;
  invM: number;
  invI: V;
  kind: number;
  /** bounding radius */
  r: number;
  still: number;
  asleep: boolean;
};
type Contact = { a: Body; b: Body | null; p: V; n: V; depth: number; bounce: number; jn: number; jt: number; jt2: number };
type World = {
  bodies: Body[];
  statics: Body[];
  car: Body | null;
  acc: number;
  /** impulse the solver put on the car this frame */
  carJ: V;
  crash: null | { p: V; speed: number };
};
type Car = { x: number; z: number; yaw: number; speed: number; steer: number; yawRate: number };
type Circle = [x: number, z: number, r: number];

const CRATE = 0;
const LETTER = 1;
const CAR_KIND = 2;
const PROP = 3;

/** Physics constants. A fixed 120 Hz substep, so it behaves the same at any frame rate. */
const TB = {
  dt: 1 / 120,
  g: 20,
  iters: 6,
  slop: 0.004,
  margin: 0.01,
  beta: 0.2,
  maxBias: 2.5,
  mu: 0.55,
  e: 0.28,
  eMin: 0.6,
  linDamp: 0.05,
  angDamp: 0.35,
  sleepK: 0.004,
  sleepT: 0.5,
  crash: 5.5,
};
const CAR = { max: 10, back: 4.5, accel: 11, brake: 24, wheelbase: 1.2, steer: 0.62, radius: 0.75, mass: 5 };

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** Frame-rate independent smoothing factor for a time constant tau (s). */
const damp = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rot = (q: Q, v: V): V => {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
const rotInv = (q: Q, v: V) => rot([-q[0], -q[1], -q[2], q[3]], v);
const yawQ = (yaw: number): Q => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];

/** Seeded PRNG, so the yard and every explosion are the same on every visit. */
const rng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** A box body. mass 0 = static or kinematic. Starts asleep when it is placed at rest. */
const box = (p: V, h: V, mass: number, kind: number, yaw = 0, asleep = false): Body => {
  const m = mass;
  const invI: V =
    m > 0 ? [3 / (m * (h[1] * h[1] + h[2] * h[2])), 3 / (m * (h[0] * h[0] + h[2] * h[2])), 3 / (m * (h[0] * h[0] + h[1] * h[1]))] : [0, 0, 0];
  return { p: [p[0], p[1], p[2]], q: yawQ(yaw), v: [0, 0, 0], w: [0, 0, 0], h, invM: m > 0 ? 1 / m : 0, invI, kind, r: Math.hypot(h[0], h[1], h[2]), still: 0, asleep };
};

const im = (b: Body | null) => (!b || b.asleep ? 0 : b.invM);
const iinv = (b: Body, x: V): V => {
  if (b.invM === 0 || b.asleep) return [0, 0, 0];
  const l = rotInv(b.q, x);
  return rot(b.q, [l[0] * b.invI[0], l[1] * b.invI[1], l[2] * b.invI[2]]);
};
const velAt = (b: Body, r: V) => add(b.v, cross(b.w, r));
const kOf = (b: Body, r: V, n: V) => im(b) + dot(cross(iinv(b, cross(r, n)), r), n);

/** 8 corners + 6 face centres: the sample points used for every contact. */
const PTS: V[] = [];
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) PTS.push([x, y, z]);
PTS.push([1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]);

const corner = (b: Body, c: V) => add(b.p, rot(b.q, [c[0] * b.h[0], c[1] * b.h[1], c[2] * b.h[2]]));

const wake = (world: World, b: Body) => {
  if (!b.asleep || b.invM === 0) return;
  b.asleep = false;
  b.still = 0;
  // a stack wakes together, so nothing is left floating
  for (const o of world.bodies) if (o.asleep && Math.hypot(o.p[0] - b.p[0], o.p[1] - b.p[1], o.p[2] - b.p[2]) < o.r + b.r + 0.05) wake(world, o);
};

const ground = (b: Body, out: Contact[]) => {
  for (const c of PTS) {
    const p = corner(b, c);
    if (p[1] < TB.margin) out.push({ a: b, b: null, p, n: [0, 1, 0], depth: -p[1], bounce: 0, jn: 0, jt: 0, jt2: 0 });
  }
};

/** Sample points of A that are inside box B. Normal points out of B, towards A. */
const into = (A: Body, B: Body, out: Contact[]) => {
  const d = sub(A.p, B.p);
  if (dot(d, d) > (A.r + B.r + TB.margin) ** 2) return;
  for (const c of PTS) {
    const p = corner(A, c);
    const l = rotInv(B.q, sub(p, B.p));
    const px = B.h[0] - Math.abs(l[0]),
      py = B.h[1] - Math.abs(l[1]),
      pz = B.h[2] - Math.abs(l[2]);
    if (px <= -TB.margin || py <= -TB.margin || pz <= -TB.margin) continue;
    let n: V, depth: number;
    if (px <= py && px <= pz) {
      n = [Math.sign(l[0]) || 1, 0, 0];
      depth = px;
    } else if (py <= pz) {
      n = [0, Math.sign(l[1]) || 1, 0];
      depth = py;
    } else {
      n = [0, 0, Math.sign(l[2]) || 1];
      depth = pz;
    }
    out.push({ a: A, b: B, p, n: rot(B.q, n), depth, bounce: 0, jn: 0, jt: 0, jt2: 0 });
  }
};

const apply = (world: World, c: Contact, rA: V, rB: V | null, J: V) => {
  const A = c.a,
    B = c.b;
  if (im(A) > 0) {
    A.v = add(A.v, mul(J, A.invM));
    A.w = add(A.w, iinv(A, cross(rA, J)));
  }
  if (B && rB && im(B) > 0) {
    B.v = sub(B.v, mul(J, B.invM));
    B.w = sub(B.w, iinv(B, cross(rB, J)));
  }
  if (world.car && A === world.car) world.carJ = add(world.carJ, J);
  if (world.car && B === world.car) world.carJ = sub(world.carJ, J);
};

const solve = (world: World, c: Contact, h: number) => {
  const A = c.a,
    B = c.b;
  const rA = sub(c.p, A.p),
    rB = B ? sub(c.p, B.p) : null;
  const rel = () => (B && rB ? sub(velAt(A, rA), velAt(B, rB)) : velAt(A, rA));
  let vr = rel();
  const vn = dot(vr, c.n);
  const kn = kOf(A, rA, c.n) + (B && rB ? kOf(B, rB, c.n) : 0);
  if (kn < 1e-9) return;
  // the car is unstoppable, so its contacts push out harder: nothing is left inside it
  const isCar = !!world.car && (A === world.car || B === world.car);
  const bias = Math.min(isCar ? 8 : TB.maxBias, ((isCar ? 0.5 : TB.beta) / h) * Math.max(c.depth - TB.slop, 0));
  let dj = (Math.max(c.bounce, bias) - vn) / kn;
  const j0 = c.jn;
  c.jn = Math.max(j0 + dj, 0);
  dj = c.jn - j0;
  apply(world, c, rA, rB, mul(c.n, dj));
  // Coulomb friction on two fixed tangents, capped at mu * the normal impulse
  const n = c.n;
  const t1: V = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [-n[2], 0, n[0]];
  const l1 = Math.hypot(t1[0], t1[1], t1[2]);
  const T1: V = [t1[0] / l1, t1[1] / l1, t1[2] / l1];
  const T2 = cross(n, T1);
  const max = TB.mu * c.jn;
  for (let k = 0; k < 2; k++) {
    const t = k ? T2 : T1;
    vr = rel();
    const kt = kOf(A, rA, t) + (B && rB ? kOf(B, rB, t) : 0);
    if (kt < 1e-9) continue;
    const t0 = k ? c.jt2 : c.jt;
    const j = clamp(t0 - dot(vr, t) / kt, -max, max);
    if (k) c.jt2 = j;
    else c.jt = j;
    apply(world, c, rA, rB, mul(t, j - t0));
  }
};

const substep = (world: World, h: number) => {
  const { bodies, statics, car } = world;
  for (const b of bodies) if (!b.asleep) b.v[1] -= TB.g * h;
  const cs: Contact[] = [];
  for (const b of bodies) if (!b.asleep) ground(b, cs);
  for (let i = 0; i < bodies.length; i++)
    for (let j = i + 1; j < bodies.length; j++) {
      const A = bodies[i]!,
        B = bodies[j]!;
      if (A.asleep && B.asleep) continue;
      into(A, B, cs);
      into(B, A, cs);
    }
  for (const b of bodies) {
    if (!b.asleep)
      for (const s of statics) {
        into(b, s, cs);
        into(s, b, cs);
      }
    if (car) {
      into(car, b, cs);
      into(b, car, cs);
    }
  }
  for (const c of cs) {
    const vA = velAt(c.a, sub(c.p, c.a.p));
    const vB = c.b ? velAt(c.b, sub(c.p, c.b.p)) : ([0, 0, 0] as V);
    const vn = dot(sub(vA, vB), c.n);
    for (const x of [c.a, c.b]) if (x && x.asleep && (vn < -0.25 || c.depth > 0.04)) wake(world, x);
    const other = c.a === car ? c.b : c.b === car ? c.a : null;
    if (car && other && other.kind === LETTER && -vn > TB.crash && !world.crash) world.crash = { p: c.p, speed: -vn };
    c.bounce = vn < -TB.eMin ? -TB.e * vn : 0;
  }
  for (let it = 0; it < TB.iters; it++) for (const c of cs) solve(world, c, h);
  const ld = 1 / (1 + TB.linDamp * h),
    ad = 1 / (1 + TB.angDamp * h);
  for (const b of bodies) {
    if (b.asleep) continue;
    b.v = mul(b.v, ld);
    b.w = mul(b.w, ad);
    b.p = add(b.p, mul(b.v, h));
    const q = b.q,
      w = b.w,
      k = 0.5 * h;
    const nq: Q = [
      q[0] + k * (w[0] * q[3] + w[1] * q[2] - w[2] * q[1]),
      q[1] + k * (w[1] * q[3] + w[2] * q[0] - w[0] * q[2]),
      q[2] + k * (w[2] * q[3] + w[0] * q[1] - w[1] * q[0]),
      q[3] + k * (-w[0] * q[0] - w[1] * q[1] - w[2] * q[2]),
    ];
    const nl = Math.hypot(nq[0], nq[1], nq[2], nq[3]);
    b.q = [nq[0] / nl, nq[1] / nl, nq[2] / nl, nq[3] / nl];
    const kin = dot(b.v, b.v) + 0.3 * dot(b.w, b.w);
    b.still = kin < TB.sleepK ? b.still + h : 0;
    if (b.still > TB.sleepT) {
      b.asleep = true;
      b.v = [0, 0, 0];
      b.w = [0, 0, 0];
    }
  }
};

/** Advance the world by dt (fixed substeps with an accumulator). */
const step = (world: World, dt: number) => {
  world.acc = Math.min(world.acc + dt, 0.1);
  while (world.acc >= TB.dt) {
    world.acc -= TB.dt;
    substep(world, TB.dt);
  }
};

/** Blast: bodies inside the radius are thrown up and out and spun; the rest are untouched. */
const explode = (world: World, c: V, radius: number, power: number, seed: number) => {
  const rnd = rng(seed);
  for (const b of world.bodies) {
    const d = sub(b.p, c);
    const dist = Math.hypot(d[0], d[1], d[2]);
    if (dist >= radius || b.invM === 0) continue;
    const f = 1 - dist / radius;
    const dir: V = [d[0], Math.max(d[1], 0) + 0.9 * Math.max(dist, 0.5), d[2]];
    const dl = Math.hypot(dir[0], dir[1], dir[2]);
    wake(world, b);
    b.v = add(b.v, mul(dir, (power * f) / dl));
    b.v[1] += power * 0.35 * f;
    b.w = add(b.w, [(rnd() - 0.5) * 14 * f, (rnd() - 0.5) * 10 * f, (rnd() - 0.5) * 14 * f]);
  }
};

/** Arcade toy-car model: throttle and turn in -1..1. Integrates the pose. */
const drive = (car: Car, throttle: number, turn: number, dt: number) => {
  if (throttle !== 0) {
    const braking = car.speed !== 0 && Math.sign(car.speed) !== Math.sign(throttle);
    car.speed += throttle * (braking ? CAR.brake : CAR.accel) * dt;
  } else {
    const s = Math.abs(car.speed) - (2.5 + Math.abs(car.speed) * 0.9) * dt;
    car.speed = s <= 0 ? 0 : Math.sign(car.speed) * s;
  }
  car.speed = clamp(car.speed, -CAR.back, CAR.max);
  const goal = (turn * CAR.steer) / (1 + Math.abs(car.speed) * 0.07);
  car.steer += (goal - car.steer) * damp(dt, 0.09);
  car.yawRate = (car.speed * Math.tan(car.steer)) / CAR.wheelbase;
  car.yaw += car.yawRate * dt;
  car.x += Math.sin(car.yaw) * car.speed * dt;
  car.z += Math.cos(car.yaw) * car.speed * dt;
};

/** Pure pursuit towards a point at a cruise speed. Returns [throttle, turn]. */
const steerTo = (car: Car, tx: number, tz: number, cruise: number): [number, number] => {
  let diff = Math.atan2(tx - car.x, tz - car.z) - car.yaw;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const want = cruise * (1 - Math.min(Math.abs(diff), 1.2) * 0.45);
  return [clamp((want - car.speed) * 0.9, -1, 1), clamp(diff * 2.2, -1, 1)];
};

/** The demo loop: an ellipse around the name, driven left to right across the front. */
const LOOP = { cx: 0, cz: 0.4, rx: 6.6, rz: 4.4, lead: 0.5, cruise: 4.2 };
const loopTarget = (x: number, z: number): [number, number] => {
  const th = Math.atan2((z - LOOP.cz) / LOOP.rz, (x - LOOP.cx) / LOOP.rx) - LOOP.lead;
  return [LOOP.cx + LOOP.rx * Math.cos(th), LOOP.cz + LOOP.rz * Math.sin(th)];
};

/** Keeps the car out of round props and inside the yard. */
const confine = (car: Car, props: Circle[], rx: number, rz: number) => {
  for (const [x, z, r] of props) {
    const dx = car.x - x,
      dz = car.z - z,
      d = Math.hypot(dx, dz),
      min = r + CAR.radius;
    if (d < min && d > 1e-6) {
      car.x = x + (dx / d) * min;
      car.z = z + (dz / d) * min;
      car.speed *= 0.35;
    }
  }
  const k = (car.x / rx) ** 2 + (car.z / rz) ** 2;
  if (k > 1) {
    const s = 1 / Math.sqrt(k);
    car.x *= s;
    car.z *= s;
    car.speed *= 0.5;
  }
};

const easeOutBack = (u: number) => 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2;
const smooth = (u: number) => {
  const x = clamp(u);
  return x * x * (3 - 2 * x);
};
/** The cartoon fireball over time (s): pops out, swells, burns to smoke from the rim, collapses. */
const fireball = (t: number) => {
  const grow = t < 0.24 ? easeOutBack(clamp(t / 0.24)) : 1;
  const swell = 1 + 0.14 * clamp((t - 0.24) / 0.7);
  const fall = t < 0.95 ? 1 : 1 - clamp((t - 0.95) / 0.65) ** 2;
  const scale = Math.max(0, grow * swell * fall);
  const burn = 0.85 * smooth((t - 0.45) / 0.8);
  const flash = Math.exp(-t / 0.09);
  const smoke = t < 0.8 ? 0 : t < 1.1 ? smooth((t - 0.8) / 0.3) : 1 - smooth((t - 1.1) / 1.2);
  return { scale, burn, flash, smoke: Math.max(0, smoke), done: t > 2.7 };
};
// #endregion

/* ---------- letterforms: chunky toy blocks drawn as outlines, then extruded ---------- */
const glyph = (ch: string) => {
  const s = new THREE.Shape();
  const poly = (target: THREE.Path, pts: number[]) => {
    target.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) target.lineTo(pts[i]!, pts[i + 1]!);
    target.closePath();
  };
  const hole = () => {
    const p = new THREE.Path();
    s.holes.push(p);
    return p;
  };
  switch (ch) {
    case "B": {
      // Two bowls with a shallow notch where they meet, the stem as wide as H's.
      s.moveTo(0, 0);
      s.lineTo(4.6, 0);
      s.absellipse(4.6, 2.65, 3.5, 2.65, -Math.PI / 2, 1.15, false, 0);
      s.lineTo(5.4, 5.2);
      s.absellipse(4.3, 7.6, 3.1, 2.4, -1.15, Math.PI / 2, false, 0);
      s.lineTo(0, 10);
      s.closePath();
      const low = hole();
      low.moveTo(2.8, 1.9);
      low.lineTo(4.4, 1.9);
      low.absellipse(4.4, 2.65, 1.5, 0.75, -Math.PI / 2, Math.PI / 2, false, 0);
      low.lineTo(2.8, 3.4);
      low.closePath();
      const high = hole();
      high.moveTo(2.8, 6.8);
      high.lineTo(4.1, 6.8);
      high.absellipse(4.1, 7.5, 1.3, 0.7, -Math.PI / 2, Math.PI / 2, false, 0);
      high.lineTo(2.8, 8.2);
      high.closePath();
      break;
    }
    case "H":
      poly(s, [0, 0, 2.8, 0, 2.8, 3.7, 5.5, 3.7, 5.5, 0, 8.3, 0, 8.3, 10, 5.5, 10, 5.5, 6.3, 2.8, 6.3, 2.8, 10, 0, 10]);
      break;
    case "A":
      poly(s, [0, 0, 2.8, 0, 3.35, 1.9, 5.65, 1.9, 6.2, 0, 9, 0, 5.9, 10, 3.1, 10]);
      poly(hole(), [3.95, 4.2, 5.05, 4.2, 4.5, 6.4]);
      break;
    case "V":
      // A without its bar, upside down.
      poly(s, [3.1, 0, 5.9, 0, 9, 10, 6.2, 10, 4.5, 3.4, 2.8, 10, 0, 10]);
      break;
    case "Y":
      poly(s, [3.3, 0, 6.1, 0, 6.1, 4.2, 9.4, 10, 6.4, 10, 4.7, 6.8, 3, 10, 0, 10, 3.3, 4.2]);
      break;
    case "E":
      poly(s, [0, 0, 7.4, 0, 7.4, 2.5, 2.8, 2.5, 2.8, 3.8, 6.6, 3.8, 6.6, 6.2, 2.8, 6.2, 2.8, 7.5, 7.4, 7.5, 7.4, 10, 0, 10]);
      break;
    // The 404's yard (Game.vue) spells more than the name: the same stems (2.8) and bars (2.5).
    case "F":
      poly(s, [0, 0, 2.8, 0, 2.8, 3.8, 6.6, 3.8, 6.6, 6.2, 2.8, 6.2, 2.8, 7.5, 7.4, 7.5, 7.4, 10, 0, 10]);
      break;
    case "L":
      poly(s, [0, 0, 7.2, 0, 7.2, 2.5, 2.8, 2.5, 2.8, 10, 0, 10]);
      break;
    case "I":
      poly(s, [0, 0, 2.8, 0, 2.8, 10, 0, 10]);
      break;
    case "T":
      poly(s, [2.8, 0, 5.6, 0, 5.6, 7.5, 8.4, 7.5, 8.4, 10, 0, 10, 0, 7.5, 2.8, 7.5]);
      break;
    case "N":
      poly(s, [0, 0, 2.8, 0, 2.8, 5.2, 5.5, 0, 8.3, 0, 8.3, 10, 5.5, 10, 5.5, 4.8, 2.8, 10, 0, 10]);
      break;
    case "O":
    case "0": {
      // the zero is the O drawn narrower
      const rx = ch === "O" ? 4.4 : 3.7;
      s.absellipse(rx, 5, rx, 5, 0, Math.PI * 2, false, 0);
      hole().absellipse(rx, 5, rx - 2.7, 2.5, 0, Math.PI * 2, true, 0);
      break;
    }
    case "U":
      s.moveTo(0, 10);
      s.lineTo(0, 4.2);
      s.absellipse(4.15, 4.2, 4.15, 4.2, Math.PI, Math.PI * 2, false, 0);
      s.lineTo(8.3, 10);
      s.lineTo(5.5, 10);
      s.lineTo(5.5, 4.2);
      s.absellipse(4.15, 4.2, 1.35, 1.6, 0, Math.PI, true, 0);
      s.lineTo(2.8, 10);
      s.closePath();
      break;
    case "D": {
      s.moveTo(0, 0);
      s.lineTo(3.6, 0);
      s.absellipse(3.6, 5, 4.6, 5, -Math.PI / 2, Math.PI / 2, false, 0);
      s.lineTo(0, 10);
      s.closePath();
      const bowl = hole();
      bowl.moveTo(2.8, 2.5);
      bowl.lineTo(3.6, 2.5);
      bowl.absellipse(3.6, 5, 2.0, 2.5, -Math.PI / 2, Math.PI / 2, false, 0);
      bowl.lineTo(2.8, 7.5);
      bowl.closePath();
      break;
    }
    case "4":
      poly(s, [4.4, 0, 7.1, 0, 7.1, 2.2, 8.4, 2.2, 8.4, 4.6, 7.1, 4.6, 7.1, 10, 4.6, 10, 0, 4.6, 0, 2.2, 4.4, 2.2]);
      poly(hole(), [2.2, 4.6, 4.4, 4.6, 4.4, 7.2]);
      break;
    default:
      return null;
  }
  return s;
};

const FIRE_VERT = /* glsl */ `
uniform float uT;
varying vec3 vW;
varying vec3 vN;
void main() {
  vec3 p = position;
  float k = sin(p.x * 4.0 + uT * 3.0) * sin(p.y * 3.5 - uT * 2.0) * sin(p.z * 4.2 + uT * 2.5);
  p += normal * k * 0.09;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const FIRE_FRAG = /* glsl */ `
uniform float uT;
uniform float uBurn;
uniform float uFlash;
uniform vec3 uC;
varying vec3 vW;
varying vec3 vN;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
void main() {
  vec3 q = vW - uC;
  float n = noise(q * 1.6 + vec3(0.0, -uT * 1.2, 0.0)) * 0.65 + noise(q * 3.4 + 7.0) * 0.35;
  vec3 V = normalize(cameraPosition - vW);
  float rim = 1.0 - clamp(dot(normalize(vN), V), 0.0, 1.0);
  vec3 c = mix(vec3(1.0, 0.9, 0.2), vec3(1.0, 1.0, 0.82), uFlash);
  float f = n + rim * 0.45;
  c = mix(c, vec3(1.0, 0.6, 0.1), step(0.64, f));
  c = mix(c, vec3(0.92, 0.28, 0.06), step(0.8, f));
  float b = 1.0 - uBurn * 0.78;
  float g = n * 0.7 + rim * 0.5;
  vec3 soot = mix(vec3(0.12, 0.07, 0.08), vec3(0.3, 0.17, 0.19), step(0.56, n) * (1.0 - rim * 0.6));
  c = mix(c, vec3(1.0, 0.42, 0.08), step(b - 0.07, g));
  c = mix(c, soot, step(b, g));
  gl_FragColor = vec4(c, 1.0);
}
`;

const GROUND = "#e5402c";
const FOG = "#d8433d";
const SKY = "#b9a2ff";
const SUN = "#ffd6a8";
const CREAM = "#fff3e4";
const LETTER_FACE = "#fbeeff";
const LETTER_SIDE = "#b596ff";
/** Rows of letters, back row first: `size` scales the 10-unit-tall letterforms, `z` is the row's depth. */
export type YardRows = { text: string; size: number; z: number }[];
const NAME: YardRows = [{ text: "BHAVYE", size: 0.16, z: 0 }];

/** The capture hook QA turns on before mount (`window.__tbProbe = true`). */
type Probe = { car: Car; world: World; info: THREE.WebGLInfo; paused: boolean; step: (ms: number) => string };

export const mountToybox = (root: HTMLElement, rows: YardRows = NAME): (() => void) => {
  const host = root.querySelector<HTMLElement>(".tb-gl");
  if (!host) return () => {};
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: !webglSoftware, powerPreference: "high-performance" });
  } catch {
    // No WebGL: the red field and the copy still stand on their own.
    return () => {};
  }
  // A software rasteriser (no usable GPU) pays CPU time for every fragment: there the yard draws at 0.6 of
  // the canvas's pixels (the browser scales it up) and without the 2048 px shadow pass. Measured on
  // SwiftShader, 2026-12-18: 5 fps at 1440x900 and 13 on a phone before; see `webglSoftware`.
  renderer.setPixelRatio(webglSoftware ? 0.6 : Math.min(devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = !webglSoftware;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.className = "tb-canvas";
  host.appendChild(canvas);

  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => {
    trash.push(x);
    return x;
  };
  const rand = rng(7);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FOG);
  scene.fog = new THREE.Fog(FOG, 30, 80);

  /* ---------- materials + geometry helpers ---------- */
  const matCache: Record<string, THREE.MeshStandardMaterial> = {};
  const mat = (color: string, flat = false, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const k = color + flat + JSON.stringify(extra);
    let m = matCache[k];
    if (!m) m = matCache[k] = keep(new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, flatShading: flat, ...extra }));
    return m;
  };
  const geoCache: Record<string, THREE.BufferGeometry> = {};
  /** Bevelled toy block, centred. */
  const chunk = (w: number, h: number, d: number, r = 0.06) => {
    const k = [w, h, d, r].join(",");
    const hit = geoCache[k];
    if (hit) return hit;
    const b = Math.min(r, w / 4, h / 4, d / 4);
    const iw = w - 2 * b,
      ih = h - 2 * b,
      rr = Math.min(b, iw / 2, ih / 2) * 0.9;
    const x0 = -iw / 2,
      y0 = -ih / 2;
    const s = new THREE.Shape();
    s.moveTo(x0 + rr, y0);
    s.lineTo(x0 + iw - rr, y0);
    s.quadraticCurveTo(x0 + iw, y0, x0 + iw, y0 + rr);
    s.lineTo(x0 + iw, y0 + ih - rr);
    s.quadraticCurveTo(x0 + iw, y0 + ih, x0 + iw - rr, y0 + ih);
    s.lineTo(x0 + rr, y0 + ih);
    s.quadraticCurveTo(x0, y0 + ih, x0, y0 + ih - rr);
    s.lineTo(x0, y0 + rr);
    s.quadraticCurveTo(x0, y0, x0 + rr, y0);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 3 });
    g.translate(0, 0, -(d - 2 * b) / 2);
    return (geoCache[k] = keep(g));
  };
  const geo = <T extends THREE.BufferGeometry>(g: T) => keep(g);
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, shadow = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const merge = (parts: THREE.BufferGeometry[]) => {
    const pos: number[] = [],
      nor: number[] = [];
    for (const p of parts) {
      const n = p.index ? p.toNonIndexed() : p;
      pos.push(...(n.getAttribute("position").array as Float32Array));
      nor.push(...(n.getAttribute("normal").array as Float32Array));
      if (n !== p) n.dispose();
      p.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    return geo(g);
  };
  const canvasTex = (size: number, draw: (c: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = size;
    const c = cv.getContext("2d");
    if (c) draw(c);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return keep(t);
  };

  /* ---------- light ---------- */
  scene.add(new THREE.HemisphereLight(SKY, GROUND, 1.25));
  const sun = new THREE.DirectionalLight(SUN, 2.7);
  const SUN_DIR = new THREE.Vector3(-0.42, 1, 0.7).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const flash = new THREE.PointLight("#ffab3d", 0, 14, 1.6);
  scene.add(flash);

  /* ---------- ground: red pavers, grass, leaves, water ---------- */
  const pave = canvasTex(256, (c) => {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 256, 256);
    const r = rng(3);
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const v = 236 + Math.floor(r() * 16);
        c.fillStyle = `rgb(${v},${v - 4},${v - 4})`;
        c.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
      }
    c.fillStyle = "rgba(120,20,20,0.10)";
    for (let i = 0; i <= 4; i++) {
      c.fillRect(i * 64 - 1, 0, 2, 256);
      c.fillRect(0, i * 64 - 1, 256, 2);
    }
  });
  pave.wrapS = pave.wrapT = THREE.RepeatWrapping;
  pave.repeat.set(40, 40);
  put(geo(new THREE.PlaneGeometry(160, 160)), keep(new THREE.MeshStandardMaterial({ color: GROUND, map: pave, roughness: 0.95 })), 0, 0, 0, scene, false).rotation.x =
    -Math.PI / 2;

  put(geo(new THREE.PlaneGeometry(160, 50)), mat("#5640b8", false, { roughness: 0.25, metalness: 0.15 }), 0, -0.25, -38, scene, false).rotation.x = -Math.PI / 2;
  put(geo(new THREE.BoxGeometry(160, 0.5, 0.8)), mat("#c95a4a"), 0, 0, -13.2, scene, false);

  // grass: a dark under-blob with instanced tufts on it
  const blade = new THREE.ConeGeometry(0.06, 0.55, 3);
  const tuftParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const b = blade.clone();
    b.translate(0, 0.27, 0);
    b.rotateX((rand() - 0.5) * 0.7);
    b.rotateZ((rand() - 0.5) * 0.7);
    b.translate((rand() - 0.5) * 0.22, 0, (rand() - 0.5) * 0.22);
    tuftParts.push(b);
  }
  blade.dispose();
  const GRASS = ["#8f6326", "#b88634", "#6e4520", "#a5702c"];
  const patches: [number, number, number, number][] = [
    [-10.5, 7.2, 4.2, 2.6],
    [10.8, 6.8, 3.6, 2.4],
    [-5.5, -8.2, 3.8, 2.0],
    [5.4, -8.6, 4.2, 2.1],
    [-13.5, -2.5, 2.6, 3.6],
    [13.6, -1.6, 2.4, 3.4],
    [0.5, 10.6, 3.2, 1.6],
  ];
  const tufts = keep(new THREE.InstancedMesh(merge(tuftParts), mat("#ffffff", true), patches.reduce((s, p) => s + Math.round(p[2] * p[3] * 9), 0)));
  tufts.castShadow = true;
  tufts.receiveShadow = true;
  const m4 = new THREE.Matrix4(),
    q4 = new THREE.Quaternion(),
    s4 = new THREE.Vector3(),
    p4 = new THREE.Vector3(),
    e4 = new THREE.Euler();
  const col = new THREE.Color();
  let ti = 0;
  for (const [cx, cz, rx, rz] of patches) {
    const blob = new THREE.Shape();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2,
        k = 1 + (rand() - 0.5) * 0.18;
      const x = cx + Math.cos(a) * rx * k,
        z = cz + Math.sin(a) * rz * k;
      if (i === 0) blob.moveTo(x, -z);
      else blob.lineTo(x, -z);
    }
    put(geo(new THREE.ShapeGeometry(blob)), mat("#6a3a1c"), 0, 0.01, 0, scene, false).rotation.x = -Math.PI / 2;
    const n = Math.round(rx * rz * 9);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2,
        d = Math.sqrt(rand()) * 0.95;
      p4.set(cx + Math.cos(a) * rx * d, 0, cz + Math.sin(a) * rz * d);
      q4.setFromEuler(e4.set(0, rand() * Math.PI * 2, 0));
      const sc = 0.75 + rand() * 0.65 - d * 0.25;
      s4.set(sc, sc * (0.8 + rand() * 0.5), sc);
      tufts.setMatrixAt(ti, m4.compose(p4, q4, s4));
      tufts.setColorAt(ti, col.set(GRASS[Math.floor(rand() * GRASS.length)]!));
      ti++;
    }
  }
  scene.add(tufts);

  // leaves and pebbles scattered on the pavers
  const LEAF = ["#a8261c", "#c44a22", "#8a2a1f", "#d6782e"];
  const leaves = keep(new THREE.InstancedMesh(geo(new THREE.BoxGeometry(0.16, 0.02, 0.1)), mat("#ffffff"), 240));
  for (let i = 0; i < 240; i++) {
    const a = rand() * Math.PI * 2,
      d = Math.sqrt(rand());
    p4.set(Math.cos(a) * 15 * d, 0.012, Math.sin(a) * 10 * d);
    q4.setFromEuler(e4.set(0, rand() * Math.PI, 0));
    leaves.setMatrixAt(i, m4.compose(p4, q4, s4.set(1, 1, 1)));
    leaves.setColorAt(i, col.set(LEAF[i % LEAF.length]!));
  }
  leaves.receiveShadow = true;
  scene.add(leaves);
  const pebbles = keep(new THREE.InstancedMesh(geo(new THREE.IcosahedronGeometry(0.13, 0)), mat("#e9dcff", true), 34));
  for (let i = 0; i < 34; i++) {
    const a = rand() * Math.PI * 2,
      d = 0.35 + Math.sqrt(rand()) * 0.65;
    p4.set(Math.cos(a) * 14 * d, 0.04, Math.sin(a) * 9.5 * d);
    q4.setFromEuler(e4.set(rand(), rand(), rand()));
    const sc = 0.6 + rand() * 0.8;
    pebbles.setMatrixAt(i, m4.compose(p4, q4, s4.set(sc, sc * 0.7, sc)));
  }
  pebbles.castShadow = true;
  pebbles.receiveShadow = true;
  scene.add(pebbles);

  /* ---------- props: trees, lanterns, benches, stairs ---------- */
  const carProps: Circle[] = [];
  const statics: Body[] = [];
  const tree = (x: number, z: number, s: number, hue: string[]) => {
    const g = new THREE.Group();
    put(geo(new THREE.CylinderGeometry(0.15 * s, 0.24 * s, 1.7 * s, 6)), mat("#5b2d1f", true), 0, 0.85 * s, 0, g);
    const blobs: [number, number, number, number][] = [
      [0, 2.3, 0, 1.15],
      [0.75, 2.0, 0.25, 0.8],
      [-0.7, 2.05, -0.15, 0.85],
      [0.1, 2.95, -0.2, 0.8],
      [-0.2, 1.95, 0.6, 0.7],
    ];
    blobs.forEach(([bx, by, bz, br], i) => {
      put(geo(new THREE.IcosahedronGeometry(br * s, 1)), mat(hue[i % hue.length]!, true), bx * s, by * s, bz * s, g).rotation.set(rand() * 3, rand() * 3, 0);
    });
    g.position.set(x, 0, z);
    scene.add(g);
    carProps.push([x, z, 0.35 * s]);
    statics.push(box([x, 0.85 * s, z], [0.24 * s, 0.85 * s, 0.24 * s], 0, PROP));
  };
  const CORAL = ["#ff6a4d", "#f2553f", "#ff8457"],
    OCHRE = ["#e98b35", "#d27228", "#f3a043"];
  tree(-11.6, -6.4, 1.05, CORAL);
  tree(-7.8, -9.6, 0.9, OCHRE);
  tree(9.6, -8.8, 1.1, OCHRE);
  tree(12.4, -3.2, 0.85, CORAL);
  tree(-13.2, 3.2, 0.9, OCHRE);
  tree(13.0, 4.6, 0.95, CORAL);

  const glow = keep(new THREE.MeshBasicMaterial({ color: "#ffd57a" }));
  const lanternLights: THREE.PointLight[] = [];
  const lantern = (x: number, z: number, light: boolean) => {
    const g = new THREE.Group();
    const dark = mat("#3a1d2a");
    put(chunk(0.18, 1.7, 0.18, 0.04), dark, 0, 0.85, 0, g);
    put(chunk(0.5, 0.08, 0.5, 0.03), dark, 0, 1.72, 0, g);
    put(chunk(0.32, 0.42, 0.32, 0.03), glow, 0, 1.98, 0, g, false);
    for (const [px, pz] of [
      [-0.19, -0.19],
      [0.19, -0.19],
      [-0.19, 0.19],
      [0.19, 0.19],
    ] as const)
      put(chunk(0.06, 0.48, 0.06, 0.015), dark, px, 1.98, pz, g);
    put(geo(new THREE.ConeGeometry(0.38, 0.28, 4)), dark, 0, 2.36, 0, g).rotation.y = Math.PI / 4;
    if (light) {
      const l = new THREE.PointLight("#ffb257", 5, 6, 2);
      l.position.set(0, 1.98, 0);
      g.add(l);
      lanternLights.push(l);
    }
    g.position.set(x, 0, z);
    scene.add(g);
    carProps.push([x, z, 0.2]);
    statics.push(box([x, 0.85, z], [0.1, 0.85, 0.1], 0, PROP));
  };
  lantern(-8.6, -3.2, true);
  lantern(8.7, -3.6, false);
  lantern(-8.9, 4.4, false);
  lantern(9.0, 3.9, true);
  lantern(-2.9, -7.0, false);

  const bench = (x: number, z: number, yaw: number) => {
    const g = new THREE.Group();
    const wood = mat("#c8693a"),
      iron = mat("#3a1d2a");
    for (let i = 0; i < 3; i++) put(chunk(2.2, 0.08, 0.17, 0.03), wood, 0, 0.5, -0.2 + i * 0.2, g);
    for (let i = 0; i < 2; i++) put(chunk(2.2, 0.16, 0.07, 0.03), wood, 0, 0.78 + i * 0.22, -0.36, g).rotation.x = -0.12;
    for (const sx of [-0.9, 0.9]) {
      put(chunk(0.08, 0.5, 0.62, 0.02), iron, sx, 0.25, 0, g);
      put(chunk(0.08, 0.55, 0.08, 0.02), iron, sx, 0.78, -0.37, g);
    }
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    scene.add(g);
    for (const dx of [-0.8, 0, 0.8]) carProps.push([x + Math.cos(yaw) * dx, z - Math.sin(yaw) * dx, 0.35]);
    statics.push(box([x, 0.45, z], [1.1, 0.45, 0.4], 0, PROP, yaw));
  };
  bench(-0.6, -7.4, 0);
  bench(10.4, 0.2, -Math.PI / 2 + 0.15);

  const stone = mat("#e07a63"),
    stoneDark = mat("#c45f4e");
  for (let i = 0; i < 4; i++) put(chunk(3.4, 0.26, 0.9, 0.05), i % 2 ? stoneDark : stone, -9.5, 0.13 + i * 0.26, -10.4 - i * 0.62);
  for (const sx of [-11.35, -7.65]) put(chunk(0.34, 1.25, 3.1, 0.06), stoneDark, sx, 0.62, -11.3);
  for (let i = 0; i < 4; i++) put(chunk(3.4, 0.26, 0.9, 0.05), i % 2 ? stoneDark : stone, 6.5, 0.13 + i * 0.26, -10.6 - i * 0.62);
  for (const sx of [4.65, 8.35]) put(chunk(0.34, 1.25, 3.1, 0.06), stoneDark, sx, 0.62, -11.5);

  /* ---------- the name: chunky letters, each its own rigid body ---------- */
  const bodies: Body[] = [];
  const linked: { body: Body; mesh: THREE.Object3D }[] = [];
  const letters: { body: Body; face: THREE.MeshStandardMaterial; side: THREE.MeshStandardMaterial }[] = [];
  const STAGGER = [0.12, -0.16, 0.1, -0.12, 0.2, -0.1];
  const TILT = [0.07, -0.05, 0.06, -0.07, 0.05, -0.06];
  const laid = rows.map(({ text, size }) => {
    const gap = size * 1.25;
    const geos = Array.from(text).map((ch) => {
      const shape = glyph(ch);
      if (!shape) return null; // a space
      const g = new THREE.ExtrudeGeometry(shape, { depth: 2.6, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.42, bevelSegments: 3, curveSegments: 12 });
      g.scale(size, size, size);
      g.computeBoundingBox();
      g.center();
      return keep(g);
    });
    const width = geos.reduce((w, g) => w + (g?.boundingBox ? g.boundingBox.max.x - g.boundingBox.min.x : size * 4), 0) + gap * (geos.length - 1);
    return { geos, gap, width };
  });
  const rowW = Math.max(...laid.map((r) => r.width));
  const message = rows !== NAME;
  let li = 0;
  laid.forEach(({ geos, gap, width }, r) => {
    let lx = -width / 2;
    for (const g of geos) {
      if (!g?.boundingBox) {
        lx += rows[r]!.size * 4 + gap;
        continue;
      }
      const bb = g.boundingBox;
      const h: V = [(bb.max.x - bb.min.x) / 2, (bb.max.y - bb.min.y) / 2, (bb.max.z - bb.min.z) / 2];
      const face = keep(new THREE.MeshStandardMaterial({ color: LETTER_FACE, roughness: 0.6 }));
      const side = keep(new THREE.MeshStandardMaterial({ color: LETTER_SIDE, roughness: 0.7 }));
      const mesh = new THREE.Mesh(g, [face, side]);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      const body = box([lx + h[0], h[1], rows[r]!.z + STAGGER[li % 6]!], h, 2.2, LETTER, TILT[li % 6]!, true);
      bodies.push(body);
      linked.push({ body, mesh });
      letters.push({ body, face, side });
      lx += h[0] * 2 + gap;
      li++;
    }
  });

  /* ---------- crates ---------- */
  const crateTex = canvasTex(128, (c) => {
    c.fillStyle = "#e08a45";
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = "#f2a35c";
    for (let i = 0; i < 4; i++) c.fillRect(16, 16 + i * 25, 96, 20);
    c.strokeStyle = "#9c4a24";
    c.lineWidth = 16;
    c.strokeRect(8, 8, 112, 112);
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(14, 114);
    c.lineTo(114, 14);
    c.stroke();
  });
  const crateMat = keep(new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.85 }));
  const CS = 0.74;
  const crateGeo = geo(new THREE.BoxGeometry(CS, CS, CS));
  const crate = (x: number, y: number, z: number, yaw: number) => {
    const mesh = put(crateGeo, crateMat, x, y, z);
    const body = box([x, y, z], [CS / 2, CS / 2, CS / 2], 0.9, CRATE, yaw, true);
    bodies.push(body);
    linked.push({ body, mesh });
  };
  const h0 = CS / 2;
  crate(-3.9, h0, 2.3, 0.1);
  crate(-3.1, h0, 2.3, -0.05);
  crate(-3.5, h0 * 3 + 0.002, 2.3, 0.3);
  crate(3.3, h0, 2.0, 0.15);
  crate(4.15, h0, 2.15, -0.1);
  crate(-8.8, h0, 0.6, 0.6);
  crate(8.7, h0, 0.9, -0.3);
  const syncBodies = () => {
    for (const { body, mesh } of linked) {
      mesh.position.set(body.p[0], body.p[1], body.p[2]);
      mesh.quaternion.set(body.q[0], body.q[1], body.q[2], body.q[3]);
    }
  };
  syncBodies();

  /* ---------- the toy car ---------- */
  const carRoot = new THREE.Group();
  const carBody = new THREE.Group();
  carRoot.add(carBody);
  const yellow = mat("#ffc21f"),
    cream = mat("#fff2da"),
    ink = mat("#2a1730"),
    tyre = mat("#2b1d2d");
  put(chunk(1.16, 0.4, 1.9, 0.13), yellow, 0, 0.47, 0, carBody);
  put(chunk(0.96, 0.44, 0.98, 0.13), cream, 0, 0.86, -0.18, carBody);
  put(chunk(0.99, 0.24, 0.64, 0.06), ink, 0, 0.9, -0.15, carBody, false);
  put(chunk(0.82, 0.24, 0.1, 0.03), ink, 0, 0.9, 0.29, carBody, false);
  put(chunk(1.22, 0.16, 0.2, 0.06), ink, 0, 0.32, 0.95, carBody);
  put(chunk(1.22, 0.16, 0.2, 0.06), ink, 0, 0.32, -0.95, carBody);
  put(chunk(0.46, 0.05, 0.9, 0.02), mat("#ff5a3c"), 0, 0.68, 0.38, carBody, false);
  for (const sx of [-0.36, 0.36]) {
    put(chunk(0.2, 0.12, 0.06, 0.02), glow, sx, 0.5, 0.96, carBody, false);
    put(chunk(0.18, 0.1, 0.06, 0.02), mat("#ff3d3d", false, { emissive: "#c01818" }), sx, 0.5, -0.96, carBody, false);
  }
  put(geo(new THREE.CylinderGeometry(0.018, 0.018, 0.6, 5)), ink, 0.32, 1.35, -0.45, carBody, false);
  const ball = put(geo(new THREE.IcosahedronGeometry(0.08, 1)), mat("#ff5a3c", true), 0.32, 1.66, -0.45, carBody, false);
  const wheelGeo = geo(new THREE.CylinderGeometry(0.29, 0.29, 0.26, 14));
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = geo(new THREE.CylinderGeometry(0.12, 0.12, 0.28, 8));
  hubGeo.rotateZ(Math.PI / 2);
  const wheels: THREE.Group[] = [],
    steerers: THREE.Group[] = [];
  for (const [wx, wz] of [
    [-0.6, 0.62],
    [0.6, 0.62],
    [-0.6, -0.62],
    [0.6, -0.62],
  ] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.29, wz);
    const spin = new THREE.Group();
    put(wheelGeo, tyre, 0, 0, 0, spin);
    put(hubGeo, cream, 0, 0, 0, spin, false);
    pivot.add(spin);
    carRoot.add(pivot);
    wheels.push(spin);
    if (wz > 0) steerers.push(pivot);
  }
  scene.add(carRoot);

  const car: Car = { x: 0, z: LOOP.cz + LOOP.rz, yaw: Math.PI / 2, speed: 0, steer: 0, yawRate: 0 };
  const carPhys = box([car.x, 0.46, car.z], [0.6, 0.38, 1.0], 0, CAR_KIND);
  const world: World = { bodies, statics, car: carPhys, acc: 0, carJ: [0, 0, 0], crash: null };

  /* ---------- tap target marker ---------- */
  const markerMat = keep(new THREE.MeshBasicMaterial({ color: CREAM, transparent: true, opacity: 0, depthWrite: false }));
  const marker = new THREE.Mesh(geo(new THREE.RingGeometry(0.34, 0.5, 32)), markerMat);
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.03;
  scene.add(marker);

  /* ---------- explosions ---------- */
  const scorchTex = canvasTex(256, (c) => {
    const r = rng(11);
    const blot = (x: number, y: number, rad: number, a: number) => {
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(18,8,10,${a})`);
      g.addColorStop(0.6, `rgba(28,10,12,${a * 0.75})`);
      g.addColorStop(1, "rgba(28,10,12,0)");
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, rad, 0, Math.PI * 2);
      c.fill();
    };
    blot(128, 128, 92, 0.92);
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2,
        d = 40 + r() * 50;
      blot(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 16 + r() * 26, 0.7);
    }
    c.strokeStyle = "rgba(18,8,10,0.55)";
    c.lineCap = "round";
    for (let i = 0; i < 18; i++) {
      const a = r() * Math.PI * 2,
        d0 = 60 + r() * 20,
        d1 = d0 + 20 + r() * 34;
      c.lineWidth = 3 + r() * 5;
      c.beginPath();
      c.moveTo(128 + Math.cos(a) * d0, 128 + Math.sin(a) * d0);
      c.lineTo(128 + Math.cos(a) * d1, 128 + Math.sin(a) * d1);
      c.stroke();
    }
  });
  const scorchGeo = geo(new THREE.PlaneGeometry(1, 1));
  const lobeGeo = geo(new THREE.IcosahedronGeometry(1, 3));
  const emberGeo = geo(new THREE.BoxGeometry(0.15, 0.1, 0.15));
  const puffGeo = geo(new THREE.IcosahedronGeometry(1, 1));
  type Blob = { mesh: THREE.Mesh; o: THREE.Vector3; r: number };
  type Boom = {
    t: number;
    c: THREE.Vector3;
    fire: THREE.Group;
    lobes: Blob[];
    smoke: Blob[];
    fireMat: THREE.ShaderMaterial;
    smokeMat: THREE.ShaderMaterial;
    scorch: THREE.Mesh;
    scorchMat: THREE.MeshBasicMaterial;
    embers: THREE.InstancedMesh;
    emberMat: THREE.MeshStandardMaterial;
    ember: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; down: boolean }[];
    puffs: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; ph: number }[];
    fireGone: boolean;
  };
  const booms: Boom[] = [];
  const fireMaterial = (burn: number) =>
    new THREE.ShaderMaterial({
      vertexShader: FIRE_VERT,
      fragmentShader: FIRE_FRAG,
      uniforms: { uT: { value: 0 }, uBurn: { value: burn }, uFlash: { value: 1 }, uC: { value: new THREE.Vector3() } },
    });
  const scorchMaterial = () =>
    keep(new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const emberMaterial = () => keep(new THREE.MeshStandardMaterial({ color: "#2b1714", emissive: "#ff8a24", emissiveIntensity: 2.2, roughness: 0.9 }));
  const SOOT_FACE = new THREE.Color("#5e4552"),
    SOOT_SIDE = new THREE.Color("#3e2a44");
  let boomSeed = 1;
  let shake = 0;
  const boom = (at: V, power: number) => {
    const r = rng(boomSeed++);
    const c = new THREE.Vector3(at[0], 0, at[2]);
    const fireMat = fireMaterial(0),
      smokeMat = fireMaterial(1.25);
    fireMat.uniforms.uC!.value.copy(c);
    smokeMat.uniforms.uC!.value.copy(c);
    const fire = new THREE.Group();
    fire.position.set(c.x, 1.05, c.z);
    scene.add(fire);
    const lobes: Blob[] = [];
    for (let i = 0; i < 10; i++) {
      const a = r() * Math.PI * 2,
        el = (r() - 0.3) * 1.2,
        d = i === 0 ? 0 : 0.45 + r() * 0.5;
      const o = new THREE.Vector3(Math.cos(a) * Math.cos(el) * d, Math.sin(el) * d * 0.8 + (i === 0 ? 0.1 : 0), Math.sin(a) * Math.cos(el) * d);
      const mesh = new THREE.Mesh(lobeGeo, fireMat);
      mesh.position.copy(o);
      fire.add(mesh);
      lobes.push({ mesh, o, r: i === 0 ? 0.95 : 0.5 + r() * 0.35 });
    }
    const smoke: Blob[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + r();
      const o = new THREE.Vector3(Math.cos(a) * 0.55, 0.4 + r() * 0.5, Math.sin(a) * 0.55);
      const mesh = new THREE.Mesh(lobeGeo, smokeMat);
      mesh.scale.setScalar(0.001);
      mesh.position.copy(o);
      fire.add(mesh);
      smoke.push({ mesh, o, r: 0.5 + r() * 0.3 });
    }
    const scorchMat = scorchMaterial();
    const scorch = new THREE.Mesh(scorchGeo, scorchMat);
    scorch.rotation.set(-Math.PI / 2, 0, r() * Math.PI * 2);
    scorch.position.set(c.x, 0.02 + booms.length * 0.001, c.z);
    scorch.scale.setScalar(0.001);
    scorch.renderOrder = 1;
    scene.add(scorch);
    const emberMat = emberMaterial();
    const N = 18;
    const embers = new THREE.InstancedMesh(emberGeo, emberMat, N);
    embers.castShadow = true;
    const ember: Boom["ember"] = [];
    for (let i = 0; i < N; i++) {
      const a = r() * Math.PI * 2,
        up = 4 + r() * 6,
        out = 2 + r() * 5;
      ember.push({
        p: new THREE.Vector3(c.x, 0.8, c.z),
        v: new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out),
        r: new THREE.Euler(r() * 3, r() * 3, r() * 3),
        w: new THREE.Vector3((r() - 0.5) * 14, (r() - 0.5) * 14, (r() - 0.5) * 14),
        down: false,
      });
    }
    scene.add(embers);
    const puffs: Boom["puffs"] = [];
    for (let i = 0; i < 4; i++) {
      const pm = keep(new THREE.MeshBasicMaterial({ color: "#4a3438", transparent: true, opacity: 0, depthWrite: false }));
      const mesh = new THREE.Mesh(puffGeo, pm);
      mesh.visible = false;
      scene.add(mesh);
      puffs.push({ mesh, mat: pm, ph: i / 4 });
    }
    booms.push({ t: 0, c, fire, lobes, smoke, fireMat, smokeMat, scorch, scorchMat, embers, emberMat, ember, puffs, fireGone: false });
    // the blast itself
    explode(world, [c.x, 0.4, c.z], 4.4, 4.5 + power * 0.6, boomSeed * 31);
    for (const { body, face, side } of letters) {
      const d = Math.hypot(body.p[0] - c.x, body.p[2] - c.z);
      if (d < 3.4) {
        const k = (1 - d / 3.4) * 0.6;
        face.color.lerp(SOOT_FACE, k);
        side.color.lerp(SOOT_SIDE, k);
      }
    }
    if (!still) shake = Math.min(0.45, 0.12 + power * 0.03);
    if (booms.length > 14) {
      // keep the yard from filling up forever: the oldest scorch leaves the record
      const old = booms.shift();
      if (old) {
        scene.remove(old.scorch, old.embers);
        for (const p of old.puffs) scene.remove(p.mesh);
        old.embers.dispose();
      }
    }
  };

  const updateBooms = (dt: number) => {
    let flashI = 0;
    for (const b of booms) {
      b.t += dt;
      const f = fireball(b.t);
      if (!b.fireGone) {
        b.fireMat.uniforms.uT!.value = b.t;
        b.fireMat.uniforms.uBurn!.value = f.burn;
        b.fireMat.uniforms.uFlash!.value = f.flash;
        b.smokeMat.uniforms.uT!.value = b.t;
        const S = 1.7 * f.scale;
        b.lobes.forEach((L, i) => {
          const wob = 1 + 0.07 * Math.sin(b.t * 9 + i * 1.7);
          L.mesh.scale.setScalar(Math.max(0.001, S * L.r * wob));
          L.mesh.position.copy(L.o).multiplyScalar(S);
        });
        const rise = Math.max(0, b.t - 0.8) * 1.6;
        const k = 0.35 + 0.75 * f.smoke;
        for (const L of b.smoke) {
          L.mesh.scale.setScalar(Math.max(0.001, 0.95 * L.r * f.smoke));
          L.mesh.position.set(L.o.x * k, L.o.y * k + 0.3 + rise * 0.8, L.o.z * k);
        }
        if (f.done) {
          b.fireGone = true;
          scene.remove(b.fire);
          b.fireMat.dispose();
          b.smokeMat.dispose();
        }
        flashI = Math.max(flashI, b.t < 1.2 ? Math.max(f.flash, 0.55 * f.scale * (1 - f.burn)) : 0);
        if (flashI > 0 && b.t < 1.2) flash.position.set(b.c.x, 1.8, b.c.z);
      }
      // the scorch spreads under the fireball, then stays
      if (b.t < 1.5) {
        b.scorch.scale.setScalar(b.t < 0.35 ? 0.001 : 3.4 * (0.55 + 0.45 * clamp((b.t - 0.35) / 0.8)));
        b.scorchMat.opacity = clamp((b.t - 0.35) / 0.5);
      }
      // embers: thrown, land, cool and stay
      if (b.t < 4) {
        for (let i = 0; i < b.ember.length; i++) {
          const e = b.ember[i]!;
          if (!e.down) {
            e.v.y -= TB.g * dt;
            e.p.addScaledVector(e.v, dt);
            e.r.x += e.w.x * dt;
            e.r.y += e.w.y * dt;
            e.r.z += e.w.z * dt;
            if (e.p.y < 0.05) {
              e.p.y = 0.05;
              e.down = true;
              e.r.x = 0;
              e.r.z = 0;
            }
          }
          q4.setFromEuler(e.r);
          b.embers.setMatrixAt(i, m4.compose(e.p, q4, s4.set(1, 1, 1)));
        }
        b.embers.instanceMatrix.needsUpdate = true;
        b.emberMat.emissiveIntensity = 2.2 * Math.max(0, 1 - b.t / 3.5);
      }
      // a few lazy puffs of smoke off the scorch for a while
      if (b.t < 8.1)
        for (const p of b.puffs) {
          const life = b.t - 1.0 - p.ph * 1.2;
          const alive = life > 0 && b.t < 8;
          p.mesh.visible = alive;
          if (!alive) continue;
          const u = (life % 2.4) / 2.4;
          p.mesh.position.set(b.c.x + Math.sin(p.ph * 9 + life) * 0.3, 0.3 + u * 2.2, b.c.z + Math.cos(p.ph * 7) * 0.3);
          p.mesh.scale.setScalar(0.25 + u * 0.55);
          p.mat.opacity = 0.55 * Math.sin(Math.PI * u) * clamp((8 - b.t) / 2);
        }
    }
    flash.intensity = flashI * 90;
  };

  /* ---------- camera ---------- */
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 220);
  const HOME = new THREE.Vector3(0, 0.6, 0.2);
  const camTarget = HOME.clone();
  const camGoal = new THREE.Vector3();
  let EL = (46 * Math.PI) / 180;
  let YAWC = (10 * Math.PI) / 180;
  let dist = 18;
  const probeCam = new THREE.PerspectiveCamera();
  const ndcCar = new THREE.Vector3();
  const fit = () => {
    const W = Math.max(1, root.clientWidth),
      H = Math.max(1, root.clientHeight);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    // An upright phone gets the lens a square frame has across (a taller field of
    // view) and a steeper look down. A fixed 30-degree lens is 14 degrees across on
    // a phone: fitting the yard into that stood the camera 64 units off, and the
    // yard was a band across the middle of an empty screen.
    const tall = clamp((1 - camera.aspect) / 0.5);
    camera.fov = (360 / Math.PI) * Math.atan(Math.tan(Math.PI / 12) / Math.min(camera.aspect, 1));
    EL = ((46 + 14 * tall) * Math.PI) / 180;
    // a three-quarter yaw slides the name sideways in a tall frame, so stand square there
    YAWC = (clamp((camera.aspect - 0.8) * 1.5) * 10 * Math.PI) / 180;
    // A message yard (the 404) has more letters, in two rows: on a phone, whose lower half is
    // the page's copy, they stand higher in the frame.
    HOME.z = 0.2 + (message ? 1.9 * tall : 0);
    const tanH = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    const frac = camera.aspect >= 1.2 ? 0.66 : 0.78 + 0.04 * tall;
    // squarish frames also fit the demo loop across, so the car never drags the name
    // off-screen; on a phone the name fills the width and the camera follows the car
    const span = Math.max(rowW / frac, camera.aspect < 1.2 ? 2 * (LOOP.rx + 1.3) * (1 - tall) : 0);
    dist = Math.max(14, span / (2 * tanH));
    camera.far = dist * 4 + 60;
    camera.updateProjectionMatrix();
    probeCam.copy(camera);
    const fog = scene.fog as THREE.Fog;
    fog.near = dist * 1.05;
    fog.far = dist * 2.6 + 20;
    const half = Math.max(16, dist * 0.62);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -half;
    sc.right = sc.top = half;
    sc.near = 1;
    sc.far = 90;
    sc.updateProjectionMatrix();
  };
  fit();
  const placeCamera = (dt: number, t: number) => {
    // narrow frames hold the whole name and let the car roam more
    // a message has to be read whole, so its yard follows the car less (the edge guard below still applies)
    const fx = clamp((camera.aspect - 0.6) * 0.5, 0.08, 0.45) * (message ? 0.3 : 1);
    camGoal.set(HOME.x + (car.x - HOME.x) * fx, HOME.y, HOME.z + (car.z - HOME.z) * 0.45);
    // keep the car itself comfortably inside the frame
    probeCam.position.set(camGoal.x + Math.sin(YAWC) * Math.cos(EL) * dist, camGoal.y + Math.sin(EL) * dist, camGoal.z + Math.cos(YAWC) * Math.cos(EL) * dist);
    probeCam.lookAt(camGoal);
    probeCam.updateMatrixWorld();
    ndcCar.set(car.x, 0.5, car.z).project(probeCam);
    camGoal.z += Math.max(0, -0.62 - ndcCar.y) * dist * 0.35 - Math.max(0, ndcCar.y - 0.7) * dist * 0.35;
    camGoal.x += Math.max(0, ndcCar.x - 0.78) * dist * 0.4 - Math.max(0, -0.78 - ndcCar.x) * dist * 0.4;
    if (dt > 0) camTarget.lerp(camGoal, damp(dt, 0.6));
    camera.position.set(camTarget.x + Math.sin(YAWC) * Math.cos(EL) * dist, camTarget.y + Math.sin(EL) * dist, camTarget.z + Math.cos(YAWC) * Math.cos(EL) * dist);
    camera.lookAt(camTarget);
    if (shake > 0.001) {
      camera.position.x += Math.sin(t * 61) * shake;
      camera.position.y += Math.sin(t * 47 + 1) * shake * 0.7;
      shake *= Math.exp(-dt / 0.22);
    }
    sun.target.position.copy(camTarget);
    sun.position.copy(camTarget).addScaledVector(SUN_DIR, 40);
  };
  placeCamera(0, 0);

  /* ---------- every program a crash needs, compiled now rather than on the first crash ---------- */
  // The fire holder stays for the life of the page (see the header).
  const fireHolder = keep(fireMaterial(0));
  const warm = [new THREE.Mesh(lobeGeo, fireHolder), new THREE.Mesh(scorchGeo, scorchMaterial()), new THREE.InstancedMesh(emberGeo, emberMaterial(), 1)];
  warm[2]!.castShadow = true;
  for (const mesh of warm) mesh.position.set(0, -5, 0);
  scene.add(...warm);
  // Compiled off the main thread where the browser can (KHR_parallel_shader_compile):
  // a blocking compile was a 125 ms frame in the middle of the route's fade-in.
  // The first render then only adds the shadow pass's few depth programs.
  let ready = false;
  let alive = true;
  const warmUp = () => {
    if (!alive) return;
    renderer.render(scene, camera);
    scene.remove(...warm);
    (warm[2] as THREE.InstancedMesh).dispose();
    ready = true;
    kick();
  };
  const compiled = renderer.compileAsync(scene, camera).then(warmUp, warmUp);

  /* ---------- input ---------- */
  const IDLE = 4;
  let clock = 0;
  let lastInput = -IDLE;
  let lastBoom = -10;
  let roll = 0,
    pitch = 0,
    prevSpeed = 0,
    bob = 0,
    bobV = 0;
  let tapGoal: THREE.Vector3 | null = null;
  let raf = 0;
  let last = performance.now();
  let calm = 0;

  // The yard is the whole page: the keys drive unless something else on it
  // (the header's buttons) has focus.
  const active = () => {
    const el = document.activeElement;
    return !el || el === document.body || root.contains(el);
  };
  const DRIVE = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"];
  const keys = new Set<string>();
  const onKeyDown = (e: KeyboardEvent) => {
    if (!DRIVE.includes(e.code) || !active() || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    keys.add(e.code);
    lastInput = clock;
    tapGoal = null;
    kick();
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
  // The touch buttons (Game.vue, `data-drive`) hold the same keys down while a
  // finger is on them; each is its own pointer, so steering and gas together work.
  const pads = [...root.querySelectorAll<HTMLElement>("[data-drive]")];
  const onPadDown = (e: PointerEvent) => {
    const pad = e.currentTarget as HTMLElement;
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    pad.classList.add("tb-pad-down");
    keys.add(pad.dataset.drive!);
    lastInput = clock;
    tapGoal = null;
    kick();
  };
  const onPadUp = (e: PointerEvent) => {
    const pad = e.currentTarget as HTMLElement;
    pad.classList.remove("tb-pad-down");
    keys.delete(pad.dataset.drive!);
  };
  const onBlur = () => {
    keys.clear();
    for (const pad of pads) pad.classList.remove("tb-pad-down");
  };
  let down: { x: number; y: number; t: number } | null = null;
  const ray = new THREE.Raycaster(),
    ndc = new THREE.Vector2(),
    hit = new THREE.Vector3(),
    floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const onDown = (e: PointerEvent) => {
    if (e.target === canvas) down = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  const onUp = (e: PointerEvent) => {
    const d = down;
    down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 600) return;
    const r = root.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(floor, hit)) {
      tapGoal = hit.clone();
      lastInput = clock;
      kick();
    }
  };
  addEventListener("keydown", onKeyDown);
  addEventListener("keyup", onKeyUp);
  addEventListener("blur", onBlur);
  root.addEventListener("pointerdown", onDown);
  root.addEventListener("pointerup", onUp);
  for (const pad of pads) {
    pad.addEventListener("pointerdown", onPadDown);
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) pad.addEventListener(type, onPadUp);
  }

  /* ---------- loop ---------- */
  const update = (dt: number) => {
    clock += dt;
    const kd = (a: string, b: string) => (keys.has(a) || keys.has(b) ? 1 : 0);
    let throttle = kd("ArrowUp", "KeyW") - kd("ArrowDown", "KeyS");
    let turn = kd("ArrowLeft", "KeyA") - kd("ArrowRight", "KeyD");
    if (keys.size) lastInput = clock;
    if (!keys.size && tapGoal) {
      const d = Math.hypot(tapGoal.x - car.x, tapGoal.z - car.z);
      if (d < 0.7) tapGoal = null;
      else [throttle, turn] = steerTo(car, tapGoal.x, tapGoal.z, Math.min(8.5, 2 + d * 1.2));
      lastInput = clock;
    } else if (!keys.size && !still && clock - lastInput > IDLE) {
      const [tx, tz] = loopTarget(car.x, car.z);
      [throttle, turn] = steerTo(car, tx, tz, LOOP.cruise);
    }
    drive(car, throttle, turn, dt);
    confine(car, carProps, 12.5, 8.6);

    // the car is a kinematic box in the physics world
    carPhys.p = [car.x, 0.46, car.z];
    carPhys.q = yawQ(car.yaw);
    carPhys.v = [Math.sin(car.yaw) * car.speed, 0, Math.cos(car.yaw) * car.speed];
    carPhys.w = [0, car.yawRate, 0];
    world.carJ = [0, 0, 0];
    world.crash = null;
    const speed0 = car.speed;
    step(world, dt);
    const crash = world.crash as World["crash"];
    const jf = (world.carJ[0] * Math.sin(car.yaw) + world.carJ[2] * Math.cos(car.yaw)) / CAR.mass;
    if (jf !== 0) car.speed = car.speed > 0 ? Math.max(car.speed * 0.2, car.speed + jf) : Math.min(car.speed * 0.2, car.speed + jf);
    if (crash && clock - lastBoom > 1.0) {
      lastBoom = clock;
      boom(crash.p, crash.speed);
      car.speed = -Math.sign(speed0 || 1) * Math.min(3.5, Math.abs(speed0) * 0.4 + 1.5);
      bobV += 6;
    }
    syncBodies();

    // car pose, wheels, a springy toy body
    carRoot.position.set(car.x, 0, car.z);
    carRoot.rotation.y = car.yaw;
    for (const w of wheels) w.rotation.x += (car.speed * dt) / 0.29;
    for (const s of steerers) s.rotation.y = car.steer;
    const acc = dt > 0 ? (car.speed - prevSpeed) / dt : 0;
    prevSpeed = car.speed;
    roll += (clamp(-car.speed * car.yawRate * 0.012, -0.12, 0.12) - roll) * damp(dt, 0.12);
    pitch += (clamp(-acc * 0.006, -0.08, 0.08) - pitch) * damp(dt, 0.15);
    carBody.rotation.set(pitch, 0, roll);
    bobV += (-bob * 140 - bobV * 9 - acc * 0.4) * dt;
    bob += bobV * dt;
    ball.position.set(0.32 + clamp(bob, -0.3, 0.3) * 0.25, 1.66, -0.45 - clamp(bob, -0.3, 0.3) * 0.2);

    if (tapGoal) {
      marker.position.set(tapGoal.x, 0.03, tapGoal.z);
      markerMat.opacity = 0.75;
      marker.scale.setScalar(1 + 0.12 * Math.sin(clock * 6));
    } else markerMat.opacity *= Math.exp(-dt / 0.15);
    marker.visible = markerMat.opacity > 0.01;

    updateBooms(dt);
    for (const l of lanternLights) l.intensity = 5 + Math.sin(clock * 3.1 + l.position.x) * 0.4;
    placeCamera(dt, clock);
  };

  const settled = () =>
    Math.abs(car.speed) < 0.01 &&
    !keys.size &&
    !tapGoal &&
    booms.every((b) => b.t > 9) &&
    bodies.every((b) => b.asleep) &&
    camTarget.distanceTo(camGoal) < 0.002 &&
    shake < 0.001;
  // Capture hook for frame-by-frame review, only when the page opts in before mount.
  const probe: Probe | null = (window as Window & { __tbProbe?: boolean }).__tbProbe
    ? {
        car,
        world,
        info: renderer.info,
        paused: false,
        step: (ms: number) => {
          for (let t = 0; t < ms - 1e-6; t += 1000 / 60) update(1 / 60);
          renderer.render(scene, camera);
          return canvas.toDataURL("image/jpeg", 0.92);
        },
      }
    : null;
  if (probe) (canvas as HTMLCanvasElement & { __tb?: Probe }).__tb = probe;
  const frame = (now: number) => {
    raf = 0;
    if (document.hidden) return;
    if (probe?.paused) {
      last = now;
      raf = requestAnimationFrame(frame);
      return;
    }
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    update(dt);
    renderer.render(scene, camera);
    // with reduced motion nothing moves on its own, so the loop sleeps once the yard is still
    if (still && settled()) {
      if (++calm > 3) return;
    } else calm = 0;
    raf = requestAnimationFrame(frame);
  };
  function kick() {
    if (raf || document.hidden || !ready) return;
    last = performance.now();
    calm = 0;
    raf = requestAnimationFrame(frame);
  }
  const onVis = () => {
    if (!document.hidden) return kick();
    cancelAnimationFrame(raf);
    raf = 0;
  };
  document.addEventListener("visibilitychange", onVis);
  const ro = new ResizeObserver(() => {
    fit();
    placeCamera(0, clock);
    if (!ready) return;
    renderer.render(scene, camera);
    kick();
  });
  ro.observe(root);
  kick();

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    ro.disconnect();
    document.removeEventListener("visibilitychange", onVis);
    removeEventListener("keydown", onKeyDown);
    removeEventListener("keyup", onKeyUp);
    removeEventListener("blur", onBlur);
    root.removeEventListener("pointerdown", onDown);
    root.removeEventListener("pointerup", onUp);
    for (const pad of pads) {
      pad.removeEventListener("pointerdown", onPadDown);
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) pad.removeEventListener(type, onPadUp);
    }
    canvas.remove();
    // Not under a compile that is still running: three polls its materials, and throws on one that is gone.
    const free = () => {
      for (const b of booms) {
        if (!b.fireGone) {
          b.fireMat.dispose();
          b.smokeMat.dispose();
        }
        b.embers.dispose();
      }
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mm = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mm)) mm.forEach((x) => x.dispose());
        else mm?.dispose();
      });
      for (const x of trash) x.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    };
    compiled.then(free, free);
  };
};
