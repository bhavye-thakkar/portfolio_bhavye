<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { t } from "../../../i18n/utils/translate";
import { gameActive, notFound } from "../../../composables/useRouteObserver";
import { preloaderLoaded } from "../../../composables/usePreloader";
import { lenis } from "../../../composables/useScroll";
import { holdHome, releaseHome } from "../../../composables/useHomeHold";
import Link from "../../../components/Link.vue";
import { mountToybox, type YardRows } from "../toybox";

/**
 * ─── /game ────────────────────────────────────────────────────────────────
 *
 * The toybox yard (../toybox.ts) as a page. App.vue mounts this only while the
 * route is open and through its closing fade, so the WebGL context and the
 * frame loop live exactly that long.
 *
 * The scene is built once the app is up (`preloaderLoaded`), behind the
 * opening's door: his walk and the door run on the compositor, so the build's
 * long tasks cannot stall them. On a visit from inside the site that is
 * already true and it builds at once.
 *
 * `data-scene-blocker` keeps the home room's window-level click out of here
 * (a home visited first is still booted underneath, and a tap on the yard
 * would raycast into it), `data-lenis-prevent` keeps Lenis off its touches.
 */
const rootRef = ref<HTMLElement | null>(null);
const steer = [
  { key: "ArrowLeft", label: "game-pad-left", turn: "180deg" },
  { key: "ArrowRight", label: "game-pad-right", turn: "0deg" },
];
const throttle = [
  { key: "ArrowDown", label: "game-pad-reverse", turn: "90deg" },
  { key: "ArrowUp", label: "game-pad-gas", turn: "-90deg" },
];
let unmount: (() => void) | null = null;

/**
 * ── THE YARD IS ALSO THE 404 ──────────────────────────────────────────────
 *
 * An unknown address plays it with a note that there is no page there. The
 * letters in the yard say so too (404 stacked over NOT FOUND) instead of the
 * name.
 */
const rows: YardRows | undefined = notFound.value
  ? [
      { text: "404", size: 0.21, z: -2.3 },
      { text: "NOT FOUND", size: 0.11, z: 0.5 },
    ]
  : undefined;
onMounted(() => {
  watch(
    preloaderLoaded,
    (loaded) => {
      if (loaded && !unmount && rootRef.value) unmount = mountToybox(rootRef.value, rows);
    },
    { immediate: true },
  );
});

onBeforeUnmount(() => {
  unmount?.();
  unmount = null;
});

/**
 * Home, held and put back: the library's contract (Library.vue). Home goes
 * `position: fixed` under this page, so its scroll offset is remembered and
 * its ScrollTriggers held on the way in, and both are given back after the
 * DOM update that puts home back in flow on the way out.
 */
let homeScroll: number | null = window.scrollY;
holdHome();

watch(
  gameActive,
  (active, wasActive) => {
    if (active && !wasActive) {
      holdHome();
      homeScroll = window.scrollY;
    } else if (!active && wasActive) {
      const restore = homeScroll ?? 0;
      homeScroll = null;
      lenis.value?.scrollTo(restore, { immediate: true, force: true });
      window.scrollTo(0, restore);
      releaseHome();
    }
  },
  { flush: "post" },
);
</script>

<template>
  <section ref="rootRef" class="tb-root" tabindex="0" aria-labelledby="game-title" data-scene-blocker data-lenis-prevent>
    <div class="tb-gl" aria-hidden="true"></div>
    <h1 id="game-title" class="tb-sr">{{ t(rows ? "game-404-title" : "game") }}</h1>
    <div class="tb-foot">
      <div v-if="rows" class="tb-note">
        <p class="tb-line">{{ t("game-404-line") }}</p>
        <Link to="/" class="tb-note-link" data-cursor="arrow" data-sound="click">{{ t("game-404-home") }}</Link>
      </div>
      <p class="tb-line">{{ t(rows ? "game-line-letters" : "game-line") }}</p>
      <p class="tb-hint">
        <span class="tb-keys" aria-hidden="true">
          <kbd class="tb-key">↑</kbd>
          <kbd class="tb-key">←</kbd>
          <kbd class="tb-key">↓</kbd>
          <kbd class="tb-key">→</kbd>
        </span>
        <span class="tb-fine">{{ t(rows ? "game-hint-keys-letters" : "game-hint-keys") }}</span>
        <span class="tb-touch">{{ t("game-hint-touch") }}</span>
      </p>
    </div>
    <!-- Touch only (CSS): steer on the left thumb, gas and reverse on the right.
         toybox.ts holds the matching arrow key down while a finger is on one. -->
    <div class="tb-pads" @contextmenu.prevent>
      <div class="tb-pad-group">
        <button v-for="pad in steer" :key="pad.key" type="button" class="tb-pad" :data-drive="pad.key" :aria-label="t(pad.label)">
          <svg viewBox="0 0 24 24" aria-hidden="true" :style="{ rotate: pad.turn }"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
      <div class="tb-pad-group">
        <button v-for="pad in throttle" :key="pad.key" type="button" class="tb-pad" :data-drive="pad.key" :aria-label="t(pad.label)">
          <svg viewBox="0 0 24 24" aria-hidden="true" :style="{ rotate: pad.turn }"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
    </div>
  </section>
