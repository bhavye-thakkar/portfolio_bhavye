<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import Breadcrumbs from "../../../components/Breadcrumbs.vue";
import ArrowRight from "../../../components/icons/ArrowRight.vue";
import { t } from "../../../i18n/utils/translate";
import BookFlip from "./BookFlip.vue";
import { bookBySlug, shelfOf, bookLede, bookSources } from "../../../content/library";
import { bookId, recentBookId } from "../../../composables/useRouteObserver";
import { useRouter } from "../../../composables/useRouter";
import { useFirstRoute } from "../../../composables/useFirstRoute";
import { lenis } from "../../../composables/useScroll";
import { createScrollOwner } from "../../../composables/useScrollOwner";

/**
 * ─── /library/:slug ───────────────────────────────────────────────────────
 *
 * One book, turned over and opened. A layer over the shelves (which hold
 * still and go `inert` underneath, see Library.vue), not a page that replaces
 * them, so closing is a fade and the shelves are exactly where they were.
 *
 * Built the way the object pages are, and for the same reasons (ObjectDetail.vue):
 *   · the wrapper in App.vue is its own scroller and carries
 *     `data-lenis-prevent` and `data-scene-blocker`;
 *   · Lenis is stopped while it is up, and the scroller cancels the two
 *     boundary touches iOS would otherwise hand to the page (useScrollOwner);
 *   · focus moves here on open, Escape closes, the browser's Back closes.
 *
 * ── THE OPENING ───────────────────────────────────────────────────────────
 *
 * The clicked book comes off the shelf toward the reader (Library.vue,
 * `openingSlug`) while this page fades in over it. The book on this page is a
 * flip book (BookFlip.vue): it rises in closed, and once it has settled its
 * cover turns over to the endpaper and the title page; from there the reader
 * leafs through it by clicking a page or with the arrow keys. One timer,
 * nothing that can pile up on reopening. Reduced motion: the book stays
 * closed until the reader turns the cover.
 *
 * The flip book is torn down a little after the page has faded out (`live`),
 * not with the route: it holds a window listener and a WebGL context, and
 * this component stays mounted for the whole visit.
 *
 * Nothing on this page is written about the person. The description is a
 * factual line about the book; the note is the owner's to write, and until
 * it is, the page says so rather than inventing one.
 */

const router = useRouter();
const { isFirstRoute } = useFirstRoute();

// `recentBookId`, so the copy stays while the panel fades out.
const entry = computed(() => bookBySlug(recentBookId.value ?? ""));
const shelf = computed(() => (entry.value ? shelfOf(entry.value.slug) : undefined));

const panelRef = ref<HTMLElement | null>(null);
const scroll = createScrollOwner();

/** The cover is open. Set a beat after the page has faded in; cleared the moment it closes. */
const opened = ref(false);
/** After the route fade (App.vue, 0.5s) has mostly run, so the swing is seen on a settled page. */
const OPEN_AFTER_MS = 380;
let openTimer: ReturnType<typeof setTimeout> | null = null;
/** The flip book exists. Cleared once the closing fade (App.vue, 0.5s) is over. */
const live = ref(false);
let teardownTimer: ReturnType<typeof setTimeout> | undefined;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const close = () => {
  // Opened cold, there is nothing behind this page: it becomes the library in
  // place (replace, not push: a pushed /library left this book one step back,
  // and the header's own back button reopened the book just closed).
  if (isFirstRoute.value) router.replace("/library");
  else router.back();
};

const handleKeydown = (event: KeyboardEvent) => {
  if (event.key !== "Escape") return;
  close();
};

