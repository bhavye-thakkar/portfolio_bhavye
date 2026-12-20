<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { t } from "../../../i18n/utils/translate";
import { cv, cvReading } from "../state";
import { lenis } from "../../../composables/useScroll";
import { cvFile, cvHeader, cvPages, cvSections } from "../../../content/cv";
import Plus from "../../../components/icons/Plus.vue";
import CvEntry from "./CvEntry.vue";
import CvFolder from "./CvFolder.vue";

/**
 * ─── THE CV: A FOLDER, AND THE SHEET IT OPENS INTO ────────────────────────
 *
 * What the CV on the desk opens into. First the folder (`CvFolder.vue`): open
 * it and its four pages slide out over the table. Pick one up and it grows into
 * the reading sheet below, which is the WHOLE document opened at that page, so
 * a visitor reads on by scrolling instead of going back for the next page.
 *
 * The sheet is a transcription of the owner's own PDF, same sections, same
 * order, same two-column shape, same words, so a visitor who reads it here and
 * a visitor who downloads the file get the same document. `content/cv.ts` is
 * the only source; nothing on this page is written for it.
 *
 * ── IT IS BUILT LIKE `ObjectDetail`, NOT LIKE A PAGE ──────────────────────
 *
 * A layer over a home page that stays live underneath: nothing is replaced, so
 * nothing has to be rebuilt, and closing is a flag. Four things have to be
 * handled, split between this file and `App.vue`:
 *
 *   · Lenis is stopped, so a wheel over the sheet cannot scroll the section
 *     behind it and drag the X-ray timeline while the CV is up. The wrapper
 *     also carries `data-lenis-prevent`, because stopping Lenis is not enough
 *     - it still swallows wheel events, and without the attribute this panel's
 *     own `overflow-y: auto` would never receive one and everything below the
 *     fold would be unreachable.
 *   · `data-scene-blocker`, or the pointer keeps hovering and clicking scene
 *     objects straight through the sheet, including the document that opened
 *     it.
 *   · Focus moves here on open, because it is modal. Escape goes back one step
 *     at a time: the sheet, then the folder, then the desk.
 *   · NO second header. `App.vue` mounts exactly one `<Header>`; this covers it
 *     (see `--z-index-cv`) rather than adding another.
 */

const panelRef = ref<HTMLElement | null>(null);
const sheetRef = ref<HTMLElement | null>(null);
const folderRef = ref<InstanceType<typeof CvFolder> | null>(null);

/** The page the visitor picked up, null while they are at the folder. */
const page = ref<number | null>(null);

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

/** The sheet, shrunk onto the print it came from: the far end of both moves. */
const onPrint = (index: number, sheet: HTMLElement): Keyframe => {
  const print = folderRef.value?.page(index)?.getBoundingClientRect();
  if (!print) return { opacity: 0 };
  const box = sheet.getBoundingClientRect();
  // the part of a long sheet that is on screen is what has to land on the print
  const top = Math.max(0, box.top);
  return {
    opacity: 0,
    transformOrigin: `0 ${top - box.top}px`,
    transform: `translate(${print.left - box.left}px, ${print.top - top}px) scale(${print.width / box.width})`,
  };
};

const read = async (index: number) => {
  page.value = index;
  await nextTick();
  const sheet = sheetRef.value;
  const scroller = panelRef.value?.parentElement;
  if (!sheet || !scroller) return;

  // the first page starts at the masthead, the others at their own section
  const section = cvPages[index]?.sections[0] ?? 0;
  const row = sheet.querySelectorAll(".cv-section")[section];
  scroller.scrollTop = section && row ? row.getBoundingClientRect().top + scroller.scrollTop - 24 : 0;
  sheet.focus({ preventScroll: true });

  const from = onPrint(index, sheet);
  const { transformOrigin } = from;
  sheet.animate([from, { opacity: 1, offset: 0.35 }, { opacity: 1, transformOrigin, transform: "none" }], {
    duration: reduced.matches ? 0 : 520,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  });
};

let returning = false;

const backToFolder = async () => {
  const sheet = sheetRef.value;
  const index = page.value;
  if (returning || !sheet || index === null) return;
  returning = true;
  const to = onPrint(index, sheet);
  await sheet
    .animate([{ opacity: 1, transformOrigin: to.transformOrigin, transform: "none" }, to], {
      duration: reduced.matches ? 0 : 280,
      easing: "cubic-bezier(0.4, 0, 0.6, 1)",
      fill: "forwards",
    })
    .finished.catch(() => {});
  returning = false;
  page.value = null;
  await nextTick();
  folderRef.value?.page(index)?.focus({ preventScroll: true });
};

