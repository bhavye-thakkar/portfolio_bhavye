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
 * `exceptWithin` leaves the triggers created by the page itself alive (a
 * project page's own media and text reveals).
 */
let covered = false;
let homeScroll: number | null = null;
let heldTriggers: ScrollTrigger[] = [];

export const holdHome = (scroll: number | null, exceptWithin?: string) => {
  if (covered) return;
  covered = true;
  homeScroll = scroll;
  heldTriggers = ScrollTrigger.getAll().filter(
    // `enabled` exists at runtime but is missing from gsap's type definitions.
    (st) =>
      (st as ScrollTrigger & { enabled: boolean }).enabled &&
      !(exceptWithin && st.trigger instanceof Element && st.trigger.closest(exceptWithin)),
  );
  heldTriggers.forEach((st) => st.disable(false));
};

/** Call after the DOM update that puts home back in flow (`flush: "post"`). */
export const releaseHome = (coldScroll = () => 0) => {
  if (projectId.value || libraryActive.value || gameActive.value) return;
  covered = false;
  const restore = homeScroll ?? coldScroll();
  lenis.value?.scrollTo(restore, { immediate: true, force: true });
  window.scrollTo(0, restore);

  // ponytail: a trigger rebuilt by a resize while the page was open is new and
  // was never held; it has scrubbed along with the page and simply refreshes.
  const alive = new Set(ScrollTrigger.getAll());
  heldTriggers.filter((st) => alive.has(st)).forEach((st) => st.enable(false));
  heldTriggers = [];
  ScrollTrigger.update();
};
