<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { t } from "../../../i18n/utils/translate";
import { coverSrc, coverSrcset, backCoverSrc, shelfOf, type Book } from "../../../content/library";
import { webglAvailable, webglSoftware } from "../../../three/core/webgl";
import type { TurnGL } from "../bookTurnGL";

/**
 * The book on /library/:slug as a book you can leaf through: front board,
 * endpaper, title page, the description, the facts, the note, endpaper, back
 * board. Click or tap the right half (or press →, or swipe left) to turn
 * forward, the left half (or ←, or swipe right) to turn back. `open` turns
 * the cover once the book has risen into place (BookDetail.vue).
 *
 * The turn is the reference magazine's (the "Team Zine" artifact), rebuilt:
 *   · four leaves in CSS 3D, each a front and a back face, hinged on the spine;
 *   · wherever the GPU draws WebGL (phones too) a turning leaf is swapped for
 *     a bent, lit paper mesh made from snapshots of its faces (bookTurnGL.ts),
 *     casting its shadow on the book; until the snapshots exist, and on a
 *     software rasteriser, the leaf turns in CSS: a rotation with a slight
 *     bend, a sheen sweeping across it, and the page it uncovers or covers in
 *     its shade;
 *   · the book slides with the turn so the closed cover, an open spread and
 *     the back cover each sit in the middle; the page edges thin on one side
 *     and thicken on the other;
 *   · it rises into place on arrival, and a page corner lifts under the mouse.
 * Reduced motion: pages change at once, nothing moves.
 *
 * Everything printed on the pages is also in the article beside the book, so
 * the pages are aria-hidden and only the cover image has alt text.
 */
const props = defineProps<{ book: Book; open: boolean }>();

const LEAVES = 4;
/** A page's turn, and the boards' (heavier, a little slower). */
const TURN_MS = 1100;
const EDGE_MS = 1350;
const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);

const shelf = shelfOf(props.book.slug);
const bookRef = ref<HTMLElement | null>(null);
/** How many leaves lie turned to the left: 0 closed, LEAVES the back cover. */
const k = ref(0);

let leaves: HTMLElement[] = [];
let gl: TurnGL | null = null;
let intro: Animation | null = null;
let gone = false;
const anims = new Map<HTMLElement, Animation>();
const timers = new Set<ReturnType<typeof setTimeout>>();
const later = (run: () => void, ms: number) => {
  const id = setTimeout(() => {
    timers.delete(id);
    run();
  }, ms);
  timers.add(id);
};

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Turned leaves stack up left to right, unturned ones right to left. */
const restZ = (i: number, turned: boolean) => String(turned ? i + 1 : 10 - i);
/** The faces the next turn either way will need, nearest first. */
const prepare = () => void gl?.prepare([2 * k.value, 2 * k.value + 1, 2 * k.value - 1, 2 * k.value - 2]);

/** The page a turning leaf uncovers sits in its shade, and so does the page it is about to cover. */
function shade(leaf: HTMLElement | undefined, name: string, dur: number) {
  if (!leaf) return;
  leaf.classList.remove("under", "under-b", "cover", "cover-b");
  void leaf.offsetWidth; // restart the animation
  leaf.style.setProperty("--dur", `${dur}ms`);
  leaf.classList.add(name);
  later(() => leaf.classList.remove(name), dur + 80);
}