const closeLabel = computed(() => t(page.value === null ? "close-cv" : "back-to-the-folder"));
const handleClose = () => (page.value === null ? cv.close() : backToFolder());

const handleKeydown = (event: KeyboardEvent) => {
  if (event.key !== "Escape") return;
  if (page.value === null && folderRef.value?.open) folderRef.value.close();
  else handleClose();
};

watch(
  cvReading,
  async (isReading) => {
    if (isReading) {
      lenis.value?.stop();
      window.addEventListener("keydown", handleKeydown);
      await nextTick();
      panelRef.value?.focus({ preventScroll: true });
      return;
    }

    window.removeEventListener("keydown", handleKeydown);
    lenis.value?.start();
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleKeydown);
  lenis.value?.start();
});
</script>

<template>
  <article ref="panelRef" class="cv-panel" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="cv-title">
    <CvFolder ref="folderRef" :inert="page !== null" @read="read" />

    <Transition name="cv-scrim">
      <div v-if="page !== null" class="cv-scrim" aria-hidden="true"></div>
    </Transition>

    <button type="button" class="cv-close" :aria-label="closeLabel" data-sound="click" @click="handleClose">
      <Plus class="cv-close-icon" />
    </button>

    <div v-if="page !== null" ref="sheetRef" class="cv-sheet" tabindex="-1">
      <header class="cv-masthead">
        <h2 class="cv-name">{{ cvHeader.name }}</h2>
        <p class="cv-role">{{ cvHeader.role }}</p>
      </header>

      <!-- Contact is a labelled row of its own in the PDF, above the first
           rule, so it is one here too rather than being folded into the
           masthead. -->
      <section class="cv-row">
        <p class="cv-row-label">{{ t("cv-contact") }}</p>
        <!-- Two columns, grouped rather than flowed: the PDF stacks Email
             above Portfolio on the left and puts Address on its own on the
             right. Flowing six cells into a 2 x 3 grid instead put Address
             beside Email and left the URL in a half-width cell, where it broke
             mid-domain. -->
        <div class="cv-row-body cv-contact">
          <div>
            <p>
              <strong>{{ t("cv-email") }}</strong>
              <a :href="`mailto:${cvHeader.email}`">{{ cvHeader.email }}</a>
            </p>
            <p>
              <strong>{{ t("cv-portfolio") }}</strong>
              <a :href="cvHeader.portfolio" target="_blank" rel="noopener noreferrer">{{ cvHeader.portfolio }}</a>
            </p>
          </div>
          <div>
            <p>
              <strong>{{ t("cv-address") }}</strong>
              <span>{{ cvHeader.address }}</span>
            </p>
          </div>
        </div>
      </section>

      <section v-for="section in cvSections" :key="section.label" class="cv-row cv-section">
        <p class="cv-row-label">{{ section.label }}</p>
        <div class="cv-row-body" :class="{ 'cv-row-body-two-up': section.columns === 2 }">
          <CvEntry v-for="entry in section.entries" :key="entry.title" :entry="entry" />
        </div>
      </section>

      <footer class="cv-end">
        <!-- Straight at the PDF this page was transcribed from, so the reader
             and the download can never be two different documents. -->
        <a
          class="cv-action"
          :href="cvFile"
          target="_blank"
          rel="noopener noreferrer"
          data-sound="click"
          data-hoversound="hover"
        >
          {{ t("open-full-cv") }}
        </a>
        <button type="button" class="cv-action cv-action-ghost" data-sound="click" @click="backToFolder">
          {{ t("back-to-the-folder") }}
        </button>
      </footer>
    </div>
  </article>
</template>

<style scoped lang="scss">
.cv-panel {
  position: relative;
  min-height: 100%;
  width: 100%;
  outline: none;
  font-family: "ProFontWindows";
}

/* Ink rather than blue: the table behind this is already deep blue, and a blue
   wash over it reads as the contrast dropping rather than as the lights going
   down. */
.cv-scrim {
  position: fixed;
  inset: 0;
  /* or it swallows the first click on the folder while it fades out; the folder
     is inert for as long as the sheet is up */
  pointer-events: none;
  background: rgba(4, 10, 20, 0.82);

  &-enter-active,
  &-leave-active {
    transition: opacity 0.3s var(--ease-smooth);
  }

  &-enter-from,
  &-leave-to {
    opacity: 0;
  }
}

/* The document. Paper-coloured on purpose, this is the sheet that came out of
   the folder, so it is the one surface on the site that is not HUD. */