</template>

<!-- Not scoped: the canvas is made by toybox.ts and carries no scope id. -->
<style lang="scss">
.tb-root {
  --tb-cream: #fff3e4;
  --tb-plum: #2a1238;
  --tb-g: clamp(16px, 2.6vw, 36px);
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  isolation: isolate;
  font-family: ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;
  color: var(--tb-cream);
  background: #e5402c;
  outline: none;
  /* the whole screen is the game: no pan, pinch or double-tap zoom on it */
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  -webkit-user-select: none;

  &:focus-visible::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 9;
    pointer-events: none;
    box-shadow: inset 0 0 0 3px var(--tb-cream);
  }
}

.tb-gl {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.tb-canvas {
  display: block;
  width: 100%;
  height: 100%;
  max-width: none;
}

.tb-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.tb-foot {
  position: absolute;
  z-index: 3;
  left: var(--tb-g);
  bottom: var(--tb-g);
  width: min(30rem, calc(100% - 2 * var(--tb-g)));
  display: grid;
  gap: 12px;
  pointer-events: none;
}

/* The 404's note: what happened, then the way out. The foot ignores the pointer, the note's link does not. */
.tb-note {
  display: grid;
  gap: 8px;
  justify-items: start;
  margin-bottom: 4px;
}

.tb-note-link {
  pointer-events: auto;
  margin-top: 4px;
  padding: 10px 18px;
  border-radius: 999px;
  background: var(--tb-cream);
  color: var(--tb-plum);
  font-size: 15px;
  font-weight: 700;
  text-decoration: none;
  box-shadow: 0 6px 20px rgba(90, 10, 20, 0.35);
  transition: transform 0.2s ease;

  &:hover {
    transform: translateY(-2px);
  }

  &:focus-visible {
    outline: 3px solid var(--tb-cream);
    outline-offset: 3px;
  }
}

.tb-line {
  margin: 0;
  font-size: clamp(15px, 1.25vw, 19px);
  line-height: 1.4;
  font-weight: 600;
  text-shadow:
    0 1px 0 rgba(90, 10, 10, 0.35),
    0 2px 14px rgba(90, 10, 20, 0.45);
  text-wrap: pretty;
}

.tb-hint {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  line-height: 1.3;
  font-weight: 600;
  opacity: 0.92;
  text-shadow: 0 1px 8px rgba(90, 10, 20, 0.5);
}

.tb-keys {
  display: inline-flex;
  gap: 4px;
}

.tb-key {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: rgba(255, 243, 228, 0.92);
  color: var(--tb-plum);
  font-family: inherit;
  font-size: 12px;
  font-weight: 800;
  text-shadow: none;
  box-shadow: 0 2px 0 rgba(42, 18, 56, 0.35);
}

.tb-touch {
  display: none;
}

.tb-pads {
  --pad: 66px;
  position: absolute;
  z-index: 4;
  left: var(--tb-g);
  right: var(--tb-g);
  bottom: calc(var(--tb-g) + env(safe-area-inset-bottom, 0px));
  display: none;
  justify-content: space-between;
  pointer-events: none;
}

.tb-pad-group {
  display: flex;
  gap: 12px;
  pointer-events: auto;
}

.tb-pad {
  display: grid;
  place-items: center;
  width: var(--pad);
  height: var(--pad);
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 243, 228, 0.9);
  color: var(--tb-plum);
  box-shadow:
    0 4px 0 rgba(42, 18, 56, 0.4),
    0 10px 24px -10px rgba(42, 18, 56, 0.6);
  cursor: pointer;
  -webkit-touch-callout: none;
  transition:
    transform 0.08s ease-out,
    box-shadow 0.08s ease-out,
    background-color 0.08s ease-out;

  svg {
    width: 28px;
    height: 28px;
    fill: none;
    stroke: currentColor;
    stroke-width: 3.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &.tb-pad-down {
    transform: translateY(3px);
    background: #fff;
    box-shadow:
      0 1px 0 rgba(42, 18, 56, 0.4),
      0 4px 12px -8px rgba(42, 18, 56, 0.6);
  }

  &:focus-visible {
    outline: 2px solid var(--tb-cream);
    outline-offset: 3px;
  }
}

@media (pointer: coarse) {
  .tb-keys,
  .tb-fine {
    display: none;
  }
  .tb-touch {
    display: inline;
  }
  .tb-pads {
    display: flex;
  }
  /* the copy sits above the buttons */
  .tb-foot {
    bottom: calc(var(--tb-g) + env(safe-area-inset-bottom, 0px) + var(--pad, 66px) + 20px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tb-pad {
    transition: none;
  }
}

@media (max-width: 520px) {
  .tb-line {
    font-size: 15px;
  }
}
</style>