function step(dir: 1 | -1) {
  const to = k.value + dir;
  if (to < 0 || to > LEAVES) return;
  const i = dir > 0 ? k.value : to;
  const leaf = leaves[i];
  if (!leaf) return;
  const turned = dir > 0;
  const dur = i === 0 || i === LEAVES - 1 ? EDGE_MS : TURN_MS;
  bookRef.value?.style.setProperty("--shift", `${dur}ms`);
  k.value = to;
  // by hand, not a :class binding: Vue would rewrite the class list and drop `moving` and the shades
  leaf.classList.toggle("flipped", turned);

  anims.get(leaf)?.cancel();
  leaf.classList.remove("moving");
  if (reduced()) {
    leaf.style.zIndex = restZ(i, turned);
    return;
  }
  const settle = () => {
    leaf.style.zIndex = restZ(i, turned);
    later(prepare, 260);
  };
  if (gl?.turn(leaf, i, turned, dur, settle)) {
    leaf.style.zIndex = restZ(i, turned);
    return;
  }

  // The CSS turn: 36 eased steps of a rotation that bends (skew) and lifts (tilt) mid-way.
  const from = turned ? 0 : -180;
  const span = turned ? -180 : 180;
  const bend = turned ? -1 : 1;
  const frames: Keyframe[] = [];
  for (let q = 0; q <= 36; q++) {
    const e = ease(q / 36);
    const w = Math.sin(Math.PI * e);
    frames.push({ transform: `rotateY(${(from + span * e).toFixed(2)}deg) skewY(${(bend * w * 1.5).toFixed(2)}deg) rotateX(${(w * 0.6).toFixed(2)}deg)` });
  }
  leaf.classList.add("moving");
  leaf.style.setProperty("--dur", `${dur}ms`);
  leaf.style.zIndex = String(40 + (turned ? 10 - i : i + 1));
  const anim = leaf.animate(frames, { duration: dur, easing: "linear", fill: "backwards" });
  anims.set(leaf, anim);
  // past the vertical it belongs to the other stack
  later(() => anims.get(leaf) === anim && (leaf.style.zIndex = String(40 + (turned ? i + 1 : 10 - i))), dur / 2);
  if (turned) {
    shade(leaves[i + 1], "under", dur);
    shade(leaves[i - 1], "cover-b", dur);
  } else {
    shade(leaves[i - 1], "under-b", dur);
    shade(leaves[i + 1], "cover", dur);
  }
  anim.onfinish = () => {
    anims.delete(leaf);
    leaf.classList.remove("moving");
    settle();
  };
}

/** A sideways swipe turns a page as well: left for the next, right for the previous. */
let swipeFrom: { x: number; y: number } | null = null;
let swiped = false;
function onPointerDown(event: PointerEvent) {
  swipeFrom = { x: event.clientX, y: event.clientY };
  swiped = false;
}
function onPointerUp(event: PointerEvent) {
  if (!swipeFrom) return;
  const dx = event.clientX - swipeFrom.x;
  const dy = event.clientY - swipeFrom.y;
  swipeFrom = null;
  if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  swiped = true; // the click that may follow is the swipe, not a tap
  step(dx < 0 ? 1 : -1);
}

function onClick(event: MouseEvent) {
  if (swiped) {
    swiped = false;
    return;
  }
  const rect = bookRef.value?.getBoundingClientRect();
  if (!rect) return;
  step(event.clientX < rect.left + rect.width / 2 && k.value > 0 ? -1 : 1);
}

function onKey(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === "ArrowRight") step(1);
  else if (event.key === "ArrowLeft") step(-1);
}

/** The cover turns once the book has risen to the top of its arc (70 % of the rise). */
const OPEN_AT_MS = 770;
const openCover = () =>
  later(() => !gone && props.open && k.value === 0 && step(1), Math.max(0, OPEN_AT_MS - Number(intro?.currentTime ?? OPEN_AT_MS)));

onMounted(async () => {
  const book = bookRef.value;
  if (!book) return;
  leaves = Array.from(book.querySelectorAll<HTMLElement>(".flip-leaf"));
  leaves.forEach((leaf, i) => (leaf.style.zIndex = restZ(i, false)));
  window.addEventListener("keydown", onKey);

  if (!reduced()) {
    // It rises into place, tipping up off the table.
    intro = book.animate(
      [
        { translate: "0 70px", rotate: "x 22deg", opacity: 0 },
        { translate: "0 -6px", rotate: "x -2deg", opacity: 1, offset: 0.7 },
        { translate: "0 0", rotate: "x 0deg", opacity: 1 },
      ],
      { duration: 1100, easing: "cubic-bezier(.2,.8,.25,1)", fill: "backwards" },
    );
  }
  if (props.open) openCover();

  // A software rasteriser would draw the paper slower than the CSS turn.
  if (reduced() || !webglAvailable || webglSoftware) return;
  const { createTurnGL } = await import("../bookTurnGL");
  if (gone) return;
  try {
    gl = createTurnGL(book, Array.from(book.querySelectorAll<HTMLElement>(".flip-face")));
    later(prepare, 300);
  } catch {
    gl = null;
  }
});

watch(
  () => props.open,
  (open) => open && openCover(),
);

