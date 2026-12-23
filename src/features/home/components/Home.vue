<script setup lang="ts">
import Layout from "../../../components/Layout.vue";
import Hero from "./Hero.vue";
import About from "./About.vue";
import Experience from "./Experience.vue";
import Projects from "./Projects.vue";
import Contact from "./Contact.vue";
import Footer from "../../../components/Footer.vue";
import SceneLabel from "../../../components/SceneLabel.vue";
import { t } from "../../../i18n/utils/translate";
import { cv, cvCovers } from "../../cv/state";
import { cvOnDesk } from "../../../three/objects/cv-document";
import { ref, onMounted, onUnmounted, watchEffect, computed, watch } from "vue";
import { three } from "../../../three";
import { animations } from "../../../animations";
import HeaderHome from "../../../components/HeaderHome.vue";
import { preloaderLoaded, preloaderSlow, preloaderVisible } from "../../../composables/usePreloader";
import ScrollIcon from "../../../components/ScrollIcon.vue";
import { raycast } from "../../../three/utils/raycast";
import gsap from "gsap";
import { useAgent } from "../../../composables/useAgent";
import {
  experienceId,
  gameActive,
  gameVisible,
  libraryActive,
  libraryVisible,
  objectVisible,
  overlayId,
  projectId,
  projectVisible,
} from "../../../composables/useRouteObserver";
import { resources } from "../../../utils/resources";
import { mediaIdle } from "../../../composables/useMediaQueue";
import { isTransitioning } from "../../../composables/useProjectTransition";
import { renderer, webglAvailable } from "../../../three/core/renderer";
import { sceneFailed, sceneLive } from "../../../three/core/webgl";
import { useHeaderTheme } from "../../../composables/useHeaderTheme";
import posterLandscape from "../../../assets/hero/poster-landscape.webp";
import posterPortrait from "../../../assets/hero/poster-portrait.webp";
import loopLandscape from "../../../assets/hero/loop-landscape.mp4";
import loopPortrait from "../../../assets/hero/loop-portrait.mp4";
import { experiences } from "../../../content/experience";
import { sectionHeightVh } from "../../../animations/transitions/experience";
import { aboutHeightVh } from "../../../animations/transitions/about";

const introRef = ref<HTMLElement | null>(null);
const stickyObserver = ref<IntersectionObserver | null>(null);
const scrolledPastIntro = ref(false);
const projectsLoaded = ref(false);
const contactRef = ref<HTMLElement | null>(null);
const contactBottom = ref<number>(0);
const aboutSpacerRef = ref<HTMLElement | null>(null);
const experienceSpacerRef = ref<HTMLElement | null>(null);
const isHoveringObject3D = ref<boolean>(false);
const threeCanvasRef = ref<HTMLCanvasElement | null>(null);
const threeInitialized = ref<boolean>(false);
const { isTouch } = useAgent();

/**
 * ── THE ROOM AS A STILL ───────────────────────────────────────────────────
 *
 * A browser with no WebGL, a context lost on a phone, a model that never
 * arrived, a boot that threw, files still downloading when the loader's
 * patience ran out: in every one of those the canvas is blank and the hero
 * used to be a beige void with a name in it. The still is the room's own
 * first frame, captured from this renderer (one landscape, one portrait), in
 * the canvas's place and under the HUD. It is only ever mounted when needed,
 * so the normal visit never downloads it; a visit the loader has found to be
 * slow (`preloaderSlow`) mounts it under the loader, so it is already in when
 * the page shows; and the moment the scene does draw (`sceneLive`, set by the
 * renderer's first frame) it goes, so a late scene takes over from it. Past
 * the hero it dims to the stage colour the header
 * and the HUD are designed against, dark through About and Experience, then
 * clear for Contact.
 */
