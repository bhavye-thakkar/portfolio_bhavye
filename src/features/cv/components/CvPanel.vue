<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { t } from "../../../i18n/utils/translate";
import { cv, cvCovers, cvReading } from "../state";
import { lenis } from "../../../composables/useScroll";
import Plus from "../../../components/icons/Plus.vue";
import CvFolder from "./CvFolder.vue";

/**
 * ─── THE CV, OVER THE PAGE ────────────────────────────────────────────────
 *
 * The dialog the folder opens in. It is built like `ObjectDetail`, not like a
 * page: a layer over a home page that stays live underneath, so nothing has to
 * be rebuilt and closing is a flag. What has to be handled is split between this
 * file and `App.vue`:
 *
 *   · Lenis is stopped, so a wheel over the CV cannot scroll the section behind
 *     it. The wrapper also carries `data-lenis-prevent`, because a stopped
 *     Lenis still swallows wheel events and the CV would not scroll either, and
 *     `styles/index.scss` locks the page itself while it is up.
 *   · `data-scene-blocker`, or the pointer keeps hovering and clicking scene
 *     objects straight through it, including the CV that opened it.
 *   · Focus moves here on open and goes back on close, and Escape closes it,
 *     because it is modal.
 *   · NO second header. `App.vue` mounts exactly one `<Header>`; this covers it
 *     (see `--z-index-cv`) rather than adding another.
 */

const panelRef = ref<HTMLElement | null>(null);
const folderRef = ref<InstanceType<typeof CvFolder> | null>(null);
const opener = document.activeElement;

const handleKeydown = (event: KeyboardEvent) => {
  if (event.key === "Escape") cv.close();
  else if (event.key === "ArrowRight") folderRef.value?.turnBy(1);
  else if (event.key === "ArrowLeft") folderRef.value?.turnBy(-1);
};

/** A little longer than the wrapper's fade (--transition-route-duration). */
const covered = setTimeout(() => (cvCovers.value = cvReading.value), 600);

onMounted(async () => {
  lenis.value?.stop();
  window.addEventListener("keydown", handleKeydown);
  await nextTick();
  panelRef.value?.focus({ preventScroll: true });
});

onBeforeUnmount(() => {
  clearTimeout(covered);
  window.removeEventListener("keydown", handleKeydown);
  lenis.value?.start();
  if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
});
</script>

<template>
  <article ref="panelRef" class="cv-panel" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="cv-title">
    <CvFolder ref="folderRef" />

    <button type="button" class="cv-close" :aria-label="t('close-cv')" data-sound="click" @click="cv.close()">
      <Plus class="cv-close-icon" />
    </button>
  </article>
</template>

<style scoped lang="scss">
.cv-panel {
  min-height: 100%;
  width: 100%;
  outline: none;
  font-family: "ProFontWindows";
}

/* The header's round button, in the header's own seat. Fixed, so it is still
   there at the foot of a page that scrolls. */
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
</style>
