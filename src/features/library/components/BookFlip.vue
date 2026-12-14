<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import gsap from "gsap";
import type { PageFlip } from "page-flip";
import { t } from "../../../i18n/utils/translate";
import { bookBySlug, bookLede, books, bookSources, coverSrc, coverSrcset, shelfOf, shelves, type Book } from "../../../content/library";

/**
 * The book on /library/:slug as a little magazine you leaf through, laid out
 * like a printed zine: the cover, contents, the title feature, the book in a
 * sentence, the book by the numbers, the note, what is next on its shelf, and
 * a back cover. Click a page or drag a corner to turn it. page-flip is the
 * engine react-pageflip wraps, used here without React. `open` turns the
 * cover once the page has faded in (BookDetail.vue).
 *
 * Every word and number printed here comes from the book's entry in
 * content/library.ts (nothing about the reader is invented, see its rules),
 * and all of it is also in the article under the book, so the pages are
 * aria-hidden and only the cover image has alt text.
 *
 * Like a magazine on a table, the closed cover and the back cover sit in the
 * middle and an open spread sits in the middle (`spread` slides the stage).
 *
 * page-flip is its own chunk, fetched on the first open. Until it arrives, and
 * if it never does, the CSS shows the closed cover where page-flip will put it.
 */
const props = defineProps<{ book: Book; open: boolean }>();

/** Cover, six inside pages, back cover: the spreads are [0] [1 2] [3 4] [5 6] [7]. */
const PAGES = 8;
const LAST_SPREAD = PAGES / 2;
const spreadOf = (page: number) => Math.ceil(page / 2);
const spread = ref(0);
const dotOn = (page: number) => spreadOf(page) === spread.value;

const shelf = shelfOf(props.book.slug);
const source = bookSources[props.book.slug];
const shelfBooks = shelf ? shelf.books.flatMap((slug) => bookBySlug(slug) ?? []) : [];
const here = shelfBooks.findIndex((book) => book.slug === props.book.slug);
const nextOnShelf = [1, 2, 3, 4].slice(0, Math.max(0, shelfBooks.length - 1)).flatMap((i) => shelfBooks[(here + i) % shelfBooks.length] ?? []);
const mostPages = Math.max(...shelfBooks.map((book) => book.pages));
const onShelf = shelves.flatMap((s) => s.books).indexOf(props.book.slug) + 1;
const series = props.book.series;
// computed: the strings arrive after setup on a cold load
const seriesLine = computed(() =>
  series ? `${series.name}, ${series.of ? t("book-n-of-m", { n: series.volume, m: series.of }) : t("book-n", { n: series.volume })}` : "",
);
const contents = computed(() => [
  props.book.title,
  t("zine-in-a-sentence"),
  t("zine-by-the-numbers"),
  t("note"),
  t("zine-next-on-the-shelf"),
  t("library"),
]);

/** One whole turn, corner to corner, whatever the size of the book. */
const TURN_MS = 850;
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const easeOut = (p: number) => 1 - (1 - p) ** 3;

