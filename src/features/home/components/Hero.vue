<script setup>
import Button from "../../../components/Button.vue";
import Banner from "../../../components/Banner.vue";
import { preloaderVisible } from "../../../composables/usePreloader";
import { t } from "../../../i18n/utils/translate";
import AppearingText from "../../../components/AppearingText.vue";
import Link from "../../../components/Link.vue";
import { roomObjects } from "../../../content/objects";
import { onBeforeUnmount, onMounted, ref } from "vue";
import gsap from "gsap";
import { Vector3 } from "three";
import { hotspots3D } from "../../../three/objects/room/hotspots";
import { camera } from "../../../three/core/camera";
import { threeSizes } from "../../../three/utils/sizes";
import { sizes } from "../../../utils/sizes";

/* ── "SEE WHAT I'M READING", PINNED TO THE SHELF ─────────────────────────
   The books on the shelf open the library, but nothing said so until the
   pointer happened to cross them. This label rides the books' own box on
   screen: to their left in landscape, above them on a phone (they sit at the
   screen's left edge there). It shows only while the books can be clicked:
   the box is empty before the scene boots and once the room scrolls away.
   Hovering it lights the books, so the words and the object read as one. */
const reading = ref(null);
const corner = new Vector3();
let placed = "";

const placeReading = () => {
  const el = reading.value;
  if (!el) return;
  const box = hotspots3D.booksBox();
  let next = "";
  if (box && !box.isEmpty()) {
    // ponytail: the 8 corners projected each frame, trivial next to the render.
    let left = Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      const p = camera.project(corner);
      left = Math.min(left, p.x);
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
    }
    const x = left + threeSizes.width / 2;
    const y = (sizes.isLandscape ? (top + bottom) / 2 : top) + threeSizes.height / 2;
    next = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  if (next === placed) return;
  placed = next;
  if (next) el.style.transform = next;
  el.classList.toggle("hero-reading-on", !!next);
};

onMounted(() => gsap.ticker.add(placeReading));
onBeforeUnmount(() => {
  gsap.ticker.remove(placeReading);
  hotspots3D.hint(null);
});
</script>

<template>
  <div class="hero">
    <div class="hero-content grid">
      <div class="hero-content-inner" id="hero-content-inner">
        <div class="hero-content-copys">
          <!-- Hidden while the loader is up: its name flies from the middle of
               the screen to exactly this box and this title takes over in the
               same frame (usePreloader.ts, `land`). -->
          <!-- tabindex -1: where the header's back-to-top button sends focus. -->
          <h1 class="hero-title" :class="{ 'hero-title-pending': preloaderVisible }" tabindex="-1">Bhavye <br />Thakkar</h1>
          <Banner
            class="hero-banner"
            :copy="t('job-title')"
            :titles="[t('job-title-ai'), t('job-title'), t('job-title-app'), t('job-title-agentic')]"
            v-if="!preloaderVisible"
          />
        </div>
      </div>
    </div>

    <!-- ── THE 3D HOTSPOTS, FOR EVERYONE ELSE ────────────────────────────
         The orchid and the painting are clicked with a pointer against a
         WebGL canvas, which is nothing at all to a keyboard or a screen
         reader. These are the same two destinations as real links: skipped
         over silently by a mouse user, announced in the tab order, and
         drawn on screen the moment one of them takes focus. -->
    <nav class="hero-objects" :aria-label="t('in-the-room')">
      <Link
        v-for="object in roomObjects"
        :key="object.slug"
        :to="`/object/${object.slug}`"
        class="hero-objects-link"
        data-cursor="circle-black"
        data-sound="click"
        data-hoversound="hover"
        >{{ object.hotspotLabel }}</Link
      >
      <!-- The books on the shelf open the library (three/objects/room/hotspots.ts). -->
      <Link to="/library" class="hero-objects-link" data-cursor="circle-black" data-sound="click" data-hoversound="hover">{{
        t("open-the-library")
      }}</Link>
    </nav>

    <!-- The pointer's way in to the books; the keyboard's is the link above. -->
    <div ref="reading" class="hero-reading" aria-hidden="true">
      <Link
        to="/library"
        tabindex="-1"
        class="hero-reading-chip"
        data-scene-blocker
        data-cursor="circle-black"
        data-sound="click"
        data-hoversound="hover"
        @pointerenter="hotspots3D.hint('library')"
        @pointerleave="hotspots3D.hint(null)"
        >{{ t("see-what-im-reading") }}<span class="hero-reading-arrow">→</span></Link
      >
    </div>
  </div>
</template>

<style scoped lang="scss">
/* Off-screen rather than `display: none` or `visibility: hidden`, both of
   which take an element out of the tab order entirely, which would leave the
   two objects reachable by mouse only. On focus it comes back on screen as a
   normal chip, so a keyboard user can see what they have landed on. */