onBeforeUnmount(() => {
  gone = true;
  window.removeEventListener("keydown", onKey);
  timers.forEach(clearTimeout);
  anims.forEach((anim) => anim.cancel());
  intro?.cancel();
  gl?.dispose();
});
</script>

<template>
  <div class="flip" :style="{ '--ratio': book.cover.width / book.cover.height, '--spine': book.spine }">
    <div
      ref="bookRef"
      class="flip-book"
      :data-k="k"
      :class="{ 'flip-book-end': k === LEAVES }"
      @click="onClick"
      @pointerdown="onPointerDown"
      @pointerup="onPointerUp"
      @pointercancel="swipeFrom = null"
    >
      <span class="flip-stack flip-stack-l" :style="{ width: `${Math.max(0, k - 1) * 3}px` }"></span>
      <span class="flip-stack flip-stack-r" :style="{ width: `${Math.max(0, LEAVES - 1 - k) * 3}px` }"></span>

      <div class="flip-leaf">
        <div class="flip-face flip-front flip-cover">
          <img
            class="flip-cover-art"
            :src="coverSrc(book.slug, 480)"
            :srcset="coverSrcset(book.slug)"
            sizes="(orientation: portrait) 44vw, 25vw"
            :width="book.cover.width"
            :height="book.cover.height"
            :alt="`Cover of ${book.title} by ${book.author}`"
            decoding="async"
            fetchpriority="high"
            draggable="false"
          />
          <span class="flip-corner"></span>
        </div>
        <div class="flip-face flip-back flip-board" aria-hidden="true"><span class="flip-corner"></span></div>
      </div>

      <div class="flip-leaf">
        <div class="flip-face flip-front flip-paper" aria-hidden="true">
          <div class="flip-sheet flip-title-page">
            <span class="flip-title">{{ book.title }}</span>
            <span class="flip-author">{{ book.author }}</span>
            <span class="flip-year">{{ book.year }}</span>
          </div>
          <span class="flip-corner"></span>
        </div>
        <div class="flip-face flip-back flip-paper" aria-hidden="true">
          <div class="flip-sheet">
            <p class="flip-text">{{ book.description }}</p>
          </div>
          <span class="flip-corner"></span>
        </div>
      </div>

      <div class="flip-leaf">
        <div class="flip-face flip-front flip-paper" aria-hidden="true">
          <dl class="flip-sheet flip-facts">
            <dt>{{ t("published") }}</dt>
            <dd>{{ book.year }}</dd>
            <dt>{{ t("length") }}</dt>
            <dd>{{ t("about-n-pages", { n: book.pages }) }}</dd>
            <template v-if="shelf">
              <dt>{{ t("group") }}</dt>
              <dd>{{ shelf.title }}</dd>
            </template>
          </dl>
          <span class="flip-corner"></span>
        </div>
        <div class="flip-face flip-back flip-paper" aria-hidden="true">
          <div class="flip-sheet">
            <p class="flip-label">{{ t("note") }}</p>
            <p class="flip-text">{{ book.personalNote ?? t("note-placeholder") }}</p>
          </div>
          <span class="flip-corner"></span>
        </div>
      </div>

      <div class="flip-leaf">
        <div class="flip-face flip-front flip-board" aria-hidden="true"><span class="flip-corner"></span></div>
        <div class="flip-face flip-back flip-board flip-backboard" aria-hidden="true">
          <!-- The real back cover, when the owner has added one (library.ts, backCover).
               Otherwise this stays the plain board. -->
          <img v-if="book.backCover" class="flip-backcover-art" :src="backCoverSrc(book.slug)" alt="" decoding="async" draggable="false" />
          <span class="flip-corner"></span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
/* Two pages wide. The leaves hinge on the middle; the book slides so the
   closed cover (on the right half) and the back cover (on the left half)
   sit in the middle of it. */
.flip {
  --page-w: min(44vw, 240px);
  --paper: #f3ecdf;

  width: calc(2 * var(--page-w));
  max-width: 100%;
  /* for the book's own tip as it rises in */
  perspective: calc(var(--page-w) * 3.7);

  @include mixins.landscape {
    @include mixins.mq("md") {
      /* tall enough to read, short enough to stay in a landscape window */
      --page-w: min(25vw, 300px, (100svh - 260px) * var(--ratio));
    }
  }
}

