import { ref } from "vue";

/**
 * ─── IS THE CV UP ─────────────────────────────────────────────────────────
 *
 * One click on the CV on the desk, or on its label, and it is there. It
 * used to stop half way, with the prop open on the desk and a bar offering to
 * read it or put it back; the owner had that out (2026-12-20).
 *
 * ── WHY THIS IS A MODULE REF AND NOT A ROUTE ──────────────────────────────
 *
 * `/object/:slug` and `/experience/:slug` are routes because they are pages: a
 * visitor can be sent one, a crawler should index one, and each has copy of its
 * own. The CV is neither. It is the contents of a prop in a scene, and its
 * source of truth is a PDF that already has its own URL
 * (`public/cv/`). A route for it would need a canonical, a sitemap entry, a 404
 * story and a decision about what a cold deep link does to the camera, all to
 * duplicate a file that is already directly linkable.
 *
 * It lives in its own module rather than in a component so the 3D scene can
 * import it without pulling Vue components into the scene graph.
 */
export const cvReading = ref(false);
/** It has faded all the way in: nothing of the room is to be seen, so the room need not be drawn. */
export const cvCovers = ref(false);

export const cv = {
  open: () => {
    cvReading.value = true;
  },
  close: () => {
    cvCovers.value = false;
    cvReading.value = false;
  },
};