/** The parts of page-flip's internals the easing below drives. */
type Internals = {
  render: { animation: { startedAt: number; duration: number } | null; render(time: number): void; getRect(): { pageWidth: number } };
  flip: {
    getAnimationDuration(points: number): number;
    /** Direction 0 is forward, 1 is back. */
    getCalculation(): { getDirection(): number } | null;
  };
};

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
  const controller = book.getFlipController() as Internals["flip"];
  controller.getAnimationDuration = (points) => Math.max(200, (TURN_MS * points) / (2 * render.getRect().pageWidth));

  // The stage slides with the turn, not after it: a click or flipNext() says
  // its direction as the turn starts. A dragged page let go can still fall
  // back, so that one (and every settled turn) is read from the page index.
  const settle = () => (spread.value = spreadOf(book.getCurrentPageIndex()));
  book.on("flip", settle);
  book.on("changeState", (e) => e.data === "read" && settle());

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
      const direction = a && lastState !== "user_fold" ? controller.getCalculation()?.getDirection() : undefined;
      if (direction !== undefined) {
        const from = spreadOf(book.getCurrentPageIndex());
        spread.value = Math.min(LAST_SPREAD, Math.max(0, from + (direction === 0 ? 1 : -1)));
      }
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
  <div class="flip" :style="{ '--ratio': book.cover.width / book.cover.height }">
    <div class="flip-stage" :style="{ '--shift': spread === 0 ? -1 : spread === LAST_SPREAD ? 1 : 0 }">
      <div ref="rootRef" class="flip-book">
        <!-- 1 · cover -->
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

        <!-- 2 · contents -->
        <div class="flip-page flip-paper" aria-hidden="true">
          <div class="flip-sheet">
            <span class="z-folio">2/{{ PAGES }}</span>
            <p class="z-head z-contents-head">{{ t("zine-contents") }}</p>
            <ol class="z-contents">
              <li v-for="(item, i) in contents" :key="i">
                <span class="z-contents-n">{{ i + 3 }}</span>
                <span>{{ item }}</span>
              </li>
            </ol>
            <div class="z-columns z-small">
              <p><b v-if="shelf">{{ shelf.title }}. </b>{{ bookLede(book) }}</p>
              <p>{{ t("zine-turn-hint") }}</p>
            </div>
          </div>
        </div>

        <!-- 3 · the title feature -->
        <div class="flip-page flip-paper" aria-hidden="true">
          <div class="flip-sheet">
            <span class="z-folio">3/{{ PAGES }}</span>
            <p v-if="shelf" class="z-kicker">{{ shelf.title }}</p>
            <p class="z-head z-feature-head">{{ book.title }}</p>
            <p class="z-lede">{{ book.author }}, {{ book.year }}</p>
            <p class="z-link">{{ t("zine-turn-to", { n: 4 }) }} &rarr;</p>
            <div class="z-art">
              <span class="z-art-block"></span>
              <span class="z-art-circle"></span>
              <img class="z-art-cover" :src="coverSrc(book.slug, 480)" alt="" decoding="async" draggable="false" />
            </div>
          </div>
        </div>

        <!-- 4 · the book in a sentence -->
        <div class="flip-page flip-paper" aria-hidden="true">
          <div class="flip-sheet">
            <span class="z-folio">4/{{ PAGES }}</span>
            <p class="z-kicker">{{ t("zine-the-book") }}</p>
            <p class="z-head">{{ t("zine-in-a-sentence") }}</p>
            <p class="z-lede z-lede-big">{{ book.description }}</p>
            <span class="z-sage-circle"></span>
            <div class="z-card z-push">
              <div class="z-card-head">
                <span>{{ book.author }}</span>
                <span v-if="shelf" class="z-chip">{{ shelf.title }}</span>
              </div>
              <dl class="z-facts">
                <div>
                  <dt>{{ t("published") }}</dt>
                  <dd>{{ book.year }}</dd>
                </div>
                <div>
                  <dt>{{ t("length") }}</dt>
                  <dd>{{ t("about-n-pages", { n: book.pages }) }}</dd>
                </div>
                <div v-if="series">
                  <dt>{{ t("series") }}</dt>
                  <dd>{{ seriesLine }}</dd>
                </div>
                <div v-if="source">
                  <dt>{{ t("source") }}</dt>
                  <dd>{{ source.label }}</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>

        <!-- 5 · by the numbers -->
        <div class="flip-page flip-paper" aria-hidden="true">
          <div class="flip-sheet z-numbers">
            <span class="z-tab">
              <span>{{ t("zine-next") }}:</span>
              <b>{{ t("note") }}</b>
              <span>&rarr;</span>
            </span>
            <p class="z-giant">{{ book.pages }}</p>
            <p class="z-giant-label">{{ t("zine-pages-label") }}</p>
            <span class="z-vertical">{{ t("zine-by-the-numbers") }}</span>
            <dl class="z-stats">
              <div>
                <dt>{{ book.year }}</dt>
                <dd>{{ t("zine-first-published") }}</dd>
              </div>
              <div>
                <dt>{{ onShelf }}/{{ books.length }}</dt>
                <dd>{{ t("zine-on-the-shelf") }}</dd>
              </div>
              <div v-if="shelf">
                <dt>{{ here + 1 }}/{{ shelfBooks.length }}</dt>
                <dd>{{ t("zine-in-group", { group: shelf.title }) }}</dd>
              </div>
              <div v-if="series">
                <dt>{{ series.volume }}{{ series.of ? `/${series.of}` : "" }}</dt>
                <dd>{{ series.name }}</dd>
              </div>
            </dl>
            <div class="z-columns z-small">
              <p>{{ t("zine-numbers-pages", { source: source?.label ?? "Open Library" }) }}</p>
              <p>{{ t("zine-numbers-shelf", { n: onShelf, total: books.length }) }}</p>
            </div>
            <span class="z-folio z-folio-foot">5/{{ PAGES }}</span>
          </div>
        </div>

        <!-- 6 · the note -->
        <div class="flip-page flip-paper" aria-hidden="true">
          <div class="flip-sheet">
            <span class="z-folio">6/{{ PAGES }}</span>
            <p class="z-kicker">{{ t("zine-in-the-margin") }}</p>
            <p class="z-head z-head-bold">{{ t("note") }}</p>
            <p class="z-lede z-lede-big" :class="{ 'z-dim': !book.personalNote }">{{ book.personalNote ?? t("note-placeholder") }}</p>
            <div v-if="shelfBooks.length > 1" class="z-chart z-push">
              <div class="z-card-head">
                <span>{{ t("zine-pages-on-shelf") }}</span>
                <span v-if="shelf" class="z-chip z-chip-on">{{ shelf.title }}</span>
              </div>
              <div class="z-bars">
                <span
                  v-for="other in shelfBooks"
                  :key="other.slug"
                  class="z-bar"
                  :class="{ 'z-bar-on': other.slug === book.slug }"
                  :style="{ height: `${(other.pages / mostPages) * 100}%` }"
                >
                  <i v-if="other.slug === book.slug">{{ other.pages }}</i>
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- 7 · next on the shelf -->
        <div class="flip-page flip-paper" aria-hidden="true">
          <div class="flip-sheet">
            <span class="z-folio">7/{{ PAGES }}</span>
            <p class="z-head z-rule-under">{{ t("zine-next-on-the-shelf") }}</p>
            <ul class="z-next">
              <li v-for="other in nextOnShelf" :key="other.slug">
                <span class="z-next-when">
                  {{ other.year }}
                  <small>{{ other.author }}</small>
                </span>
                <span class="z-next-what">{{ other.title }}</span>
              </li>
            </ul>
            <div v-if="shelf" class="z-card z-push">
              <div class="z-card-head z-card-head-big">
                <span>{{ shelf.title }}</span>
                <small>{{ here + 1 }} / {{ shelfBooks.length }}</small>
              </div>
              <div class="z-spines">
                <span
                  v-for="other in shelfBooks"
                  :key="other.slug"
                  :class="{ 'z-spine-on': other.slug === book.slug }"
                  :style="{ background: other.spine }"
                ></span>
              </div>
              <div class="z-chips">
                <span v-for="s in shelves" :key="s.slug" class="z-chip" :class="{ 'z-chip-on': s.slug === shelf.slug }">{{ s.title }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 8 · back cover -->
        <div class="flip-page flip-paper flip-back" data-density="hard" aria-hidden="true">
          <div class="flip-sheet">
            <span class="z-folio">8/{{ PAGES }}</span>
            <p class="z-head z-sign-off">{{ t("zine-sign-off") }}</p>
            <div class="z-card">
              <p class="z-card-title">{{ t("library") }}</p>
              <p>{{ t("zine-library-card", { count: books.length, groups: shelves.length }) }}</p>
            </div>
            <div class="z-credits z-small">
              <p><b>{{ t("zine-credits") }}</b></p>
              <p>{{ t("zine-credits-body", { source: source?.label ?? "Open Library" }) }}</p>
            </div>
            <span class="z-back-circle"></span>
            <p class="z-wordmark z-push">Bhavye Thakkar</p>
          </div>
        </div>
      </div>
    </div>

    <div class="flip-dots" aria-hidden="true">
      <span v-for="i in PAGES" :key="i" :class="{ 'flip-dot-on': dotOn(i - 1) }"></span>
    </div>
  </div>
</template>

<style scoped lang="scss">
/* Two pages wide. The closed cover sits on the right-hand page and opens to
   the left, as page-flip lays a book out; the stage slides it to the middle. */
.flip {
  --page-w: min(44vw, 240px);
  /* the zine's own print palette, after the reference magazine */
  --paper: #ebe8e2;
  --ink: #1d1c1a;
  --ink-dim: #6d6a64;
  --rule: rgba(29, 28, 26, 0.22);
  --accent: #d64b21;
  --sage: #a8c0b6;
  --night: #1b1b1a;

  width: calc(2 * var(--page-w));
  max-width: 100%;

  @include mixins.landscape {
    @include mixins.mq("md") {
      /* as big as the window lets a whole page be seen under the header */
      --page-w: min(36vw, 420px, (100svh - 170px) * var(--ratio));
    }
  }
}

.flip-stage {
  transform: translateX(calc(var(--shift) * 25%));
  transition: transform 0.85s cubic-bezier(0.65, 0, 0.35, 1);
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
  /* the pages under the closed cover, at its fore-edge */
  box-shadow:
    3px 0 0 -1px #dcd8cf,
    6px 0 0 -2px #cfcabf,
    0 18px 22px rgba(45, 42, 36, 0.22);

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

/* alone on the table: no gutter, the page edges show on the spine side */
.flip-paper.flip-back.--left {
  border-radius: 5px 2px 2px 5px;
  box-shadow:
    -3px 0 0 -1px #dcd8cf,
    -6px 0 0 -2px #cfcabf,
    0 18px 22px rgba(45, 42, 36, 0.22);
}

/* Paper with a little tooth, ink in one size system: everything is em of the
   page's width, so the layout is the same on a phone and on a desktop. */
.flip-paper {
  background:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .07 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"),
    var(--paper);
  color: var(--ink);
  font-size: calc(var(--page-w) * 0.04);
  line-height: 1.35;

  /* the gutter: each page darkens toward the spine */
  &.--left {
    box-shadow: inset -18px 0 30px -14px rgba(40, 36, 30, 0.38);
  }

  &.--right {
    box-shadow: inset 18px 0 30px -14px rgba(40, 36, 30, 0.38);
  }
}

/* The layout lives on a sheet inside the page: page-flip writes display:block
   on the page itself. */
.flip-sheet {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.55em;
  height: 100%;
  padding: 7% 8% 8%;
}

.z-folio {
  margin-bottom: 0.9em;
  font-size: 0.56em;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.z-folio-foot {
  margin: 0.8em 0 0;
}

.z-kicker {
  font-size: 0.58em;
  font-weight: 700;
  color: var(--accent);
}

.z-head {
  font-size: 2em;
  font-weight: 400;
  line-height: 1;
  letter-spacing: -0.045em;
  text-wrap: balance;
}

.z-head-bold {
  font-weight: 900;
  letter-spacing: -0.03em;
}

.z-lede {
  font-size: 0.78em;
  line-height: 1.3;
  text-wrap: pretty;
}

.z-small {
  font-size: 0.5em;
  line-height: 1.45;
  color: var(--ink-dim);

  b {
    color: var(--ink);
  }
}

.z-lede-big {
  font-size: 1em;
  line-height: 1.25;
  letter-spacing: -0.01em;
}

.z-dim {
  color: var(--ink-dim);
}

/* page 4: a circle behind the card, as the reference sets one under its contents */
.z-sage-circle {
  position: absolute;
  left: -24%;
  bottom: 14%;
  width: 78%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--sage);
  opacity: 0.6;
}

.z-link {
  font-size: 0.56em;
  font-weight: 700;
  color: var(--accent);
}

.z-push {
  margin-top: auto;
}

.z-rule-under {
  padding-bottom: 0.3em;
  border-bottom: 1px solid var(--ink);
}

/* page 2 */
.z-contents-head {
  padding-bottom: 0.3em;
  border-bottom: 1px solid var(--rule);
}

.z-contents {
  display: flex;
  flex-direction: column;

  li {
    display: flex;
    align-items: baseline;
    gap: 1.1em;
    padding: 0.32em 0;
    border-bottom: 1px solid var(--rule);
    font-size: 0.6em;
  }
}

.z-contents-n {
  flex: 0 0 1.2em;
  font-size: 1.9em;
  line-height: 1;
  color: var(--accent);
}

.z-columns {
  margin-top: auto;
  padding-top: 0.8em;
  border-top: 2px solid var(--ink);
  width: 82%;
  columns: 2;
  column-gap: 1.6em;

  p + p {
    margin-top: 0.6em;
  }
}

/* page 3: the cover laid on a block and a circle, as the reference lays its phone */
.z-feature-head {
  font-size: 2.2em;
}

.z-art {
  position: absolute;
  inset: auto 0 0 0;
  height: 54%;
  pointer-events: none;
}

.z-art-block {
  position: absolute;
  left: 22%;
  top: 6%;
  width: 46%;
  height: 58%;
  background: var(--sage);
  opacity: 0.75;
}

.z-art-circle {
  position: absolute;
  right: -18%;
  bottom: -14%;
  width: 74%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--accent);
}

.z-art-cover {
  position: absolute;
  left: 34%;
  bottom: 14%;
  width: 40%;
  border-radius: 2px;
  box-shadow: 0 0.9em 1.6em rgba(0, 0, 0, 0.35), 0 0.15em 0.3em rgba(0, 0, 0, 0.25);
  transform: rotate(-4deg);
}

/* the dark cards */
.z-card {
  position: relative;
  padding: 0.85em 0.9em;
  border-radius: 0.45em;
  background: var(--night);
  color: #f1eee8;
  font-size: 0.72em;
  line-height: 1.35;
}

.z-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6em;
  padding-bottom: 0.6em;
  margin-bottom: 0.7em;
  border-bottom: 1px solid currentColor;
  font-size: 0.82em;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.z-card-head-big {
  font-size: 1.15em;
  letter-spacing: -0.01em;
  text-transform: none;
  border-bottom: 0;
  margin-bottom: 0.3em;

  small {
    font-size: 0.62em;
    font-weight: 400;
    opacity: 0.7;
  }
}

.z-card-title {
  margin-bottom: 0.35em;
  font-size: 1.3em;
  font-weight: 700;
  color: #f2c230;
}

.z-chip {
  flex: 0 0 auto;
  padding: 0.25em 0.7em;
  border: 1px solid currentColor;
  border-radius: 99em;
  font-size: 0.8em;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: none;
  white-space: nowrap;
}

.z-chip-on {
  border-color: transparent;
  background: #f1eee8;
  color: var(--night);
}

.z-facts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.8em 1em;

  dt {
    font-size: 0.72em;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    opacity: 0.6;
  }

  dd {
    margin-top: 0.15em;
    font-weight: 700;
  }
}

