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
 * ── THE YARD IS ALSO THE 404 AND THE OFFLINE PAGE ─────────────────────────
 *
 * An unknown address plays it with a note that there is no page there
 * (`notFound`), and a navigation that failed for want of a connection lands
 * here as /game?offline&from=<the page asked for> (public/sw.js), like
 * Chrome's dino: the note says so, and Try again goes back to that page.
 * `from` is only ever followed as a path on this site.
 */
const query = new URLSearchParams(location.search);
const offline = query.has("offline");
const asked = query.get("from") ?? "/";
const retryTo = asked.startsWith("/") && !asked.startsWith("//") ? asked : "/";

/**
 * There the letters in the yard say what happened (404 stacked over NOT FOUND, or OFFLINE) instead of the
 * name, and the name signs the corner. The signature is Mrs Saint Delafield (SIL OFL, Google Fonts) turned
 * into one path, so an offline visit, which can fetch no font, still draws it.
 */
const rows: YardRows | undefined = notFound.value
  ? [
      { text: "404", size: 0.21, z: -2.3 },
      { text: "NOT FOUND", size: 0.11, z: 0.5 },
    ]
  : offline
    ? [{ text: "OFFLINE", size: 0.14, z: 0 }]
    : undefined;
const SIGNATURE = "M58.8 60.6L58.8 60.6Q58.8 60.6 63.2 60.3L63.2 60.3Q70.3 60.3 73.8 62.9Q77.2 65.6 77.2 70.5Q77.2 75.3 72.8 81.8Q68.4 88.3 61.4 93.6L61.4 93.6L67.1 93.6Q70.6 93.6 72 93.3Q73.4 93 73.6 93L73.6 93Q75 93 75 94.5Q75 96 73 96.1L73 96.1Q65.3 96.1 58.2 95.9L58.2 95.9Q47 103 36.2 103L36.2 103Q31.1 103 28.1 101.1Q25.1 99.2 25.1 97.3Q25.1 95.3 26.8 94.2Q28.4 93.1 31.4 93.1L31.4 93.1Q43.1 93.1 57.6 93.6L57.6 93.6Q63.6 88.7 67.2 82.3Q70.8 75.8 70.8 70.6L70.8 70.6Q70.8 62.3 61.9 62.3L61.9 62.3Q58.4 62.3 54.7 63.4Q50.9 64.5 50.2 64.9Q49.4 65.4 49.2 65.4L49.2 65.4Q48.6 65.4 48.6 64.5Q48.6 63.7 51.2 62.5L51.2 62.5Q62.6 57 73.5 47.8Q84.4 38.7 84.4 34.8L84.4 34.8Q84.4 33 81.6 33L81.6 33Q70.2 33.1 50.3 50.1L50.3 50.1Q46.3 60.4 37.1 75.4Q28 90.4 18 102.3Q8 114.1 3.1 114.1L3.1 114.1Q0.1 114.1 0.1 111L0.1 111Q0.1 103.9 13.6 85.7Q27 67.5 44 52.2L44 52.2Q47 44.9 47 41.5Q47 38.2 45.4 36.3Q43.8 34.3 40.7 33.4L40.7 33.4Q35.8 32.1 30.4 32.1Q24.9 32.1 22 32.3Q19.1 32.6 15.0 33.3Q10.8 34.1 8.2 36.0Q5.6 37.8 5.6 40.6Q5.6 43.5 8.4 45.0Q11.2 46.6 15.3 47.2Q19.3 47.8 23.3 48.5Q27.3 49.2 30.1 51.3Q32.9 53.3 32.9 57L32.9 57Q32.9 58 32.5 58Q32 58 31.8 57.7Q31.5 57.4 30.9 56.5L30.9 56.5Q30 55.2 28.3 54.5Q26.5 53.8 22.9 53.1Q19.2 52.5 16.0 51.8Q12.7 51 9.4 49.8Q6.1 48.6 4.1 46.4Q2.1 44.2 2.1 41.3Q2.1 38.3 4.6 36Q7.1 33.7 11.2 32.4L11.2 32.4Q19.6 29.9 28.7 29.9L28.7 29.9Q52.3 29.9 52.3 42.3L52.3 42.3Q52.3 43.4 51.8 45.6L51.8 45.6Q72 29.3 84.6 29.3L84.6 29.3Q90.2 29.3 90.2 32.7L90.2 32.7Q90.2 37.6 80.0 46.6Q69.7 55.6 58.8 60.6ZM5.6 111.2L5.6 111.2Q8.5 111.2 21.2 92.7Q33.8 74.1 41.4 58.1L41.4 58.1Q26.4 72.4 14.9 87.8Q3.3 103.3 3.3 108.9L3.3 108.9Q3.3 111.2 5.6 111.2ZM54.5 95.8L54.5 95.8L36.4 95.4Q28.7 95.4 28.7 97.7L28.7 97.7Q28.7 99 31.3 100.2Q33.9 101.3 37.3 101.3L37.3 101.3Q46.2 101.3 54.5 95.8ZM116.4 85.1L118.6 83.3Q119.3 82.8 119.9 82.8Q120.5 82.8 120.5 83.4L120.5 83.4L120.5 83.7Q112.6 90.3 105 95.5L105 95.5Q97.4 101.3 94.5 101.3Q91.5 101.3 91.5 98.9L91.5 98.9Q91.5 96.3 95.3 90.1Q99.1 83.9 99.1 83.5Q99.1 83 98.7 83L98.7 83Q97.4 83 90.8 88.8Q84.1 94.5 79.1 99.4L79.1 99.4Q77.2 101.1 76.5 101.1Q75.7 101.1 75.7 100Q75.7 98.9 77 97.2L77 97.2L111.9 44Q113 42.3 114.8 42.3Q116.7 42.3 116.7 43.5L116.7 43.5Q116.7 44.2 116.2 45Q115.6 45.8 109.4 54.5Q103.2 63.3 102.3 64.9Q101.3 66.5 93.5 78.1Q85.8 89.7 85.3 90.3Q84.9 91 84.9 91.4Q84.9 91.8 85.3 91.8Q85.6 91.8 85.7 91.7L85.7 91.7Q88.9 88.5 94.5 84.3Q100 80 102.1 80L102.1 80Q102.9 80 103.5 80.5Q104.1 81.1 104.1 82.3Q104.1 83.6 100.2 89.2Q96.3 94.7 96.3 96.3Q96.3 98 97.3 98Q98.4 98 102.6 95.2L102.6 95.2Q110.1 90.2 116.4 85.1L116.4 85.1ZM128.8 88L128.8 88Q128.2 88 128.2 87.5Q128.2 87.1 128.9 86.5L128.9 86.5Q132.2 83.8 132.2 81.6L132.2 81.6Q132.2 80.2 129.7 80L129.7 80Q125.2 80.1 119.0 86.5Q112.7 92.9 112.7 96.1L112.7 96.1Q112.7 97.2 114.0 97.2Q115.2 97.2 117.3 95.5L117.3 95.5Q119.2 94.3 124.4 89.5L124.4 89.5Q125.6 88.3 126.7 88.3L126.7 88.3Q128.1 88.3 128.1 89.6L128.1 89.6Q128.1 90.1 127.8 90.4Q127.5 90.7 126.7 91.7Q125.9 92.6 125.3 93.4L125.3 93.4Q123.5 96 123.5 96.8L123.5 96.8Q123.5 98.8 125.1 98.8L125.1 98.8Q127.2 98.8 133 95.0Q138.8 91.1 143.6 87.2L143.6 87.2L148.4 83.4Q149.1 82.9 149.7 82.9Q150.3 82.9 150.3 83.6L150.3 83.6L150.3 83.8Q142.6 90.3 134.1 96Q125.5 101.7 122.8 101.7L122.8 101.7Q119.6 101.7 119.6 98.3L119.6 98.3Q119.6 97.5 119.9 96.8Q120.2 96.1 120.2 95.8Q120.2 95.5 120.0 95.4L120.0 95.4Q119.7 95.4 116.2 98.1Q112.6 100.8 110.0 100.8Q107.3 100.8 107.3 98Q107.3 95.2 111.1 90.5Q114.8 85.7 121.1 81.8Q127.4 77.9 133.4 77.9L133.4 77.9Q134.8 77.9 135.8 78.6Q136.7 79.3 136.7 80.8Q136.7 82.2 133.8 85.1Q130.9 88 128.8 88ZM166.1 84.1L166.1 84.1L164.5 83.4Q162.6 83.4 143.8 99.7L143.8 99.7Q142 101.3 141.2 101.3Q140.3 101.3 139.9 100.7Q139.4 100.1 139.4 99.3Q139.4 98.6 142.8 92.5Q146.2 86.5 146.2 86.0Q146.2 85.6 145.8 85.6L145.8 85.6Q144.4 86.3 143.7 86.3Q143 86.3 143 85.8Q143 85.4 143.4 85L143.4 85Q147.6 81.7 149.3 81.7Q150.9 81.7 150.9 83.6Q150.9 85.5 148.4 89.8Q145.9 94 145.9 94.7Q145.9 95.4 146.3 95.4Q146.6 95.4 147.1 95Q147.6 94.6 152.4 90.4L152.4 90.4Q168.7 77.6 170.2 77.6L170.2 77.6Q170.3 77.6 170.3 77.6L170.3 77.6Q170.9 77.6 171.5 78Q172.1 78.4 172.1 79.2Q172.1 80 169.8 82.0Q167.5 84.1 166.1 84.1ZM166.5 109.6L169.5 111.4L170.8 109.7Q172.4 107.8 172.8 107.2L172.8 107.2Q169.9 108.5 168.2 109.0Q166.5 109.4 166.5 109.6L166.5 109.6ZM170 117.4L170 117.4Q170 116.4 169.7 115.3L169.7 115.3Q155 133.7 155 137.3L155 137.3Q155 137.6 155.3 137.6L155.3 137.6Q157 137.6 160.5 134.3Q164 131 167 126.1Q170 121.2 170 117.4ZM162 109.7L162 109.7Q162.3 108.9 162.5 108.8Q162.6 108.7 163.2 108.7Q163.8 108.6 167 107.8Q170.2 106.9 174.6 105L174.6 105Q187.4 88.7 188.2 87.3Q188.9 85.8 188.9 85.5Q188.9 85.2 188.5 85.2Q188.1 85.2 187.6 85.9L187.6 85.9Q187.4 86 185.0 88.3Q182.5 90.5 180.2 92.4Q177.8 94.3 174.7 96.0Q171.6 97.8 169.4 97.8Q167.2 97.8 167.2 96.2L167.2 96.2Q167.3 92.5 172.3 86Q177.2 79.5 178.9 79.5Q180.6 79.5 180.6 80.4L180.6 80.4Q180.6 80.9 176.1 86.6Q171.5 92.3 171.5 93.7Q171.5 95.1 172.4 95.1L172.4 95.1Q174.2 95.1 182.8 87.8Q191.3 80.5 193.3 80.5L193.3 80.5Q193.9 80.5 194.5 81.1Q195 81.7 195 82.4L195 82.4Q195 84.6 180.6 102.1L180.6 102.1Q194.1 94.6 205.7 85.1L205.7 85.1L207.9 83.3Q208.7 82.8 209.2 82.8Q209.7 82.8 209.7 83.3L209.7 83.3L209.6 83.7Q210.1 83.7 204.3 88.1Q198.5 92.5 193.6 95.9Q188.7 99.3 178.5 104.5L178.5 104.5L171.4 113.2Q172.8 115.2 172.8 117.9L172.8 117.9Q172.8 122.5 168.9 128.2Q165 133.8 160.2 137.6Q155.3 141.3 152.2 141.3L152.2 141.3Q151.3 141.3 150.6 140.7Q149.8 140 149.8 138.8Q149.8 137.7 151.0 135.4Q152.1 133.1 154.3 130.1Q156.6 127 158.6 124.5Q160.6 122.1 163.7 118.4Q166.8 114.7 168.3 112.9L168.3 112.9Q166.5 111.3 164.3 110.9Q162 110.5 162 109.7ZM230.9 85.5L233.4 83.4Q234.1 82.9 234.7 82.9Q235.3 82.9 235.3 83.6L235.3 83.6L235.3 83.8Q224.9 92.4 218 96.7Q211.1 101 205.5 101L205.5 101Q201 101 201 96.6L201 96.6Q201 90.1 207.6 83.3Q214.2 76.4 218.7 76.4L218.7 76.4Q221.2 76.4 221.2 79.2L221.2 79.2Q220.7 84.7 205.4 94L205.4 94L205.4 95Q205.4 98.3 208.8 98.3Q212.3 98.3 216.3 96L216.3 96Q224.1 91.4 230.9 85.5L230.9 85.5ZM216.1 79.5L216.1 79.5Q213.9 79.5 210.4 83.2Q207 86.9 205.8 91.6L205.8 91.6Q210.6 88.7 213.9 85.5Q217.2 82.2 217.2 80.8Q217.2 79.5 216.1 79.5Z";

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
  <section ref="rootRef" class="tb-root" :class="{ 'tb-root--signed': rows }" tabindex="0" aria-labelledby="game-title" data-scene-blocker data-lenis-prevent>
    <div class="tb-gl" aria-hidden="true"></div>
    <h1 id="game-title" class="tb-sr">{{ notFound ? t("game-404-title") : offline ? t("game-offline-title") : t("game") }}</h1>
    <svg v-if="rows" class="tb-sign" viewBox="-4 25 244 121" role="img" aria-label="Bhavye"><path :d="SIGNATURE" fill="currentColor" /></svg>
    <div class="tb-foot">
      <div v-if="notFound" class="tb-note">
        <p class="tb-line">{{ t("game-404-line") }}</p>
        <Link to="/" class="tb-note-link" data-cursor="arrow" data-sound="click">{{ t("game-404-home") }}</Link>
      </div>
      <div v-else-if="offline" class="tb-note" role="status">
        <p class="tb-line">{{ t("game-offline-line") }}</p>
        <a :href="retryTo" class="tb-note-link">{{ t("game-offline-retry") }}</a>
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

