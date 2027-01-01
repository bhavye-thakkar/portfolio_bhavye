import { ref, nextTick, onMounted, watch } from "vue";
import { webglSoftware } from "../three/core/renderer";
import { sceneFailed, sceneLive } from "../three/core/webgl";
import { three } from "../three";
import { animations } from "../three/objects/avatar/animations";
import { resources } from "../utils/resources";
import { gameActive, libraryActive, projectVisible } from "./useRouteObserver";

/**
 * True while the loader covers the page, and until its name has become the
 * hero's title: that is the frame the title shows itself (Hero.vue) and the
 * banner under it starts (Hero.vue, Banner), so the two never show twice.
 */
export const preloaderVisible = ref(true);

/**
 * True from the moment the app is up: Home's scroll timelines and the game's
 * yard are built on it.
 */
export const preloaderLoaded = ref(false);

/**
 * True once the drawing is finished and the room has not drawn yet: a slow line
 * or a slow machine. Home.vue then puts the room's still under the loader, and
 * the live room takes over from it, instead of an empty hero.
 */
export const preloaderSlow = ref(false);

/**
 * ─── THE OPENING ──────────────────────────────────────────────────────────
 *
 *   draw → hold, while the room is built → light
 *
 * An entrance, not a loader (owner, 2026-12-18). Since 2027-01-01 it is the hero
 * room drawn in pencil and then lit, in place of the door he pushed across the
 * screen. The drawing starts in index.html, before this bundle exists, and is run
 * by a worker; `window.__opening` resolves once its lines are down, to the function
 * that lets the light in, or to null where nothing is drawn (another page, reduced
 * motion, no graphics card, no canvas in workers).
 *
 * The room is built under the FINISHED drawing, not while it is being drawn: on a
 * first visit its shaders compile in the one GPU process the worker draws through
 * too, and the lines stood still for 0.8 s in every run (2027-01-01). Now that second
 * passes under a picture where nothing moves, and the light waits for the room's
 * first frame. If its files are not in by then (a slow line), the light falls on the
 * room's still, and the room is built after it, as it always is on a CPU renderer.
 * Nothing waits longer than HOLD_MS, nor once the visitor asks.
 */
const HOLD_MS = 2500;
/** Where nothing is drawn and there is no light to wait for: the name's ink, see .preloader-exit in index.html. */
const INK_MS = 800;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** What the light is to fall on, or the end of patience: ours, or the visitor's. */
const hold = (picture: Promise<unknown>) => {
  const asked = new Promise((resolve) => {
    for (const event of ["pointerdown", "keydown", "wheel", "touchmove"]) addEventListener(event, resolve, { once: true, passive: true });
  });
  return Promise.race([picture, asked, wait(HOLD_MS)]);
};

export const usePreloader = () => {
  onMounted(async () => {
    const root = document.querySelector<HTMLElement>(".preloader");
    const name = root?.querySelector<HTMLElement>(".preloader-name");
    const opening = (window as Window & { __opening?: Promise<(() => Promise<void>) | null> }).__opening;
    // A cold link to a project page, the library or the game never draws the
    // room (the renderer is off there, Home.vue), so it never needs its still,
    // and Home.vue picks the moment the room is built under it.
    const needsRoom = !projectVisible.value && !libraryActive.value && !gameActive.value;

    preloaderLoaded.value = true;

    // ── draw: running already, on the home page only; any other page has no opening and shows at once ──
    const light = await opening;

    // ── hold: the room is built, or its still is fetched ──
    const later = webglSoftware || (light && !resources.isReady);
    if (needsRoom && !later) {
      // the order matters: the first frame can come before this returns
      const live = new Promise((resolve) => watch([sceneLive, sceneFailed], resolve, { once: true }));
      three.bootNow();
      if (light && !sceneLive.value) await hold(live);
    }
    if (needsRoom && !sceneLive.value) {
      preloaderSlow.value = true;
      await nextTick();
      const still = document.querySelector<HTMLImageElement>(".three-poster img");
      if (light && later && still) await hold(still.decode().catch(() => undefined));
    }

    // ── light ──
    root?.classList.add("preloader-exit");
    if (light) await light();
    else if (name) await wait(INK_MS);

    document.body.classList.remove("is-loading");
    preloaderVisible.value = false;
    if (needsRoom && later) three.bootNow();
    // he sat there as he was drawn until now (a room that comes later greets by itself, avatar/animations.ts)
    if (name) animations.wave();
    // The hero title is patched in before this copy of the name goes: same letters, same place, one paint.
    await nextTick();
    root?.remove();
  });
};
