import { ref, nextTick, onMounted } from "vue";
import { webglSoftware } from "../three/core/renderer";
import { sceneLive } from "../three/core/webgl";
import { three } from "../three";
import { gameActive, libraryActive, projectVisible } from "./useRouteObserver";

/**
 * True while the loader covers the page, and until its name has landed on the
 * hero's title: that is the frame the title shows itself (Hero.vue) and the
 * banner under it starts (Hero.vue, Banner), so the two never show twice.
 */
export const preloaderVisible = ref(true);

/**
 * True from the moment the app is up: Home's scroll timelines and the game's
 * yard are built on it. The room's own boot is called at the same moment
 * (`three.bootNow`) and runs as soon as its files are in, under the door.
 */
export const preloaderLoaded = ref(false);

/**
 * True once the page is about to show before the room has drawn: a slow line,
 * or frames that missed the door's deadline. Home.vue then puts the room's
 * still under the loader, so the page shows its picture and the live room
 * takes over from it, instead of an empty hero.
 */
export const preloaderSlow = ref(false);

/**
 * ─── THE OPENING ──────────────────────────────────────────────────────────
 *
 *   shut → push → land, while the room builds underneath
 *
 * An entrance, not a loader (owner, 2026-12-18: "it is working as a loader, I
 * don't want that"; on a phone the page took seconds more after the door had
 * crossed). The first two states run in index.html's inline script, before
 * this bundle exists: the door and his walk need nothing but one image of his
 * frames. `window.__opening` resolves the moment the door's edge leaves the
 * screen; he walks off over the page while the name lands.
 *
 * Nothing waits for the room any more. It boots as soon as its files are in,
 * behind the door, so on a normal line the door uncovers a room that is
 * already there; on a slow one the page shows with the room's still, and the
 * scene takes over from it when it draws (Home.vue). A CPU renderer boots
 * after the landing instead: its first compile stalls the browser's whole
 * compositor for seconds, the door and his walk with it.
 */

/** The name's flight to the hero title; keep in step with the backdrop fade in index.html. */
const LAND_MS = 800;
const LAND_EASE = "cubic-bezier(0.76, 0, 0.24, 1)";
/** The fade that stands in for the flight under reduced motion, or with no title to land on. */
const FADE_MS = 400;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * ── THE NAME TAKES ITS PLACE ──────────────────────────────────────────────
 *
 * The reference opening ends with its mark in the middle of the screen
 * travelling to where it lives in the page, while the field under it fades
 * away. Here the mark is the name. It flies from the middle of the loader to
 * the hero's own title: same face, same weight, same tracking, so one scale
 * and one translate, read off the two boxes rather than guessed, land it to
 * the pixel. The hero title stays hidden until then (Hero.vue) and is shown
 * in the same frame this copy is removed, so there is never a second name on
 * screen. With no title to land on (a deep link into a project, where home is
 * hidden) or under reduced motion, the name simply fades.
 */
const land = (name: HTMLElement, reduced: boolean) => {
  const title = document.querySelector<HTMLElement>(".hero-title");
  const to = title?.getBoundingClientRect();
  const from = name.getBoundingClientRect();
  const flight = !reduced && to && to.height > 0 && from.height > 0;

  const animation = flight
    ? name.animate(
        [
          { transform: "translate(-50%, -50%)" },
          {
            transform: `translate(-50%, -50%) translate(${to.left + to.width / 2 - (from.left + from.width / 2)}px, ${
              to.top + to.height / 2 - (from.top + from.height / 2)
            }px) scale(${to.height / from.height})`,
          },
        ],
        { duration: LAND_MS, easing: LAND_EASE, fill: "forwards" },
      )
    : name.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: "ease-out", fill: "forwards" });

  // A timer beside the promise: in a tab that gets no animation frames the
  // finished promise can lag far behind the clock.
  return Promise.race([animation.finished.catch(() => undefined), wait(LAND_MS + 200)]);
};

export const usePreloader = () => {
  onMounted(async () => {
    const root = document.querySelector<HTMLElement>(".preloader");
    const name = root?.querySelector<HTMLElement>(".preloader-name");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // index.html's inline script, which runs the door and his walk: "alone" when it had to go without him
    const opening = (window as Window & { __opening?: Promise<"walked" | "alone"> }).__opening;
    // A cold link to a project page, the library or the game never draws the
    // room (the renderer is off there, Home.vue), so it never needs its still,
    // and Home.vue picks the moment the room is built under it.
    const needsRoom = !projectVisible.value && !libraryActive.value && !gameActive.value;

    // ── the room builds while he walks: it boots the moment its files are in ──
    if (needsRoom && !webglSoftware) three.bootNow();
    preloaderLoaded.value = true;

    // ── shut and push: running already, on the home page only; any other page has no opening and shows at once ──
    if (root && opening && !reduced) await opening;

    // ── land ──
    if (needsRoom && !sceneLive.value) preloaderSlow.value = true;
    document.body.classList.remove("is-loading");
    root?.classList.add("preloader-exit");
    if (name) await land(name, reduced);
    preloaderVisible.value = false;
    if (needsRoom && webglSoftware) three.bootNow();
    // The hero title is patched in before this copy of the name is taken out,
    // so both land in one paint. He may still be walking off the far edge
    // over the page: the loader goes once his last step is done.
    await nextTick();
    name?.remove();
    const walkingOff = root?.querySelector(".preloader-curtain")?.getAnimations() ?? [];
    await Promise.race([Promise.all(walkingOff.map((walk) => walk.finished.catch(() => undefined))), wait(1500)]);
    root?.remove();
  });
};