/* page 5 */
.z-numbers {
  padding-left: 17%;
}

.z-tab {
  position: absolute;
  top: 0;
  right: 8%;
  display: flex;
  flex-direction: column;
  gap: 0.2em;
  padding: 1.4em 0.9em 0.9em;
  min-width: 26%;
  background: var(--night);
  color: #f1eee8;
  font-size: 0.5em;

  b {
    font-size: 1.3em;
  }

  span:last-child {
    margin-top: 0.6em;
    font-size: 1.4em;
  }
}

.z-giant {
  margin-top: 0.4em;
  font-size: 5.6em;
  font-weight: 400;
  line-height: 0.9;
  letter-spacing: -0.06em;
}

.z-giant-label {
  align-self: flex-end;
  width: 58%;
  font-size: 0.9em;
  line-height: 1.05;
  letter-spacing: -0.02em;
}

.z-vertical {
  position: absolute;
  left: 7%;
  top: 46%;
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  font-size: 0.48em;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.z-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 1.2em;
  margin-top: 1em;
  border-top: 1px solid var(--ink);

  div {
    padding: 0.55em 0;
    border-bottom: 1px solid var(--rule);
  }

  dt {
    font-size: 1.4em;
    line-height: 1.1;
    letter-spacing: -0.04em;
  }

  dd {
    font-size: 0.5em;
    color: var(--ink-dim);
  }
}

