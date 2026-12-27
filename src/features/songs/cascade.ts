/**
 * The motion of the discs (SongsPanel.vue), after the Disc Cascade Carousel by
 * @kedhareswer: https://21st.dev/@kedhareswer/components/disc-cascade-carousel
 *
 * One number, the position, chased by two springs: a stiff one for the slide,
 * and a looser one behind it for depth, turn and roll, which is what makes the
 * discs swing into place. The row has no ends. `n` is the number of songs.
 */

export const wrapIndex = (i: number, n: number) => ((i % n) + n) % n;

/** How far song `i` is from a position, in songs, the short way round. */
export const offsetOf = (i: number, pos: number, n: number) => i - pos - n * Math.round((i - pos) / n);

/** The nearest position that shows song `i`. */
export const nearest = (i: number, pos: number, n: number) => Math.round(pos) + offsetOf(i, Math.round(pos), n);

/** Where a throw comes to rest: a fifth of a second further on, three songs at most. */
export const restAfter = (pos: number, velocity: number) => {
  const here = Math.round(pos);
  return Math.min(Math.max(Math.round(pos + velocity * 0.2), here - 3), here + 3);
};

export const SLIDE = { omega: 6.98, zeta: 0.89 };
export const SWING = { omega: 7.33, zeta: 0.78 };

/** One spring, `dt` seconds on. In steps of 1/240 s, so a long frame cannot blow it up. */
export const springStep = (x: number, v: number, target: number, { omega, zeta }: typeof SLIDE, dt: number) => {
  const steps = Math.max(1, Math.ceil(dt * 240));
  const h = dt / steps;
  for (let k = 0; k < steps; k++) {
    v += (-omega * omega * (x - target) - 2 * zeta * omega * v) * h;
    x += v * h;
  }
  return [x, v] as const;
};

/**
 * Where a disc is. `dx` is its distance on the slide's spring, `d` on the swing's;
 * lengths are in discs. The row climbs to the right and toward the viewer, and
 * stops coming closer two discs out, where perspective would run away with it.
 */
export const poseOf = (dx: number, d: number, n: number) => ({
  x: dx * 1.02,
  y: dx * -0.24,
  z: Math.min(d, 2.2) * 0.42,
  yaw: 22 - d * 10,
  roll: d * 110,
  zIndex: 100 + Math.round(d * 10),
  // Gone far down the row, and where a short row jumps from one end to the other.
  opacity: Math.max(0, Math.min(1, (d + 3.7) / 1.2, (n / 2 - Math.abs(d)) * 2)),
  hidden: dx > 2.8,
});