.flip-book {
  position: relative;
  aspect-ratio: calc(2 * var(--ratio));
  /* the same depth the WebGL turn's camera uses (bookTurnGL.ts, DEPTH) */
  perspective: calc(var(--page-w) * 5.8);
  /* sideways swipes are page turns; up and down still scroll the page */
  touch-action: pan-y;
  transition: transform var(--shift, 1100ms) cubic-bezier(0.65, 0, 0.35, 1);

  &[data-k="0"] {
    transform: translateX(-25%);
  }

  &.flip-book-end {
    transform: translateX(25%);
  }
}

/* The page edges: three pixels a leaf, on whichever side the leaves lie. */
.flip-stack {
  position: absolute;
  top: 0.6%;
  bottom: 0.6%;
  width: 0;
  background: repeating-linear-gradient(90deg, #f3eada 0 2px, #c9bba3 2px 3px);
  transition: width var(--shift, 1100ms) cubic-bezier(0.65, 0, 0.35, 1);

  &-l {
    right: 100%;
    border-radius: 3px 0 0 3px;
  }

  &-r {
    left: 100%;
    border-radius: 0 3px 3px 0;
  }
}

.flip-leaf {
  position: absolute;
  top: 0;
  left: 50%;
  width: 50%;
  height: 100%;
  transform-style: preserve-3d;
  transform-origin: left center;

  &.flipped {
    transform: rotateY(-180deg);
  }

  &.moving {
    will-change: transform;
  }
}

.flip-face {
  position: absolute;
  inset: 0;
  overflow: hidden;
  backface-visibility: hidden;
  cursor: pointer;
  user-select: none;
}

.flip-back {
  transform: rotateY(180deg);
}

.flip-cover {
  border-radius: 2px 5px 5px 2px;
  background: var(--color-beige-600);
  box-shadow: 0 18px 22px rgba(45, 42, 36, 0.22);

  /* the spine's shade across the hinge edge of the artwork */
  &::before {
    content: "";
    position: absolute;
    inset: 0 auto 0 0;
    width: 7%;
    background: linear-gradient(to right, rgba(0, 0, 0, 0.26), rgba(0, 0, 0, 0.05) 60%, rgba(255, 255, 255, 0.08));
    pointer-events: none;
  }
}

.flip-cover-art,
.flip-backcover-art {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
}

/* The boards' insides and the back board, in the colour of the book's spine. */
.flip-board {
  background: var(--spine);

  &.flip-front {
    box-shadow: inset 10px 0 24px -10px rgba(0, 0, 0, 0.45);
  }

  &.flip-back {
    box-shadow: inset -10px 0 24px -10px rgba(0, 0, 0, 0.45);
  }
}

.flip-backboard.flip-back {
  border-radius: 5px 2px 2px 5px;
  box-shadow: 0 18px 22px rgba(45, 42, 36, 0.22);
}

.flip-paper {
  background: var(--paper);
  color: var(--page-ink);
  font-size: calc(var(--page-w) * 0.052);
  line-height: 1.45;

  /* the gutter: each page darkens toward the spine */
  &.flip-front {
    box-shadow: inset 12px 0 26px -12px rgba(45, 42, 36, 0.4);
  }

  &.flip-back {
    box-shadow: inset -12px 0 26px -12px rgba(45, 42, 36, 0.4);
  }
}

.flip-sheet {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.8em;
  height: 100%;
  padding: 14% 12%;
}

.flip-title-page {
  align-items: center;
  text-align: center;
}

.flip-title {
  font-size: 1.2em;
  font-weight: 900;
  line-height: 1.2;
  letter-spacing: 0.02em;
  text-wrap: balance;
}

.flip-author,
.flip-label,
.flip-facts dt {
  font-size: 0.72em;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--page-ink-dim);
}

.flip-year {
  margin-top: 0.6em;
  font-size: 0.7em;
  letter-spacing: 0.1em;
  color: var(--page-ink-dim);
}

.flip-text {
  text-wrap: pretty;
}

.flip-facts {
  gap: 0.25em;

  dd + dt {
    margin-top: 0.9em;
  }
}

/* A page corner lifts under the mouse: the outer bottom corner. */
.flip-corner {
  position: absolute;
  bottom: 0;
  width: 0;
  height: 0;
  z-index: 5;
  pointer-events: none;
  filter: drop-shadow(-1px -1px 2px rgba(40, 20, 40, 0.25));
  transition:
    width 0.25s ease,
    height 0.25s ease;
}

