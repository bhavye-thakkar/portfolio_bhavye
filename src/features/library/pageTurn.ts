/**
 * What turning a page is made of, for everything on the site that has pages:
 * the books in the library (BookFlip.vue) and the CV (CvFolder.vue). The bent,
 * lit sheet is bookTurnGL.ts; this is the rest, and it needs no WebGL.
 */

/** One page over, in ms. */
export const TURN_MS = 1100;

export const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);

/** The CSS turn, where there is no sheet to bend: 36 eased steps of a rotation that bends (skew) and lifts (tilt) mid-way. */
export const turnFrames = (turned: boolean): Keyframe[] => {
  const from = turned ? 0 : -180;
  const span = turned ? -180 : 180;
  const bend = turned ? -1 : 1;
  return Array.from({ length: 37 }, (_, q) => {
    const e = ease(q / 36);
    const w = Math.sin(Math.PI * e);
    return {
      transform: `rotateY(${(from + span * e).toFixed(2)}deg) skewY(${(bend * w * 1.5).toFixed(2)}deg) rotateX(${(w * 0.6).toFixed(2)}deg)`,
    };
  });
};

/** A sideways swipe turns a page: left for the next, right for the previous. Up and down stay the page's scroll. */
export const createSwipe = (turn: (dir: 1 | -1) => void) => {
  let from: { x: number; y: number } | null = null;
  let swiped = false;
  return {
    down: (event: PointerEvent) => {
      from = { x: event.clientX, y: event.clientY };
      swiped = false;
    },
    up: (event: PointerEvent) => {
      if (!from) return;
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      from = null;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      swiped = true;
      turn(dx < 0 ? 1 : -1);
    },
    cancel: () => {
      from = null;
    },
    /** True once after a swipe: the click that may follow it is the swipe, not a tap. */
    took: () => {
      const was = swiped;
      swiped = false;
      return was;
    },
  };
};