.cv-sheet {
  position: relative;
  outline: none;
  width: 100%;
  max-width: 52rem;
  margin: 0 auto;
  padding: var(--space-xl) var(--space-lg) var(--space-xxl);
  display: flex;
  flex-direction: column;
  background: #fdfcfa;
  color: #1c1c1c;
  border-radius: var(--radius-md);
  box-shadow:
    0 0 0 1px rgba(52, 191, 255, 0.35),
    0 30px 90px rgba(2, 8, 18, 0.55);

  @include mixins.landscape {
    margin: var(--space-xl) auto var(--space-xxl);
    padding: var(--space-xxl) var(--space-xxl) var(--space-xl);
  }
}

/* The header's round button, in the header's own seat. Fixed, so it is still
   there when the sheet opens at its last section. */
.cv-close {
  position: fixed;
  z-index: 2;
  top: calc((var(--height-header) - 44px) / 2);
  right: var(--space-outer);
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: var(--stroke-sm) solid var(--color-cyan-400);
  background: var(--color-dark-blue-500);
  cursor: pointer;
  transition: background-color 0.18s ease-in-out;
  --icon-color: var(--color-white-400);

  /* The site has no dedicated close glyph; a plus turned 45deg is one, and it
     is already the icon every other dismiss on the page uses. */
  &-icon {
    width: 0.8rem;
    transform: rotate(45deg);
  }

  &:focus-visible {
    outline: 2px solid #ffffff;
    outline-offset: 2px;
  }

  @include mixins.hover {
    &:hover {
      background: var(--color-cyan-500);
    }
  }
}

/* ── masthead: name left, role right, the way the document sets it ───────── */
.cv-masthead {
  display: flex;
  flex-direction: column;
  gap: var(--space-xxs);
  padding-bottom: var(--space-lg);
  padding-right: 2.5rem;

  @include mixins.landscape {
    flex-direction: row;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-lg);
  }
}

.cv-name {
  font-size: var(--font-size-title-sm);
  font-weight: 700;
  letter-spacing: 0.01em;
}

.cv-role {
  font-size: var(--font-size-md);
  font-weight: 700;
  /* The PDF letterspaces this line hard, and it is the one flourish in an
     otherwise plain document. */
  letter-spacing: 0.28em;
  text-transform: uppercase;
}

/* ── the body: a label column and a content column, ruled off from one another
      the way the document is ───────────────────────────────────────────── */
.cv-row {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-xs);
  padding: var(--space-md) 0;
  border-top: 1px solid rgba(28, 28, 28, 0.55);

  @include mixins.landscape {
    grid-template-columns: 11rem 1fr;
    gap: var(--space-lg);
    padding: var(--space-lg) 0;
  }

  &-label {
    font-size: var(--font-size-xs);
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    line-height: 1.35;
  }

  &-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
    min-width: 0;

    /* Certificates are set two-up in the document. Below `md` they stack, or a
       four-word certificate name becomes four lines. */
    &-two-up {
      @include mixins.mq("md") {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: var(--space-md) var(--space-lg);
      }
    }
  }
}

.cv-contact {
  gap: var(--space-xxs);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-copy);

  > div {
    display: flex;
    flex-direction: column;
    gap: var(--space-xxs);
    min-width: 0;
  }

  strong {
    font-weight: 700;
    margin-right: var(--space-xs);
  }

  a {
    color: #1b6f9c;
    text-decoration: underline;
    text-underline-offset: 2px;
    /* Long URLs must not push the sheet wider than the phone. */
    overflow-wrap: anywhere;
  }

  /* The left column takes the wider share: it carries an email address and a
     URL, the right one carries two words. */
  @include mixins.landscape {
    display: grid;
    grid-template-columns: 1.45fr 1fr;
    gap: var(--space-xxs) var(--space-lg);
  }
}

.cv-end {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
  padding-top: var(--space-lg);
  border-top: 1px solid rgba(28, 28, 28, 0.55);
}

.cv-action {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-xs) var(--space-md);
  border-radius: var(--radius-sm);
  border: var(--stroke-sm) solid #1b6f9c;
  background: #1b6f9c;
  color: #ffffff;
  font-size: var(--font-size-sm);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  cursor: pointer;
  transition:
    background-color 0.18s ease-in-out,
    color 0.18s ease-in-out;

  &-ghost {
    background: transparent;
    color: #1b6f9c;
  }

  @include mixins.hover {
    &:hover {
      background: #1c1c1c;
      border-color: #1c1c1c;
      color: #ffffff;
    }
  }
}
</style>