watch(
  bookId,
  async (id) => {
    if (openTimer) {
      clearTimeout(openTimer);
      openTimer = null;
    }
    clearTimeout(teardownTimer);
    if (id) {
      opened.value = false;
      live.value = true;
      lenis.value?.stop();
      await nextTick();
      if (bookId.value !== id) return;
      window.addEventListener("keydown", handleKeydown);
      scroll.own(panelRef.value?.parentElement ?? null);
      panelRef.value?.focus({ preventScroll: true });
      if (!reducedMotion()) {
        openTimer = setTimeout(() => {
          openTimer = null;
          opened.value = bookId.value === id;
        }, OPEN_AFTER_MS);
      }
      return;
    }
    opened.value = false;
    teardownTimer = setTimeout(() => (live.value = false), 600);
    window.removeEventListener("keydown", handleKeydown);
    scroll.release();
    lenis.value?.start();
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (openTimer) clearTimeout(openTimer);
  clearTimeout(teardownTimer);
  window.removeEventListener("keydown", handleKeydown);
  scroll.release();
});
</script>

<template>
  <article v-if="entry" ref="panelRef" class="book-page" tabindex="-1" :aria-labelledby="`book-title-${entry.slug}`">
    <div class="book-page-inner">
      <!-- The way back is the site header's own back button, which sits right
           above this and is labelled "Back to the library"; a second arrow
           here read as a stray symbol. The breadcrumb stays: it is the page's
           place in the site, for a reader and for a crawler. -->
      <Breadcrumbs
        class="book-breadcrumbs"
        variant="light"
        :trail="[
          { label: t('home'), to: '/' },
          { label: t('library'), to: '/library' },
        ]"
        :current="entry.title"
      />

      <div class="book-layout">
        <figure class="book-figure">
          <BookFlip v-if="live" :key="entry.slug" :book="entry" :open="opened" />
        </figure>

        <div class="book-text">
          <header class="book-masthead">
            <p v-if="shelf" class="book-eyebrow">{{ shelf.title }}</p>
            <h1 :id="`book-title-${entry.slug}`" class="book-title">{{ entry.title }}</h1>
            <p class="book-author">{{ entry.author }}</p>
            <p class="book-lede">{{ bookLede(entry) }}</p>
          </header>

          <dl class="book-facts">
            <div class="book-facts-item">
              <dt>{{ t("published") }}</dt>
              <dd>{{ entry.year }}</dd>
            </div>
            <div v-if="entry.series" class="book-facts-item">
              <dt>{{ t("series") }}</dt>
              <dd>
                {{ entry.series.name }},
                {{ entry.series.of ? t("book-n-of-m", { n: entry.series.volume, m: entry.series.of }) : t("book-n", { n: entry.series.volume }) }}
              </dd>
            </div>
            <div class="book-facts-item">
              <dt>{{ t("length") }}</dt>
              <dd>{{ t("about-n-pages", { n: entry.pages }) }}</dd>
            </div>
            <div v-if="shelf" class="book-facts-item">
              <dt>{{ t("group") }}</dt>
              <dd>{{ shelf.title }}</dd>
            </div>
            <div v-if="bookSources[entry.slug]" class="book-facts-item">
              <dt>{{ t("source") }}</dt>
              <dd>
                <a :href="bookSources[entry.slug]?.url" target="_blank" rel="noopener" class="book-source">{{ bookSources[entry.slug]?.label }}</a>
              </dd>
            </div>
          </dl>

          <p class="book-description">{{ entry.description }}</p>

          <section class="book-note" :aria-label="t('note')">
            <p class="book-note-label">{{ t("note") }}</p>
            <p v-if="entry.personalNote" class="book-note-body">{{ entry.personalNote }}</p>
            <p v-else class="book-note-placeholder">{{ t("note-placeholder") }}</p>
          </section>

          <footer class="book-end">
            <!-- A real link for the crawler and the middle click, but a click
                 goes back through history rather than pushing /library on top. -->
            <a href="/library" class="book-back" data-cursor="circle-black" data-sound="click" data-hoversound="hover" @click.prevent="close">
              <ArrowRight class="book-back-icon" />
              <span>{{ t("back-to-the-library") }}</span>
            </a>
          </footer>
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped lang="scss">
.book-page {
  --page-ink: var(--color-text-400);
  --page-ink-dim: var(--color-text-300);
  --page-rule: var(--color-beige-700);

  position: relative;
  min-height: 100%;
  width: 100%;
  background: var(--color-background-400);
  color: var(--page-ink);
  outline: none;
}

