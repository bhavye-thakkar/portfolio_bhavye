<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
import gsap from "gsap";
import Notch from "../../../components/Notch.vue";
import { prefersReducedMotion, useScrollMotion } from "../composables/useScrollMotion";
import { once, queueMedia } from "../../../composables/useMediaQueue";

const wrapperRef = ref<HTMLDivElement | null>(null);
const mediaRef = ref<HTMLVideoElement | HTMLImageElement | null>(null);
const mediaContentRef = ref<HTMLDivElement | null>(null);

export interface Props {
  type: "image" | "video";
  src: string;
  alt?: string;
  caption?: string;
  /** Still frame shown before a video has loaded, and instead of it for reduced motion. */
  poster?: string;
  /**
   * Horizontal focus, 0–100, for narrow screens. When set, below the md
   * breakpoint the tile becomes 4:5 and crops to this point, so a wide
   * composition of phone screens shows one screen at a readable size instead of
   * three at 75px each. Unset keeps the full 16:9 frame everywhere.
   */
  focus?: number;
  /**
   * A 9:16 cut of the same video for narrow screens (below md). There the tile
   * turns tall and plays it whole, like a reel, instead of a 4:5 strip out of
   * the middle of the wide one (Monday's desktop shots lost both sides).
   */
  mobileSrc?: string;
  mobilePoster?: string;
  /** The clip itself is 9:16 (a reel): the tile is tall at every width, not only on phones. */
  portrait?: boolean;
  /**
   * The clip explains itself with text near its edges (Monday's tour and file-drop
   * reel, 2026-12-18): the scroll drift stays as small as a tall cut's, so the
   * 1.12 zoom never crops a caption or the notch at the top.
   */
  captioned?: boolean;
  index: number;
}

const props = defineProps<Props>();

const reducedMotion = prefersReducedMotion();

// Picked once, when the page opens: turning a phone sideways keeps the cut it started with.
const tall = props.portrait || (props.type === "video" && !!props.mobileSrc && matchMedia("(max-width: 839px)").matches);
const src = (tall && props.mobileSrc) || props.src;
const poster = (tall && props.mobilePoster) || props.poster;

let observer: IntersectionObserver | null = null;
let warm: IntersectionObserver | null = null;
let drop: (() => void) | null = null;

/**
 * ── VIDEO PLAYS ONLY WHILE IT CAN BE SEEN ──────────────────────────────────
 *
 * `autoplay` on every clip meant every clip on the page downloaded and ran from
 * the moment the page opened, most of them off-screen. `preload="none"` plus
 * this observer plays a clip while it is on screen and pauses it once it has
 * gone. Reduced motion keeps the poster and the native controls instead.
 *
 * ── AND EVERYTHING DOWNLOADS IN PAGE ORDER ─────────────────────────────────
 *
 * Every picture and clip takes its turn in the page's queue (useMediaQueue)
 * as soon as the page opens, one at a time from the top, so they are there
 * before the reader is, without all sharing a slow line at once.
 */
onMounted(() => {
  const el = mediaRef.value;
  if (!el) return;
  if (props.type === "image") {
    const img = el as HTMLImageElement;
    drop = queueMedia(() => {
      img.loading = "eager";
      return img.complete && img.naturalWidth ? undefined : once(img, ["load", "error"]);
    });
    return;
  }
  if (reducedMotion || !("IntersectionObserver" in window)) return;
  const video = el as HTMLVideoElement;
  // Never twice: load() restarts a download already under way (play() starts one too).
  const warmUp = () => {
    if (video.preload === "auto" || video.readyState > 0 || !video.paused) return;
    video.preload = "auto";
    video.load();
  };
  drop = queueMedia(() => {
    warmUp();
    return video.readyState >= 4 ? undefined : once(video, ["canplaythrough", "error"]);
  });
  observer = new IntersectionObserver(
    ([entry]) => {
      if (entry?.isIntersecting) video.play().catch(() => {});
      else video.pause();
    },
    { threshold: 0.2 },
  );
  observer.observe(video);

  // A clip scrolled to before its turn starts one screen ahead anyway.
  warm = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      warm?.disconnect();
      warmUp();
    },
    { rootMargin: "100% 0px 100% 0px" },
  );
  warm.observe(video);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  warm?.disconnect();
  drop?.();
});

/**
 * ── THE FRAME OPENS, THEN THE PICTURE SETTLES ──────────────────────────────
 *
 * Scrubbed on the page scroll (Lenis already smooths it), so the media arrives
 * at the speed the visitor is reading rather than on a timer:
 *
 *   · the frame grows from 90% as it comes up the screen. It has finished by
 *     the time its top is a little above the middle, so it is always full
 *     size while it is actually being looked at;
 *   · inside it the picture drifts from 5% below to 5% above over the whole
 *     pass, scaled 1.12 so the drift never shows an edge. The difference in
 *     speed between the frame and the picture is the depth;
 *   · leaving, the frame gives back 3% as it goes off the top.
 *
 * ── TRANSFORM ONLY, ON LAYERS THAT STAY PUT ────────────────────────────────
 *
 * The owner saw these pictures and clips flicker (2026-09-16). The frame used
 * to open with an animated `clip-path` too, and a clip-path is repainted on the
 * main thread every scroll frame, around a playing video that the compositor
 * then has to re-clip. GSAP also swapped each element between a 3D transform
 * (its own GPU layer) and a 2D one (painted into the page) whenever a tween
 * reached either end, which throws the layer away and rasterises it again.
 * Now the rounded frame is a static CSS clip, only `transform` moves,
 * `force3D: true` keeps the 3D form throughout, and the CSS below pins
 * `will-change` so the layers exist for the life of the page.
 */