/* page 6: the shelf's page counts, this book in the accent */
.z-chart {
  padding: 0.85em 0.9em 0.9em;
  border-radius: 0.45em;
  background: rgba(214, 196, 168, 0.45);
  font-size: 0.72em;

  .z-card-head {
    border-bottom-color: var(--rule);
  }

  .z-chip-on {
    background: var(--ink);
    color: var(--paper);
  }
}

.z-bars {
  display: flex;
  align-items: flex-end;
  gap: 0.35em;
  height: 12.5em;
}

.z-bar {
  position: relative;
  flex: 1;
  background: #b9b1a3;

  i {
    position: absolute;
    bottom: 100%;
    left: 50%;
    transform: translateX(-50%);
    padding-bottom: 0.2em;
    font-style: normal;
    font-weight: 700;
    color: var(--accent);
  }
}

.z-bar-on {
  background: var(--accent);
}

/* page 7 */
.z-next {
  display: flex;
  flex-direction: column;

  li {
    display: grid;
    grid-template-columns: 38% 1fr;
    align-items: center;
    gap: 0.8em;
    padding: 0.75em 0;
    border-bottom: 1px solid var(--rule);
  }
}

.z-next-when {
  display: flex;
  flex-direction: column;
  font-size: 1.15em;
  line-height: 1;
  letter-spacing: -0.03em;

  small {
    margin-top: 0.3em;
    font-size: 0.42em;
    letter-spacing: 0;
    color: var(--accent);
  }
}