.book-page-inner {
  width: 100%;
  max-width: var(--breakpoint-xxxl);
  margin: 0 auto;
  padding: calc(var(--height-header) + var(--space-sm)) var(--space-outer) var(--space-xxxl);
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
}

.book-back {
  @include mixins.tap-area;
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  width: fit-content;
  font-size: var(--font-size-sm);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--page-ink-dim);
  transition: color 0.15s ease-in-out;
  --icon-color: var(--page-ink-dim);

  &-icon {
    width: var(--icon-size-xs);
    transform: rotate(180deg);
    transition: transform 0.2s var(--ease-smooth);
  }

  @include mixins.hover {
    &:hover {
      color: var(--page-ink);
      --icon-color: var(--page-ink);

      .book-back-icon {
        transform: rotate(180deg) translateX(4px);
      }
    }
  }
}

.book-layout {
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);

  @include mixins.landscape {
    @include mixins.mq("md") {
      flex-direction: row;
      align-items: flex-start;
      gap: var(--space-xxxl);
    }
  }
}

/* The flip book's column: as wide as an open book (BookFlip.vue sizes it). */
.book-figure {
  margin: 0;
  display: flex;
  justify-content: center;
  padding: var(--space-md) 0 var(--space-lg);

  @include mixins.landscape {
    @include mixins.mq("md") {
      flex: 0 0 auto;
      position: sticky;
      top: calc(var(--height-header) + var(--space-xl));
    }
  }
}

.book-text {
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
  max-width: 62ch;
}

.book-masthead {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.book-eyebrow {
  font-size: var(--font-size-xs);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--page-ink-dim);
}

.book-title {
  font-size: var(--font-size-title-md);
  font-weight: 900;
  line-height: var(--line-height-title);
  letter-spacing: 0.01em;
  text-wrap: balance;

  @include mixins.mq("md") {
    font-size: var(--font-size-title-lg);
  }
}

.book-author {
  font-size: var(--font-size-lg);
  color: var(--page-ink-dim);
}

.book-facts {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding-top: var(--space-md);
  border-top: var(--stroke-sm) solid var(--page-rule);

  &-item {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-xs) var(--space-md);

    dt {
      flex: 0 0 auto;
      min-width: 8rem;
      font-size: var(--font-size-xs);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--page-ink-dim);
    }

    dd {
      flex: 1 1 14rem;
      font-size: var(--font-size-md);
    }
  }
}

.book-lede {
  font-size: var(--font-size-sm);
  line-height: var(--line-height-copy);
  opacity: 0.8;
  text-wrap: pretty;
}

.book-source {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.book-description {
  font-size: var(--font-size-lg);
  line-height: 1.45;
  text-wrap: pretty;

  @include mixins.mq("md") {
    font-size: var(--font-size-xl);
  }
}

.book-note {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding-top: var(--space-md);
  border-top: var(--stroke-sm) solid var(--page-rule);

  &-label {
    font-size: var(--font-size-xs);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--page-ink-dim);
  }

  &-body {
    font-size: var(--font-size-md);
    line-height: var(--line-height-copy);
    text-wrap: pretty;
  }

  &-placeholder {
    font-size: var(--font-size-md);
    line-height: var(--line-height-copy);
    color: var(--page-ink-dim);
  }
}

.book-end {
  padding-top: var(--space-md);
  border-top: var(--stroke-sm) solid var(--page-rule);
}

@media (prefers-reduced-motion: reduce) {
  .book-back-icon {
    transition: none;
  }
}
</style>