.hero-objects {
  position: absolute;
  top: calc(var(--height-header) + var(--space-sm));
  left: var(--space-outer);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-xs);
  z-index: 1;

  &-link {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;

    &:focus-visible {
      position: relative;
      width: auto;
      height: auto;
      overflow: visible;
      clip-path: none;
      padding: var(--space-xs) var(--space-sm);
      background-color: var(--color-beige-500);
      color: var(--color-text-400);
      border-radius: var(--radius-md);
      font-size: var(--font-size-sm);
      font-weight: 700;
      /* The ring is the outline (it follows the radius), so it reads as focus to any tool that checks for one. */
      outline: var(--stroke-md) solid var(--color-text-400);
    }
  }
}

/* Fixed at the viewport origin; the script moves it onto the books (the canvas
   is the viewport, so its projection is viewport pixels). The chip hangs off
   that point: left of it in landscape, above it in portrait. */
.hero-reading {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 1;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity 0.4s var(--ease-smooth),
    visibility 0s linear 0.4s;

  &-on {
    opacity: 1;
    visibility: visible;
    transition:
      opacity 0.4s var(--ease-smooth) 0.2s,
      visibility 0s;
  }

  &-chip {
    position: absolute;
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    padding: var(--space-xs) var(--space-sm);
    white-space: nowrap;
    background-color: var(--color-beige-500);
    color: var(--color-text-400);
    border: var(--stroke-sm) solid var(--color-beige-700);
    border-radius: 999px;
    font-size: var(--font-size-sm);
    font-weight: 700;
    pointer-events: auto;
    /* Portrait: sits on the books' top-left corner, 10px clear above them. */
    transform: translateY(calc(-100% - 10px));
    transition: background-color 0.2s ease-in-out;

    @include mixins.landscape {
      /* Landscape: ends 16px short of the books, centred on them. */
      transform: translate(calc(-100% - 16px), -50%);
    }

    @include mixins.hover {
      &:hover {
        background-color: var(--color-beige-600);
      }
    }
  }

  &-arrow {
    display: inline-block;
    color: var(--color-orange-400);
    /* Portrait: first, pointing down at the books under the chip's left end.
       Landscape: last, pointing sideways at them. */
    order: -1;
    transform: rotate(90deg);
    transition: transform 0.25s var(--ease-smooth);

    @include mixins.landscape {
      order: 0;
      transform: none;
    }
  }

  @include mixins.hover {
    &-chip:hover &-arrow {
      transform: rotate(90deg) translateX(3px);

      @include mixins.landscape {
        transform: translateX(3px);
      }
    }
  }
}

.hero {
  max-height: calc(var(--lvh) * 100);
  height: calc(var(--lvh) * 100);
  width: 100%;
  display: flex;
  position: relative;
  overflow: hidden;

  &-content {
    align-items: center;
    justify-content: center;
    height: 46%;

    @include mixins.landscape {
      height: 100%;

      @include mixins.mq("md") {
        padding-bottom: 30%;
      }

      @include mixins.mq("lg") {
        padding-bottom: 5%;
      }
    }

    &-inner {
      transform-origin: center center;
      grid-column: 1 / 13;
      gap: var(--space-xxl);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: fit-content;
      position: relative;
      left: 50%;
      transform: translateX(-50%);

      @include mixins.landscape {
        left: 0;
        transform: translateX(0);
        grid-column: 2 / 13;
        width: fit-content;
      }
    }

    &-copys {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);

      @include mixins.mq("md") {
        gap: var(--space-md);
      }
    }

    &-button {
      width: fit-content;
    }
  }

  &-title {
    font-weight: 900;
    letter-spacing: 0.02em;
    font-size: var(--font-size-title-lg);

    /* A landing spot for focus, not a control: no ring around the name. */
    &:focus {
      outline: none;
    }

    &-pending {
      opacity: 0;
    }

    @include mixins.landscape {
      font-size: var(--font-size-title-lg);
    }

    @include mixins.landscape-large {
      @include mixins.mq("sm") {
        font-size: var(--font-size-title-xl);
      }

      @include mixins.mq("xl") {
        font-size: var(--font-size-title-xxl);
      }
    }
  }

  &-banner {
    position: absolute;
    bottom: 0;
    right: -16px;
    z-index: 10;
    transform: rotate(-5deg) translate(0, 65%);

    @include mixins.mq("sm") {
      right: -24px;
      transform: rotate(-5deg) translate(0, 70%);
    }

    @include mixins.mq("lg") {
      right: -32px;
      transform: rotate(-5deg) translate(0, 80%);
    }
  }
}
</style>