// Not while a project page or the library replaces home: the renderer is off
// there, so the scene never draws, and a cold link to either was downloading
// the still behind a page that hides it.
const showPoster = computed(
  () =>
    !projectVisible.value &&
    !libraryVisible.value &&
    !gameVisible.value &&
    (sceneFailed.value || !webglAvailable || (!sceneLive.value && (!preloaderVisible.value || preloaderSlow.value))),
);
const { isDarkTheme: stageDark, hasScrolledIntoView: stagePast } = useHeaderTheme();

/**
 * ── WHERE THE ROOM CAN NEVER DRAW, IT STILL MOVES ─────────────────────────
 *
 * With no WebGL at all (current Chrome has no software fallback, so a phone
 * with its GPU blocked or acceleration off gets none) or a scene that failed,
 * the still would be the room for the whole visit. There it is a 7 s loop of
 * him at work at the desk instead: captured frame by frame from this renderer
 * on a stepped clock, cut where its last frame meets its first, about 285 KB,
 * and only ever downloaded here. Its poster is its own first frame, the same
 * still the slow visit shows (the scene is about to replace it there, so that
 * one stays a still). Reduced motion and Save-Data keep the still. Past the
 * hero it fades with the still, and stops decoding.
 */
const posterMoves =
  !matchMedia("(prefers-reduced-motion: reduce)").matches &&
  !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
const showLoop = computed(() => posterMoves && (sceneFailed.value || !webglAvailable));
const portraitQuery = matchMedia("(orientation: portrait)");
const portrait = ref(portraitQuery.matches);
const updateOrientation = (event: MediaQueryListEvent) => (portrait.value = event.matches);
const loopRef = ref<HTMLVideoElement | null>(null);
watch([loopRef, stageDark, stagePast], ([video, dark, past]) => {
  if (!video) return;
  if (dark || past) video.pause();
  else void video.play().catch(() => {});
});

const handleIntersection = (entries: IntersectionObserverEntry[]) => {
  scrolledPastIntro.value = entries[0]?.isIntersecting ?? false;
};

const isStickyVisible = computed(() => {
  return scrolledPastIntro.value || !projectsLoaded.value;
});

const updateContactBottomOffset = () => {
  if (!contactRef.value) return;
  const bounding = contactRef.value.getBoundingClientRect();
  const documentBottom = document.documentElement.scrollHeight;
  const elementBottom = bounding.bottom + window.scrollY;
  // distance from bottom of document to bottom of contact section
  contactBottom.value = documentBottom - elementBottom;
};

watch([projectVisible, isTransitioning], () => {
  if (!projectVisible.value) {
    updateContactBottomOffset();
  }
});

watchEffect((onInvalidate) => {
  if (!contactRef.value || preloaderVisible.value) return;

  const resizeObserver = new ResizeObserver(updateContactBottomOffset);
  resizeObserver.observe(contactRef.value as HTMLElement);

  //const intersectionObserver = new IntersectionObserver(updateContactBottomOffset);
  //intersectionObserver.observe(contactRef.value as HTMLElement);

  onInvalidate(() => {
    resizeObserver.disconnect();
    //intersectionObserver.disconnect();
  });
});

const updateCursor = () => {
  if (isTouch.value) return;
  const hoveringBox = raycast.getHoveringBox();
  const shouldBePointer = !!hoveringBox;

  if (shouldBePointer !== isHoveringObject3D.value) {
    isHoveringObject3D.value = shouldBePointer;
    document.documentElement.style.cursor = shouldBePointer ? "pointer" : "";
  }
};