/* The 404 and offline note: what happened, then the way out. The foot ignores the pointer, the note's link does not. */
.tb-note {
  display: grid;
  gap: 8px;
  justify-items: start;
  margin-bottom: 4px;
}

/* The name, signed in the corner while the letters say something else; it writes itself in from the left. */
.tb-sign {
  --sign-w: clamp(150px, 15vw, 230px);
  position: absolute;
  z-index: 3;
  right: var(--tb-g);
  bottom: var(--tb-g);
  width: var(--sign-w);
  color: var(--tb-cream);
  pointer-events: none;
  filter: drop-shadow(0 2px 10px rgba(90, 10, 20, 0.45));
  animation: tb-sign-in 1.6s cubic-bezier(0.6, 0, 0.2, 1) 0.5s both;
}

@keyframes tb-sign-in {
  from {
    clip-path: inset(0 100% 0 0);
  }
  to {
    clip-path: inset(0 0 0 0);
  }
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
  /* the copy sits above the buttons, and the signature between the two on the right */
  .tb-foot {
    bottom: calc(var(--tb-g) + env(safe-area-inset-bottom, 0px) + var(--pad, 66px) + 20px);
  }
  .tb-sign {
    --sign-w: 132px;
    bottom: calc(var(--tb-g) + env(safe-area-inset-bottom, 0px) + var(--pad, 66px) + 14px);
  }
  .tb-root--signed .tb-foot {
    bottom: calc(var(--tb-g) + env(safe-area-inset-bottom, 0px) + var(--pad, 66px) + 26px + var(--sign-h, 66px));
  }
}

@media (prefers-reduced-motion: reduce) {
  .tb-pad {
    transition: none;
  }
  .tb-sign {
    animation: none;
  }
}

@media (max-width: 520px) {
  .tb-line {
    font-size: 15px;
  }
}
</style>
