<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { t } from "../../../i18n/utils/translate";
import { gameActive } from "../../../composables/useRouteObserver";
import { preloaderLoaded } from "../../../composables/usePreloader";
import { lenis } from "../../../composables/useScroll";
import { holdHome, releaseHome } from "../../../composables/useHomeHold";
import { mountToybox } from "../toybox";

/**
 * ─── /game ────────────────────────────────────────────────────────────────
 *
 * The toybox yard (../toybox.ts) as a page. App.vue mounts this only while the
 * route is open and through its closing fade, so the WebGL context and the
 * frame loop live exactly that long.
 *
 * The scene is built once the loader calls for the boot (`preloaderLoaded`):
 * building it and compiling its shaders are long tasks, and on a cold link
 * they would otherwise land in the middle of his walk. On a visit from inside
 * the site that is already true and it builds at once.
 *
 * `data-scene-blocker` keeps the home room's window-level click out of here
 * (a home visited first is still booted underneath, and a tap on the yard
 * would raycast into it), `data-lenis-prevent` keeps Lenis off its touches.
 */
const rootRef = ref<HTMLElement | null>(null);
let unmount: (() => void) | null = null;

onMounted(() => {
  watch(
    preloaderLoaded,
    (loaded) => {
      if (loaded && !unmount && rootRef.value) unmount = mountToybox(rootRef.value);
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
    <h1 id="game-title" class="tb-sr">{{ t("game") }}</h1>
    <div class="tb-foot">
      <p class="tb-line">{{ t("game-line") }}</p>
      <p class="tb-hint">
        <span class="tb-keys" aria-hidden="true">
          <kbd class="tb-key">↑</kbd>
          <kbd class="tb-key">←</kbd>
          <kbd class="tb-key">↓</kbd>
          <kbd class="tb-key">→</kbd>
        </span>
        <span class="tb-fine">{{ t("game-hint-keys") }}</span>
        <span class="tb-touch">{{ t("game-hint-touch") }}</span>
      </p>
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

@media (pointer: coarse) {
  .tb-keys,
  .tb-fine {
    display: none;
  }
  .tb-touch {
    display: inline;
  }
}

@media (max-width: 520px) {
  .tb-foot {
    bottom: calc(var(--tb-g) + 4px);
  }
  .tb-line {
    font-size: 15px;
  }
}
</style>
