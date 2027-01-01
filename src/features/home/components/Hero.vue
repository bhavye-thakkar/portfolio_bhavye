<script setup>
import Button from "../../../components/Button.vue";
import Banner from "../../../components/Banner.vue";
import { preloaderVisible } from "../../../composables/usePreloader";
import { t } from "../../../i18n/utils/translate";
import AppearingText from "../../../components/AppearingText.vue";
import Link from "../../../components/Link.vue";
import { roomObjects } from "../../../content/objects";
import SceneLabel from "../../../components/SceneLabel.vue";
import { hotspots3D } from "../../../three/objects/room/hotspots";
import { cv } from "../../cv/state";
import { songsPanel } from "../../songs/state";

/** `still`: a picture stands in for the room (Home.vue, showPoster), and nothing in a picture can be clicked. */
defineProps({ still: Boolean });
</script>

<template>
  <div class="hero">
    <div class="hero-content grid">
      <div class="hero-content-inner" id="hero-content-inner">
        <div class="hero-content-copys">
          <!-- Hidden while the loader is up: its own name stands in exactly this
               box and this title takes over in one frame (.preloader-name in
               index.html follows this size and place, keep them in step). -->
          <!-- tabindex -1: where the header's back-to-top button sends focus. -->
          <h1 class="hero-title" :class="{ 'hero-title-pending': preloaderVisible }" tabindex="-1">Bhavye <br />Thakkar</h1>
          <Banner
            class="hero-banner"
            :copy="t('job-title-researcher')"
            :titles="[
              t('job-title-researcher'),
              t('job-title-creative'),
              t('job-title-ai'),
              t('job-title'),
              t('job-title-app'),
              t('job-title-agentic'),
            ]"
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
         drawn on screen the moment one of them takes focus. While a picture
         stands in for the room they lie over the things they open. -->
    <nav class="hero-objects" :class="{ 'hero-objects-still': still }" :aria-label="t('in-the-room')">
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
      <!-- The CV on the desk (three/objects/cv-document.ts). -->
      <button type="button" class="hero-objects-link" data-cursor="circle-black" data-sound="click" data-hoversound="hover" @click="cv.open()">
        {{ t("open-the-cv") }}
      </button>
      <!-- The speaker on the desk (three/objects/room/music.ts). -->
      <button
        type="button"
        class="hero-objects-link"
        data-cursor="circle-black"
        data-sound="click"
        data-hoversound="hover"
        @click="songsPanel.open()"
      >
        {{ t("open-the-songs") }}
      </button>
    </nav>

    <!-- The pointer's way in to the books; the keyboard's is the link above. -->
    <SceneLabel
      to="/library"
      :box="hotspots3D.booksBox"
      aria-hidden="true"
      tabindex="-1"
      @hint="hotspots3D.hint($event ? 'library' : null)"
      >{{ t("see-what-im-reading") }}</SceneLabel
    >
  </div>
</template>

<style scoped lang="scss">
@use "sass:list";

/* A phone on its side: the name in full size reached into the header. */
$sideways-phone: "(orientation: landscape) and (max-height: 480px)";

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
    border: 0;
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

/* The room as a picture: each link over its own object, as in the live room. The
   picture is `object-fit: cover`, so this is that sum again: `--px` is one of its
   pixels on the screen, and a spot is x, y, width and height in the 1600 x 900
   still, then in the 900 x 1600 one (src/assets/hero). In the nav's order. */
$spots: (
  (885 112 100 148, 235 692 108 172),
  (1440 332 160 175, 860 940 60 170),
  (812 160 72 95, 140 740 94 120),
  (768 540 118 56, 120 1208 140 88),
  (1314 554 80 88, 744 1196 80 94)
);

.hero-objects-still {
  --px: max(var(--svw) * 100 / 1600, var(--lvh) * 100 / 900);
  --mid-x: 800;
  --mid-y: 450;

  position: fixed;
  inset: 0;
  padding: calc(var(--height-header) + var(--space-sm)) var(--space-outer);
  overflow: hidden; /* the painting runs off a phone's edge, and would widen the page with it */
  pointer-events: none;

  @media (orientation: portrait) {
    --px: max(var(--svw) * 100 / 900, var(--lvh) * 100 / 1600);
    --mid-x: 450;
    --mid-y: 800;
  }

  .hero-objects-link:not(:focus-visible) {
    left: calc(50% + (var(--x) - var(--mid-x)) * var(--px));
    top: calc(50% + (var(--y) - var(--mid-y)) * var(--px));
    width: calc(var(--w) * var(--px));
    height: calc(var(--h) * var(--px));
    clip-path: none;
    pointer-events: auto;
    background: none;
    color: transparent;
    cursor: pointer;
  }

  @each $wide, $tall in $spots {
    .hero-objects-link:nth-child(#{list.index($spots, ($wide, $tall))}) {
      --x: #{list.nth($wide, 1)};
      --y: #{list.nth($wide, 2)};
      --w: #{list.nth($wide, 3)};
      --h: #{list.nth($wide, 4)};

      @media (orientation: portrait) {
        --x: #{list.nth($tall, 1)};
        --y: #{list.nth($tall, 2)};
        --w: #{list.nth($tall, 3)};
        --h: #{list.nth($tall, 4)};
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

      @media #{$sideways-phone} {
        padding: 0;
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

    @media #{$sideways-phone} {
      font-size: var(--font-size-title-md);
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