.flip-front .flip-corner {
  right: 0;
  background: linear-gradient(315deg, transparent 50%, #efe4cf 50%, #fbf4e6 72%, #e2d4bb 100%);
}

.flip-back .flip-corner {
  left: 0;
  background: linear-gradient(45deg, transparent 50%, #efe4cf 50%, #fbf4e6 72%, #e2d4bb 100%);
}

@media (hover: hover) {
  .flip-face:hover .flip-corner {
    width: 8%;
    height: calc(8% * var(--ratio));
  }
}

/* The CSS turn: a sheen sweeps across the turning leaf as it curls over... */
.flip-leaf.moving .flip-face::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 6;
  pointer-events: none;
  background-size: 240% 100%;
  animation: flip-curl var(--dur, 1100ms) cubic-bezier(0.65, 0, 0.35, 1) both;
}

.flip-leaf.moving .flip-front::after {
  background-image: linear-gradient(
    90deg,
    rgba(20, 16, 10, 0.3),
    rgba(20, 16, 10, 0.05) 28%,
    rgba(255, 253, 246, 0.26) 50%,
    rgba(20, 16, 10, 0.14) 68%,
    rgba(20, 16, 10, 0.02)
  );
}

.flip-leaf.moving .flip-back::after {
  background-image: linear-gradient(
    270deg,
    rgba(20, 16, 10, 0.3),
    rgba(20, 16, 10, 0.05) 28%,
    rgba(255, 253, 246, 0.26) 50%,
    rgba(20, 16, 10, 0.14) 68%,
    rgba(20, 16, 10, 0.02)
  );
  animation-name: flip-curl-back;
}

/* ...the page it lifts off comes out of its shade, the page it lands on goes into it. */
.flip-leaf.under .flip-front::after,
.flip-leaf.cover .flip-front::after,
.flip-leaf.under-b .flip-back::after,
.flip-leaf.cover-b .flip-back::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 6;
  pointer-events: none;
  opacity: 0;
  animation: flip-shade-shrink var(--dur, 1100ms) linear both;
}

.flip-leaf.under .flip-front::after,
.flip-leaf.cover .flip-front::after {
  background: linear-gradient(90deg, rgba(0, 0, 0, 0.34), rgba(0, 0, 0, 0.14) 50%, rgba(0, 0, 0, 0.03) 85%, transparent);
  transform-origin: 0 50%;
}

.flip-leaf.under-b .flip-back::after,
.flip-leaf.cover-b .flip-back::after {
  background: linear-gradient(270deg, rgba(0, 0, 0, 0.34), rgba(0, 0, 0, 0.14) 50%, rgba(0, 0, 0, 0.03) 85%, transparent);
  transform-origin: 100% 50%;
}

.flip-leaf.cover .flip-front::after,
.flip-leaf.cover-b .flip-back::after {
  animation-name: flip-shade-grow;
}

@keyframes flip-curl {
  0% {
    opacity: 0;
    background-position: 100% 0;
  }
  14%,
  86% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    background-position: 0 0;
  }
}

@keyframes flip-curl-back {
  0% {
    opacity: 0;
    background-position: 0 0;
  }
  14%,
  86% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    background-position: 100% 0;
  }
}

@keyframes flip-shade-shrink {
  0% {
    opacity: 0;
    transform: scaleX(1);
  }
  12% {
    opacity: 1;
    transform: scaleX(1);
  }
  30% {
    opacity: 1;
    transform: scaleX(0.94);
  }
  40% {
    transform: scaleX(0.69);
  }
  45% {
    opacity: 1;
    transform: scaleX(0.41);
  }
  50%,
  100% {
    opacity: 0;
    transform: scaleX(0.02);
  }
}

@keyframes flip-shade-grow {
  0%,
  50% {
    opacity: 0;
    transform: scaleX(0.02);
  }
  55% {
    opacity: 1;
    transform: scaleX(0.41);
  }
  60% {
    transform: scaleX(0.69);
  }
  70% {
    opacity: 1;
    transform: scaleX(0.94);
  }
  88% {
    opacity: 0.7;
    transform: scaleX(1);
  }
  100% {
    opacity: 0;
    transform: scaleX(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .flip-book,
  .flip-stack,
  .flip-corner {
    transition: none;
  }

  .flip-face::after {
    display: none;
  }
}
</style>