.z-next-what {
  font-size: 0.6em;
  line-height: 1.3;
}

.z-spines {
  display: flex;
  align-items: flex-end;
  gap: 0.3em;
  height: 6em;
  margin: 0.6em 0 0.8em;

  span {
    flex: 1;
    height: 70%;
    border-radius: 1px;
    opacity: 0.85;
  }

  .z-spine-on {
    height: 100%;
    opacity: 1;
    outline: 1px solid #f1eee8;
    outline-offset: 2px;
  }
}

.z-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4em;
}

/* page 8 */
.z-sign-off {
  margin-bottom: 0.4em;
  font-size: 2.6em;
}

.z-credits {
  width: 60%;
  margin-top: 1.4em;
  padding-top: 0.6em;
  border-top: 1px solid var(--ink);
}

.z-back-circle {
  position: absolute;
  right: -16%;
  bottom: -10%;
  width: 68%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--accent);
}

.z-wordmark {
  position: relative;
  font-size: 0.8em;
  font-weight: 700;
  letter-spacing: -0.02em;
}

/* where the reader is, as the reference marks it */
.flip-dots {
  display: flex;
  justify-content: center;
  gap: 10px;
  margin-top: var(--space-md);

  span {
    width: 7px;
    height: 7px;
    border-radius: 1px;
    background: var(--color-beige-700);
    transition: background-color 0.3s ease;
  }

  .flip-dot-on {
    background: var(--accent);
  }
}

@media (prefers-reduced-motion: reduce) {
  .flip-stage,
  .flip-dots span {
    transition: none;
  }
}
</style>