/**
 * ── WHEN THE ROOM'S FILES DOWNLOAD ────────────────────────────────────────
 *
 * Its models and textures are about 1 MB. A cold link to a project page or the
 * library never draws the room (the renderer is off there) and nothing waits
 * for it (usePreloader, needsRoom), yet the files used to start with the code
 * and took the line from the page's own pictures and videos: on slow 4G the
 * first Garba Circle video played at 29 s and a 96 KB picture took 22 s
 * (2026-12-07). There they start when the visitor heads for a page that shows
 * the room, or once the page's own pictures and clips are in (useMediaQueue),
 * whichever comes first; on every other route, at once, as before. (A fixed
 * 8 s after load started them mid-page on slow 4G, and a clip further down
 * took 21 s sharing the line with them, 2026-12-12.)
 *
 * ── AND WHEN IT IS BUILT UNDER SUCH A PAGE ────────────────────────────────
 *
 * Building the room out of them is a run of long tasks on a slow phone, and it
 * used to start the moment the files were in, mid-scroll as often as not. It
 * waits until the visitor has kept still for a while. Holding it for the way out
 * instead was tried (2026-12-23) and is worse: the same tasks land on the home
 * page just as it is scrolled and tapped. A visitor who leaves before a quiet
 * moment came gets it once the closing sheet has landed (660 ms,
 * ProjectBackground.vue); inside the click it froze the page with the sheet on it.
 */
const stillness = () =>
  new Promise<void>((resolve) => {
    const listening = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        listening.abort();
        resolve();
      }, 1500);
    };
    for (const type of ["scroll", "pointermove", "pointerdown", "keydown"])
      addEventListener(type, wait, { capture: true, passive: true, signal: listening.signal });
    wait();
  });

if (projectId.value === null && !libraryActive.value && !gameActive.value) resources.startLoading();
else {
  const stopWatching = watch([projectId, libraryActive, gameActive], ([project, library, game]) => {
    if (project !== null || library || game) return;
    stopWatching();
    resources.startLoading();
    // Back into a story page there is no sheet, and the room is the page.
    if (overlayId.value) three.bootNow();
    // From the second frame: the first lays home out again, which on a slow phone takes as long as the sheet does.
    else requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(three.bootNow, 700)));
  });
  // ponytail: the 2 s lets the page's content mount and queue its media first; a page slower than that shares the line again.
  // Never under the game: the room's files parse and its boot runs long tasks
  // on the main thread the car drives on. There they wait for the way out.
  const later = () =>
    setTimeout(async () => {
      await mediaIdle();
      if (gameActive.value) return;
      resources.once("ready", () => stillness().then(() => !gameActive.value && three.bootNow()));
      resources.startLoading();
    }, 2000);
  if (document.readyState === "complete") later();
  else addEventListener("load", later, { once: true });
}

onMounted(() => {
  // Start from where the intro really is, not from `false`: the observer's first
  // report waits for a rendered frame, and if the projects finish loading
  // before it (a starved main thread), isStickyVisible flips false for a
  // moment and the full-screen canvas jumps to its contact position. The
  // likely cause of PageSpeed's CLS 1.0 on the canvas (2026-12-06, run 2);
  // not reproduced in 4 throttled local loads.
  const intro = (introRef.value as HTMLElement).getBoundingClientRect();
  scrolledPastIntro.value = intro.bottom >= 0 && intro.top <= window.innerHeight;
  stickyObserver.value = new IntersectionObserver(handleIntersection);
  stickyObserver.value.observe(introRef.value as HTMLElement);

  if (threeCanvasRef.value && !threeInitialized.value) {
    three.init(threeCanvasRef.value);
    threeInitialized.value = true;
  }

  gsap.ticker.add(updateCursor);
  portraitQuery.addEventListener("change", updateOrientation);
});

onUnmounted(() => {
  stickyObserver.value?.disconnect();
  stickyObserver.value = null;
  portraitQuery.removeEventListener("change", updateOrientation);

  three.destroy();

  document.documentElement.style.cursor = "";

  gsap.ticker.remove(updateCursor);
  animations.destroy();
});

const handleProjectsLoaded = () => {
  projectsLoaded.value = true;
};

