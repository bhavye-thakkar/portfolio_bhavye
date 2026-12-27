import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { gameActive, libraryActive, projectId } from "./useRouteObserver";
import { lenis } from "./useScroll";

/**
 * ─── HOME HOLDS STILL WHILE A PAGE SITS OVER IT ───────────────────────────
 *
 * A project page or the library takes the document scroll while home sits
 * `position: fixed` underneath, and home's ScrollTriggers would go on
 * scrubbing to that scroll: reading to the bottom of a case study used to move
 * the hidden home page into About and Experience (weights about 0.56 and
 * 0.23), running its timelines, callbacks and monitor redraws for a page
 * nobody could see. The Experience story tears the home timelines down
 * (`storyActive`); these pages only need them paused, so the triggers are
 * disabled without reverting, which keeps home exactly as the visitor left
 * it, and re-enabled once the home scroll is back.
 *
 * One hold for all of them. Going from page to page (a project's footer to the
 * library, and Back) home stays covered, so the second page's hold and the
 * first one's release do nothing: home keeps the scroll it was left at.
 *
 * `scroll` is that offset, null on a cold link, which has none to go back to.
 * A project page's own triggers (its media and text reveals) are never held.
 */
let covered = false;
let homeScroll: number | null = null;
let heldTriggers: ScrollTrigger[] = [];

/**
 * Every frame while home is covered, not once: home builds its triggers in steps (About and Experience wait for their
 * fonts), so on a page opened directly most arrive after the hold, and a resize rebuilds some at any time. The opening
 * used to take longer than the first, which hid it; it plays on home only since 2026-12-25.
 */
const holdNew = () => {
  const fresh = ScrollTrigger.getAll().filter(
    // `enabled` exists at runtime but is missing from gsap's type definitions.
    (st) =>
      (st as ScrollTrigger & { enabled: boolean }).enabled &&
      !(st.trigger instanceof Element && st.trigger.closest(".project-wrapper")),
  );
  fresh.forEach((st) => st.disable(false));
  heldTriggers.push(...fresh);
};

export const holdHome = (scroll: number | null) => {
  if (covered) return;
  covered = true;
  homeScroll = scroll;
  holdNew();
  gsap.ticker.add(holdNew);
};

/** Call after the DOM update that puts home back in flow (`flush: "post"`). */
export const releaseHome = (coldScroll = () => 0) => {
  if (projectId.value || libraryActive.value || gameActive.value) return;
  covered = false;
  gsap.ticker.remove(holdNew);
  const restore = homeScroll ?? coldScroll();
  lenis.value?.scrollTo(restore, { immediate: true, force: true });
  window.scrollTo(0, restore);

  // Not the ones a resize has replaced since.
  const alive = new Set(ScrollTrigger.getAll());
  for (const st of heldTriggers.filter((st) => alive.has(st))) {
    // If everything was measured again under the page (a late load event, a turned phone), GSAP left each held trigger
    // the PAGE's scroll to go back to, and enabling one sent home there. Disabling is what clears it: on, off, on.
    st.enable(false, false);
    st.disable(false);
    st.enable(false);
  }
  heldTriggers = [];
  ScrollTrigger.update();
};
