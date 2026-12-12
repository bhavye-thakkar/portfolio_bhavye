<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import gsap from "gsap";
import type { PageFlip } from "page-flip";
import { t } from "../../../i18n/utils/translate";
import { coverSrc, coverSrcset, shelfOf, type Book } from "../../../content/library";

/**
 * The book on /library/:slug as a book you can leaf through: front board,
 * endpaper, title page, the description, the facts, the note, endpaper, back
 * board. Click a page or drag a corner to turn it. page-flip is the engine
 * react-pageflip wraps, used here without React. `open` turns the cover once
 * the page has faded in (BookDetail.vue).
 *
 * Everything printed on the pages is also in the article beside the book, so
 * the pages are aria-hidden and only the cover image has alt text.
 *
 * page-flip is its own chunk, fetched on the first open. Until it arrives, and
 * if it never does, the CSS shows the closed cover where page-flip will put it.
 */
const props = defineProps<{ book: Book; open: boolean }>();

/** One whole turn, corner to corner, whatever the size of the book. */
const TURN_MS = 850;
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const easeOut = (p: number) => 1 - (1 - p) ** 3;

/** The parts of page-flip's internals the easing below drives. */
type Internals = {
  render: { animation: { startedAt: number; duration: number } | null; render(time: number): void; getRect(): { pageWidth: number } };
  flip: { getAnimationDuration(points: number): number };
};

const shelf = shelfOf(props.book.slug);
const rootRef = ref<HTMLElement | null>(null);
let flip: PageFlip | null = null;
let tick: ((time: number) => void) | null = null;
let gone = false;

onMounted(async () => {
  const { PageFlip } = await import("page-flip");
  // Paint one frame first: the page's fade and the spine's lift start on it,
  // and they run on the compositor through the setup below. (The CSS already
  // shows the closed cover where page-flip will put it.)
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
  const root = rootRef.value;
  if (gone || !root) return;

  const book = new PageFlip(root, {
    width: props.book.cover.width,
    height: props.book.cover.height,
    size: "stretch", // the CSS sizes the book (.flip), page-flip fills it
    minWidth: 60,
    minHeight: 90,
    maxWidth: 1000,
    maxHeight: 1600,
    showCover: true,
    usePortrait: false, // two pages side by side on phones too: each is as big as the closed cover was
    maxShadowOpacity: 0.5,
  });

  // ponytail: page-flip's render loop requests the next frame forever, even
  // after destroy(). Swallow the one frame it requests while loading and drive
  // its render from gsap.ticker instead, so the loop dies with this component.
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = () => 0;
  try {
    book.loadFromHTML(Array.from(root.querySelectorAll<HTMLElement>(".flip-page")));
  } finally {
    window.requestAnimationFrame = raf;
  }
  const render = book.getRender() as Internals["render"];

  // ponytail: page-flip turns a page at constant speed, for a time that grows
  // with the page's width in pixels (a phone's turn was 0.3 s, a desktop's
  // 0.5 s, both starting and stopping dead). Every turn now takes TURN_MS for
  // a full sweep, and its clock is fed eased time: a turn eases in and out, a
  // page let go after a drag eases out from the finger's speed. These reach
  // into page-flip's internals (pinned at 2.0.7): recheck them on an upgrade.
  (book.getFlipController() as Internals["flip"]).getAnimationDuration = (points) =>
    Math.max(200, (TURN_MS * points) / (2 * render.getRect().pageWidth));
  let anim: object | null = null;
  let animFrom = 0;
  let ease = easeInOut;
  let last = 0;
  let lastState = "read";
  tick = (time) => {
    const now = time * 1000;
    const a = render.animation;
    if (a !== anim) {
      anim = a;
      animFrom = last || now;
      ease = lastState === "user_fold" ? easeOut : easeInOut;
    }
    last = now;
    lastState = book.getState();
    render.render(a ? a.startedAt + ease(Math.min(1, (now - animFrom) / a.duration)) * a.duration : now);
  };
  gsap.ticker.add(tick);

  flip = book;
  if (props.open) book.flipNext();
});

watch(
  () => props.open,
  (open) => {
    if (open && flip?.getCurrentPageIndex() === 0) flip.flipNext();
  },
);

onBeforeUnmount(() => {
  gone = true;
  if (tick) gsap.ticker.remove(tick);
  // Takes its window listeners and its own root element with it.
  flip?.destroy();
});
</script>

<template>
  <div class="flip" :style="{ '--ratio': book.cover.width / book.cover.height, '--spine': book.spine }">
    <div ref="rootRef" class="flip-book">
      <div class="flip-page flip-cover" data-density="hard">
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
      </div>
      <div class="flip-page flip-board" data-density="hard" aria-hidden="true"></div>
      <div class="flip-page flip-paper" aria-hidden="true">
        <div class="flip-sheet flip-title-page">
          <span class="flip-title">{{ book.title }}</span>
          <span class="flip-author">{{ book.author }}</span>
          <span class="flip-year">{{ book.year }}</span>
        </div>
      </div>
      <div class="flip-page flip-paper" aria-hidden="true">
        <div class="flip-sheet">
          <p class="flip-text">{{ book.description }}</p>
        </div>
      </div>
      <div class="flip-page flip-paper" aria-hidden="true">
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
      </div>
      <div class="flip-page flip-paper" aria-hidden="true">
        <div class="flip-sheet">
          <p class="flip-label">{{ t("note") }}</p>
          <p class="flip-text">{{ book.personalNote ?? t("note-placeholder") }}</p>
        </div>
      </div>
      <div class="flip-page flip-board" data-density="hard" aria-hidden="true"></div>
      <div class="flip-page flip-board flip-back" data-density="hard" aria-hidden="true"></div>
    </div>
  </div>
</template>

<style scoped lang="scss">
/* Two pages wide. The closed cover sits on the right-hand page and opens to
   the left, as page-flip lays a book out. */
.flip {
  --page-w: min(44vw, 240px);
  --paper: #f3ecdf;

  width: calc(2 * var(--page-w));
  max-width: 100%;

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
}

/* Before page-flip takes over: the closed cover on the right, the rest hidden.
   page-flip then writes position, size and display inline on every page. */
.flip-page {
  position: absolute;
  top: 0;
  left: 50%;
  width: 50%;
  height: 100%;
  overflow: hidden;
  user-select: none;
}

.flip-page + .flip-page {
  display: none;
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

.flip-cover-art {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
}

/* The boards' insides and the back board, in the colour of the book's spine. */
.flip-board {
  background: var(--spine);

  &.--left {
    box-shadow: inset -10px 0 24px -10px rgba(0, 0, 0, 0.45);
  }

  &.--right {
    box-shadow: inset 10px 0 24px -10px rgba(0, 0, 0, 0.45);
  }
}

.flip-back {
  border-radius: 5px 2px 2px 5px;
  box-shadow: 0 18px 22px rgba(45, 42, 36, 0.22);
}

.flip-paper {
  background: var(--paper);
  color: var(--page-ink);
  font-size: calc(var(--page-w) * 0.052);
  line-height: 1.45;

  /* the gutter: each page darkens toward the spine */
  &.--left {
    box-shadow: inset -12px 0 26px -12px rgba(45, 42, 36, 0.4);
  }

  &.--right {
    box-shadow: inset 12px 0 26px -12px rgba(45, 42, 36, 0.4);
  }
}

/* The layout lives on a sheet inside the page: page-flip writes display:block
   on the page itself. */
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
</style>