watchEffect((onInvalidate) => {
  if (
    projectsLoaded &&
    threeInitialized &&
    //(projectId.value === null || isTransitioning.value) &&
    // Under the loader, not after it: the first render links the hero's
    // shaders, and the loader holds until that frame exists.
    preloaderLoaded.value
  ) {
    animations.init();
  }

  onInvalidate(() => {
    animations.destroy();
  });
});

// No frames for a canvas under a project page, the library, the game or the open
// CV: they cover home entirely, and the shelves and the game want the main thread
// (the game, and the page turn in the CV, the GPU's time too).
watch(
  [projectVisible, libraryVisible, gameVisible, cvCovers],
  (covered) => {
    renderer.setIsActive(!covered.some(Boolean));
  },
  { immediate: true },
);

/**
 * The route transitions scale this wrapper, and its default origin is its own
 * centre, which on a ~19,000px page is nowhere near the screen: at the Projects
 * grid a 3% scale around y≈9,700 is a 240px vertical shove, so the grid slid
 * upwards under the opening sheet and the card was not where the closing
 * sheet folded back to. Pin the origin to the middle of the viewport instead.
 *
 * In a frame callback, not straight away: on the way out the overlay restores
 * the home scroll offset in its own post-flush watcher, and the origin has to
 * be measured after that, yet before the first animated frame is painted.
 */
const wrapperRef = ref<HTMLElement | null>(null);
watch(isTransitioning, (active) => {
  if (!active) return;
  requestAnimationFrame(() => {
    if (wrapperRef.value) {
      wrapperRef.value.style.transformOrigin = `50% ${Math.round(window.scrollY + window.innerHeight / 2)}px`;
    }
  });
});
</script>

<template>
  <div
    ref="wrapperRef"
    :class="[
      'home-wrapper',
      objectVisible && 'home-wrapper-inspecting',
      typeof overlayId === 'string' && isTransitioning && `home-wrapper-out`,
      typeof overlayId !== 'string' && isTransitioning && `home-wrapper-in`,
    ]"
  >
    <!-- Not while NoWebgl.vue's notice holds the same bottom-centre seat: the hand sat on its text. -->
    <ScrollIcon v-if="webglAvailable && !sceneFailed" />
    <Layout>
      <!-- The page had no `main` landmark at all: a screen reader's "skip to
           the content" had nothing to skip to, and the only <main> on the site
           was the one inside the noscript fallback. It wraps everything except
           the footer, and carries `.layout`'s own flex rules so it changes no
           geometry, the scroll offsets every ScrollTrigger is measured
           against have to stay exactly where they were. -->
      <main class="home-main">
      <div class="intro-wrapper" ref="introRef">
        <div
          class="intro-sticky"
          :class="{ 'intro-sticky-visible': isStickyVisible }"
          :style="{ '--contact-bottom': `${contactBottom}px` }"
        >
          <!-- The Experience story page borrows this exact element rather than
               spinning up a second renderer, a teleport moves the node, and a
               moved canvas keeps its WebGL context and its ResizeObserver. -->
          <Teleport to="#experience-stage" :disabled="experienceId === null">
            <canvas
              :class="['three-canvas', { 'three-canvas-contact': !isStickyVisible && experienceId === null, 'three-canvas-parked': showPoster }]"
              ref="threeCanvasRef"
            ></canvas>
          </Teleport>
          <div
            v-if="showPoster"
            class="three-poster"
            :class="{ 'three-poster-dark': stageDark, 'three-poster-past': stagePast && !stageDark }"
            aria-hidden="true"
          >
            <video
              v-if="showLoop"
              ref="loopRef"
              :key="portrait ? 'portrait' : 'landscape'"
              :src="portrait ? loopPortrait : loopLandscape"
              :poster="portrait ? posterPortrait : posterLandscape"
              autoplay
              muted
              loop
              playsinline
              disablepictureinpicture
            ></video>
            <picture v-else>
              <source media="(orientation: portrait)" :srcset="posterPortrait" />
              <!-- High: on a slow visit it is what the page shows, and it was
                   queueing behind the room's own files for seconds. -->
              <img :src="posterLandscape" alt="" aria-hidden="true" decoding="async" fetchpriority="high" />
            </picture>
          </div>
          <div :class="{ 'intro-about-hidden': !isStickyVisible }">
            <About :spacer-ref="aboutSpacerRef" />
            <Experience :spacer-ref="experienceSpacerRef" />
          </div>
        </div>
        <Hero class="intro-hero" id="hero" />
        <div class="intro-wrapper-spacer"></div>
        <div
          class="about-spacer"
          ref="aboutSpacerRef"
          id="about"
          :style="{ '--span': aboutHeightVh(), '--span-landscape': aboutHeightVh(true) }"
        ></div>
        <div
          class="experience-spacer"
          ref="experienceSpacerRef"
          id="experience"
          :style="{
            '--span': sectionHeightVh(experiences.length),
            '--span-landscape': sectionHeightVh(experiences.length, true),
          }"
        ></div>
      </div>
      <Projects id="projects" @loaded="handleProjectsLoaded" />
      <div ref="contactRef" class="home-contact">
        <Contact id="contact" v-if="projectsLoaded" />
      </div>
      </main>
      <!-- On the CV in the office only: on the home desk it was one label too
           many (owner, 2026-12-20). -->
      <SceneLabel
        v-if="stageDark && !objectVisible && overlayId === null"
        below
        hologram
        :box="cvOnDesk.bounds"
        @hint="cvOnDesk.hint"
        @press="cv.open()"
        >{{ t("see-what-ive-done") }}</SceneLabel
      >
      <Footer :withSocial="false"></Footer>
    </Layout>
  </div>
  <HeaderHome v-if="projectsLoaded" />