useScrollMotion(wrapperRef, (wrapper) => {
  const frame = mediaContentRef.value;
  const media = mediaRef.value;
  if (!frame || !media) return;

  gsap.fromTo(
    frame,
    { scale: 0.9 },
    {
      scale: 1,
      ease: "none",
      force3D: true,
      scrollTrigger: { trigger: wrapper, start: "top bottom", end: "top 42%", scrub: true },
    },
  );
  // A tall cut, or a clip with its own captions, keeps text near its edges: a lighter drift, so it stays in frame.
  const gentle = tall || props.captioned;
  const drift = gentle ? 2 : 5;
  const zoom = gentle ? 1.04 : 1.12;
  gsap.fromTo(
    media,
    { yPercent: drift, scale: zoom },
    {
      yPercent: -drift,
      scale: zoom,
      ease: "none",
      force3D: true,
      scrollTrigger: { trigger: wrapper, start: "top bottom", end: "bottom top", scrub: true },
    },
  );
  gsap.to(frame, {
    scale: 0.97,
    ease: "none",
    force3D: true,
    immediateRender: false,
    scrollTrigger: { trigger: wrapper, start: "bottom 35%", end: "bottom top", scrub: true },
  });
});
</script>

<template>
  <div
    :class="[
      'project-media',
      props.focus !== undefined && !tall && 'project-media-focus',
      tall && 'project-media-tall',
      props.portrait && 'project-media-portrait',
    ]"
    :style="props.focus !== undefined ? { '--media-focus': `${props.focus}%` } : undefined"
    ref="wrapperRef"
  >
    <div class="project-media-content" ref="mediaContentRef">
      <!-- Lazy only until its turn in the page's queue (see the script). -->
      <img
        v-if="props.type === 'image'"
        :src="props.src"
        :alt="props.alt"
        loading="lazy"
        class="project-media-image"
        ref="mediaRef"
      />
      <video
        v-else
        :src="src"
        :poster="poster"
        :aria-label="props.alt"
        :controls="reducedMotion"
        muted
        loop
        playsinline
        preload="none"
        class="project-media-video"
        ref="mediaRef"
      ></video>
      <!-- Inside the frame, so it opens with it rather than floating at the
           final corner while the frame is still inset. -->
      <div class="project-media-caption" v-if="props.caption">
        <Notch class="project-media-caption-notch project-media-caption-notch-left" />
        <Notch class="project-media-caption-notch project-media-caption-notch-top" />
        <p class="project-media-caption-copy">{{ props.caption }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.project-media {
  width: 100%;
  height: 100%;
  grid-column: 1 / 13;
  max-width: 1040px;
  justify-self: center;
  position: relative;
  aspect-ratio: 16 / 9;

  @include mixins.mq("md") {
    grid-column: 2 / 12;
  }

  @include mixins.mq("lg") {
    grid-column: 3 / 11;
  }

  &-caption {
    position: absolute;
    bottom: -1px;
    right: -1px;
    background-color: var(--color-background-400);
    padding: var(--space-xxs) var(--space-sm);
    border-radius: var(--radius-md) 0 0 0;

    @include mixins.mq("lg") {
      padding: var(--space-xs) var(--space-md);
      border-radius: var(--radius-lg) 0 0 0;
    }

    &-notch {
      position: absolute;
      color: var(--color-background-400);
      --icon-color: var(--color-background-400);
      width: var(--radius-md);

      @include mixins.mq("md") {
        width: var(--radius-lg);
      }

      &-left {
        left: 0;
        bottom: 0;
        transform: translate(-100%, 0) scale(-1) rotate(90deg);
      }

      &-top {
        top: 0;
        right: 0;
        transform: translate(0, -100%) scale(-1) rotate(90deg);
      }
    }

    &-copy {
      font-size: var(--font-size-sm);
      font-weight: 700;

      @include mixins.mq("md") {
        font-size: var(--font-size-md);
      }
    }
  }

  /* Layers for the life of the page, see "TRANSFORM ONLY" in the script. No
     `decoding="async"` on the image either: with it, a picture that moves on
     its own layer can paint one empty frame before its decode lands. */
  &-image,
  &-video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    will-change: transform;
  }

  &-focus {
    @media (max-width: 839px) {
      aspect-ratio: 4 / 5;

      .project-media-image,
      .project-media-video {
        object-position: var(--media-focus, 50%) 50%;
      }
    }
  }

  /* The 9:16 cut below md: whole, and never taller than most of the screen
     (a tablet held upright would otherwise get a tile twice its height). */
  &-tall {
    @media (max-width: 839px) {
      aspect-ratio: 9 / 16;
      width: min(100%, calc(var(--svh, 1vh) * 80 * 9 / 16));
    }
  }

  &-portrait {
    aspect-ratio: 9 / 16;
    width: min(100%, calc(var(--svh, 1vh) * 80 * 9 / 16));
  }

  &-content {
    position: relative;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background-color: var(--color-beige-500);
    width: 100%;
    height: 100%;
    will-change: transform;
  }
}
</style>