</template>

<style scoped lang="scss">
/* `display: contents`, so this landmark generates NO box: the children lay
   themselves out in `.layout` exactly as they did before it existed.

   That is not a tidiness preference, it is the fix. `.intro-sticky` sits at
   `z-index: -1`, which puts every ancestor's own content layer ABOVE the HUD
   panels inside it, which is why `.intro-wrapper` already has
   `pointer-events: none`. A wrapper with a box re-created that exact bug one
   level higher: hit-testing at a certificate card returned `main`, and the
   card stopped being hoverable or clickable. A box that does not exist cannot
   swallow a pointer event. */
.home-main {
  display: contents;
}

.three-canvas {
  width: calc(var(--svw) * 100);
  height: calc(var(--lvh) * 100);
  max-height: calc(var(--lvh) * 100);
  position: relative;
  overflow: hidden;

  &-contact {
    position: absolute;
    bottom: var(--contact-bottom);
    left: 0;
    width: 100%;
    height: calc(var(--lvh) * 100);
    max-height: calc(var(--lvh) * 100);
  }

  /* While the still stands in for it: the renderer writes visibility inline
     on its own schedule, so this has to outrank an inline value. */
  &-parked {
    visibility: hidden !important;
  }
}

/* The still of the room (see showPoster). Covers the canvas, under the HUD,
   which is positioned and comes later in the DOM. */
.three-poster {
  position: absolute;
  inset: 0;
  z-index: 0;
  background-color: var(--color-beige-400);
  transition: background-color 0.4s ease;

  img,
  video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
    transition: opacity 0.4s ease;
  }

  &-dark {
    background-color: var(--color-dark-blue-500);
  }

  &-past {
    background-color: transparent;
  }

  &-dark img,
  &-past img,
  &-dark video,
  &-past video {
    opacity: 0;
  }
}

.home {
  &-wrapper {
    transform-origin: center center;

    /* An object panel keeps home alive underneath it, that is the point, the
       camera is pushing in on the real scene. But the page's own furniture is
       not part of that shot: at the scrim's 0.96 the black display heading
       still read through as a ghost across the copy. The canvas stays, the
       chrome steps out of the way. */
    &-inspecting {
      :deep(.intro-hero),
      :deep(.scroll-icon) {
        opacity: 0;
        pointer-events: none;
      }
    }

    :deep(.intro-hero),
    :deep(.scroll-icon) {
      transition: opacity var(--transition-route-duration) var(--transition-route-ease);
    }

    /* Ease-OUT, not the route's slow-start curve: the page steps back on the
       frames right after the click, which is what makes the click feel
       answered. 0.97 rather than 0.95, the sheet opening over it carries the
       move; the page only has to give way. */
    &-out {
      animation: home-wrapper-out var(--transition-route-duration) var(--ease-out-quint) both;
    }

    &-in {
      animation: home-wrapper-in 0.7s var(--ease-out-quint);
    }

    @keyframes home-wrapper-out {
      0% {
        transform: scale(1);
      }
      100% {
        transform: scale(0.97);
      }
    }

    @keyframes home-wrapper-in {
      0% {
        transform: scale(0.97);
      }
      100% {
        transform: scale(1);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      &-out,
      &-in {
        animation: none;
      }
    }
  }

  &-contact {
    width: 100%;
    min-height: calc(var(--lvh) * 100);
    max-height: calc(var(--lvh) * 100);
  }
}

/* Same pattern as the Experience spacer below: `aboutHeightVh` for both
   orientations, switched by the timelines' own landscape query. */
.about-spacer {
  max-height: calc(var(--lvh) * var(--span));
  min-height: calc(var(--lvh) * var(--span));

  @media (min-aspect-ratio: 1) {
    max-height: calc(var(--lvh) * var(--span-landscape));
    min-height: calc(var(--lvh) * var(--span-landscape));
  }
}

/* Height comes from `sectionHeightVh` so the spacer and the timeline are built
   from one set of numbers, adding a company to content/experience.ts lengthens
   the section rather than squeezing the existing chapters. */
.experience-spacer {
  max-height: calc(var(--lvh) * var(--span));
  min-height: calc(var(--lvh) * var(--span));

  /* The timeline's own query (utils/matchMedia), not the orientation mixin:
     the two disagree at exactly square, and one frame of disagreement is a
     close whose fractions do not fit its spacer. */
  @media (min-aspect-ratio: 1) {
    max-height: calc(var(--lvh) * var(--span-landscape));
    min-height: calc(var(--lvh) * var(--span-landscape));
  }
}

.intro-wrapper {
  width: 100%;
  display: flex;
  flex-direction: column;
  /* .intro-sticky sits at z-index:-1, so this wrapper and its in-flow spacers
     paint on top of the stage and swallowed every pointer event aimed at the
     HUD panels inside it (skills scroll, certificate links). The stage and the
     hero opt back in; the spacers stay inert. */
  pointer-events: none;

  &-spacer {
    display: none;

    @include mixins.mq("md") {
      display: block;
      height: 200px;
    }
  }
}

.intro-hero {
  pointer-events: auto;
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  max-height: calc(var(--lvh) * 100);
  min-height: calc(var(--lvh) * 100);
  overflow: hidden;
}

.intro-about-hidden {
  visibility: hidden;
}

.intro-sticky {
  pointer-events: auto;
  top: 0;
  left: 0;
  width: 100%;
  max-height: calc(var(--lvh) * 100);
  min-height: calc(var(--lvh) * 100);
  overflow: hidden;
  z-index: -1;
  display: flex;
  align-items: flex-end;

  &-visible {
    position: sticky;
  }
}

.intro-sticky-content {
  width: calc(var(--svw) * 100);
  height: calc(var(--lvh) * 100);
  max-height: calc(var(--lvh) * 100);
  position: relative;
  overflow: hidden;

  &-contact {
    position: absolute;
    bottom: var(--contact-bottom);
    left: 0;
    width: 100%;
    height: calc(var(--lvh) * 100);
    max-height: calc(var(--lvh) * 100);
  }
}
</style>
