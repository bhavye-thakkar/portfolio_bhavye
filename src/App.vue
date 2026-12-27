<script setup lang="ts">
import { resources } from "./utils/resources";
import { defineAsyncComponent, ref, watch } from "vue";
import Header from "./components/Header.vue";
import SoundsToggle from "./components/SoundsToggle.vue";
import { useTranslations } from "./i18n/composables/useTranslations";
import { usePreloader } from "./composables/usePreloader";
import Cursor from "./components/Cursor.vue";
import { useAgent } from "./composables/useAgent";
import { useHowler } from "./features/sounds/composables/useHowler";
import { useRouteObserver } from "./composables/useRouteObserver";
import { useHead } from "./composables/useHead";
import { usePwa } from "./composables/usePwa";
import Home from "./features/home/components/Home.vue";
import Project from "./features/projects/components/Project.vue";
import { useProjectTransition } from "./composables/useProjectTransition";
import { useScroll } from "./composables/useScroll";
import {
  projectVisible,
  experienceId,
  experienceVisible,
  objectId,
  objectVisible,
  libraryActive,
  libraryVisible,
  bookId,
  gameActive,
  gameVisible,
} from "./composables/useRouteObserver";
import ObjectDetail from "./features/objects/components/ObjectDetail.vue";
import ExperienceDetail from "./features/experience/components/ExperienceDetail.vue";
import Library from "./features/library/components/Library.vue";
import BookDetail from "./features/library/components/BookDetail.vue";
import { cvReading } from "./features/cv/state";
import { songsOpen } from "./features/songs/state";
import ProjectBackground from "./features/projects/components/ProjectBackground.vue";
import { useClickSound } from "./features/sounds/composables/useClickSounds";
import { webglAvailable } from "./three/core/renderer";
import { sceneFailed } from "./three/core/webgl";
//import { useHoverSound } from "./features/sounds/composables/useHoverSounds";

import { experienceClosing, gameClosing, libraryClosing, projectClosing } from "./composables/useProjectTransition";

// Lazy: all three mount behind a `v-if` that a visitor may never trip, so they are
// chunks of their own rather than part of the first download. The story,
// project and object pages stay eager, they are always mounted and drive the
// 3D stage's transitions from their watchers.
const loadCvPanel = () => import("./features/cv/components/CvPanel.vue");
const CvPanel = defineAsyncComponent(loadCvPanel);
// After the room's own files, so a click on the CV has nothing left to wait for.
void resources.complete.then(loadCvPanel).catch(() => {});
const loadSongsPanel = () => import("./features/songs/components/SongsPanel.vue");
const SongsPanel = defineAsyncComponent(loadSongsPanel);
void resources.complete.then(loadSongsPanel).catch(() => {});
const NoWebgl = defineAsyncComponent(() => import("./components/NoWebgl.vue"));
// The game is its own chunk too: only /game and an unknown address (the 404 is the game) load it.
const Game = defineAsyncComponent(() => import("./features/game/components/Game.vue"));

const { isTransitioning } = useProjectTransition();

/**
 * The library mounts the first time it opens and stays mounted from then on,
 * so every later open and close runs exactly as before. Mounted under home on
 * every visit, its shelf was part of the HOME page as search engines and AI
 * crawlers render it (a second h1, thirty book titles and their covers), and
 * a home visit downloaded its first covers at high priority.
 */
const libraryOpened = ref(libraryActive.value);
watch(libraryActive, (active) => {
  if (active) libraryOpened.value = true;
});

useTranslations();
usePreloader();
useHowler();
useScroll();
useRouteObserver();
useHead();
usePwa();
useClickSound();
//useHoverSound();
const { isTouch } = useAgent();
</script>

<template>
  <!-- The object panels get NO site header. They are a label beside an exhibit,
       not a page: the "get in touch" call to action and a second back button on
       top of the panel's own were site chrome competing with the one thing the
       visitor opened. The panel carries its own back link, Escape closes it, and
       so does the browser's own Back. The sound switch alone stays, where the
       header has it: the room's music plays here too, and has to have an end. -->
  <Header v-if="objectId === null" :inert="songsOpen" />
  <SoundsToggle v-else class="object-sounds-toggle" isDarkTheme data-scene-blocker />

  <!-- Only ever mounted in a browser that refuses a WebGL context. -->
  <NoWebgl v-if="!webglAvailable || sceneFailed" />

  <!-- Experience story stage. Home teleports its live three canvas in here
       while the story is open, so the avatar on the story page is the same
       running scene rather than a second one. Declared before Home and always
       mounted, because a deep link needs the teleport target to already exist. -->
  <div
    id="experience-stage"
    class="experience-stage"
    :class="{ 'experience-stage-visible': experienceId !== null }"
    aria-hidden="true"
  ></div>

  <!-- main page. Inert under the songs, so that Tab stays among them. -->
  <div
    :class="{ 'home-wrapper-projectIsReady': projectVisible || experienceVisible || libraryVisible || gameVisible }"
    :inert="songsOpen"
  >
    <Home />
  </div>

  <!-- The library. A page that replaces home, like a project: home goes fixed
       and hidden, the renderer stops (Home.vue) and the home ScrollTriggers are
       held (Library.vue). It fades in on top of home from the first frame of
       the route and takes the document once the transition has settled. -->
  <!-- `role="main"` on whichever page is showing (and only then): home's own
       <main> is hidden under these pages, so without it the visible page had
       no main landmark for a screen reader or an agent to jump to. -->
  <div
    class="library-wrapper"
    :role="libraryActive && bookId === null ? 'main' : undefined"
    :class="{
      'library-wrapper-visible': libraryActive,
      'library-wrapper-settled': libraryVisible,
      'library-wrapper-closing': libraryClosing,
    }"
  >
    <Library v-if="libraryOpened" />
  </div>

  <!-- The game (/game). Fixed and full-screen for its whole life: the page
       never scrolls, so unlike the library it never takes the document. It
       is mounted only while the route is open and through its closing fade,
       so its WebGL context and its frame loop exist only then. -->
  <div
    class="game-wrapper"
    :role="gameActive ? 'main' : undefined"
    :class="{ 'game-wrapper-visible': gameActive, 'game-wrapper-closing': gameClosing }"
  >
    <Game v-if="gameActive || gameClosing" />
  </div>

  <!-- One book, over the shelves. Same shell as the object panel below and
       for the same reasons: its own scroller, and the two STATIC attributes
       that keep Lenis and the 3D scene's window-level click out of it. -->
  <div
    class="book-wrapper"
    :role="bookId !== null ? 'main' : undefined"
    :class="{ 'book-wrapper-visible': bookId !== null }"
    data-scene-blocker
    data-lenis-prevent
  >
    <BookDetail />
  </div>

  <div
    class="experience-wrapper"
    :role="experienceId !== null ? 'main' : undefined"
    :class="{
      'experience-wrapper-visible': experienceVisible,
      'experience-wrapper-closing': experienceClosing,
      'experience-wrapper-transitioning': isTransitioning,
    }"
  >
    <ExperienceDetail />
  </div>

  <!-- Object panel. Not an "overlay page" like the two below: home stays live
       and un-fixed underneath it, and the 3D camera pushes in on the object
       being read about. -->
  <!--
    `data-lenis-prevent` is load-bearing, not decoration. Lenis takes wheel and
    touch events off `window` and calls preventDefault on them, including
    while it is stopped, so the panel's own `overflow-y: auto` never saw a
    single one and the content below the fold was unreachable. This attribute
    is Lenis's documented opt-out for a nested scroller: the event is left
    alone entirely for anything inside this element.
  -->
  <!--
    `data-scene-blocker` is STATIC, not bound to `objectVisible`.

    Bound, it was removed in the same microtask flush the closing click
    triggers, element handlers run first, Vue patches the DOM at the
    checkpoint between listeners, and by the time the scene's window-level
    click handler ran the back link was no longer inside a blocker. The click
    that closed the panel then raycast into the room behind it: from the
    painting's close-up the orchid's box projects over the top-left, so
    "back" landed on /object/orchid.

    The wrapper is `pointer-events: none` while hidden, so nothing can land
    inside it anyway, the attribute costs nothing when the panel is closed.
  -->
  <div
    class="object-wrapper"
    :class="{ 'object-wrapper-visible': objectVisible }"
    data-scene-blocker
    data-lenis-prevent
  >
    <ObjectDetail />
  </div>

  <!-- The CV picked up off the desk. Same shape as the object
       panel above and for the same reason: home stays live and un-fixed
       underneath, so there is no scroll to save and nothing to rebuild.

       `data-scene-blocker` and `data-lenis-prevent` are load-bearing for the
       same two reasons documented on the object wrapper, the first stops the
       pointer hovering and clicking the document straight through the sheet,
       the second is Lenis's opt-out so this panel's own scroller actually
       receives a wheel event. Both are STATIC: bound, they would be removed in
       the same microtask flush as the closing click.

       No `<Header>` in here. The one at the top of this file is the only
       navbar the site has, and it stays exactly where it is. -->
  <div
    class="cv-wrapper"
    :class="{ 'cv-wrapper-visible': cvReading || songsOpen }"
    data-scene-blocker
    data-lenis-prevent
  >
    <!-- Kept for the length of the wrapper's fade, so closing fades the folder
         instead of cutting to the room. -->
    <Transition :duration="{ enter: 0, leave: 500 }">
      <CvPanel v-if="cvReading" />
    </Transition>
    <!-- The songs, out of the speaker on the same desk: the same layer. -->
    <Transition :duration="{ enter: 0, leave: 500 }">
      <SongsPanel v-if="songsOpen" />
    </Transition>
  </div>

  <!-- overlay page -->
  <ProjectBackground />
  <div
    class="project-wrapper"
    :role="projectVisible ? 'main' : undefined"
    :class="{
      'project-wrapper-visible': projectVisible,
      'project-wrapper-transitioning': isTransitioning,
      'project-wrapper-closing': projectClosing,
    }"
  >
    <div class="project-content">
      <Project />
    </div>
  </div>

  <Cursor v-if="!isTouch" />
</template>

<style lang="scss">
.home-wrapper-projectIsReady {
  visibility: hidden;
  position: fixed;
  inset: 0;
}

/* Where the header has it (Header.vue, "right"). */
.object-sounds-toggle {
  position: fixed;
  top: calc(var(--height-header) / 2);
  right: max(var(--space-outer), calc((100vw - var(--breakpoint-xxxl)) / 2 + var(--space-outer)));
  z-index: var(--z-index-header);
  transform: translateY(-50%);
}

/* The live three canvas moves in here for the duration of the Experience story
   page. Fixed and full-bleed so it keeps the exact size the renderer already
   measured, no resize, no second context. */
.experience-stage {
  position: fixed;
  inset: 0;
  overflow: hidden;
  z-index: var(--z-index-experience-stage);
  visibility: hidden;
  pointer-events: none;

  &-visible {
    visibility: visible;
  }
}

.experience-wrapper {
  position: fixed;
  inset: 0;
  overflow: hidden;
  z-index: var(--z-index-layout-project);
  visibility: hidden;
  pointer-events: none;
  opacity: 0;
  /* Opacity only. A transform here would make this the containing block for
     the story page's own `position: fixed` scrim and pull it out of the
     viewport. The rise is animated on the inner column instead. */
  transition: opacity var(--transition-route-duration) var(--transition-route-ease);

  /* `relative`, not `static`: this has to leave `fixed` so it scrolls with the
     document, but z-index is ignored on a static element, and dropping it puts
     the whole story page underneath the fixed 3D stage, which is opaque. The
     page reads as blank while every DOM probe still says it is visible, because
     the stage is `pointer-events: none` and hit-testing skips what painting
     does not. */
  &-visible {
    visibility: visible;
    pointer-events: auto;
    position: relative;
    overflow: visible;
    opacity: 1;
  }

  /* Closing is a fade, not a cut. The wrapper is back to `fixed` by now, which
     would otherwise show the top of the story while it fades, so the content is
     held at the offset it was actually scrolled to. Transform lives on the inner
     column, never on an ancestor of the `fixed` scrim. */
  &-closing {
    visibility: visible;
    opacity: 0;

    .story-page-inner {
      transform: translateY(calc(var(--story-exit-scroll, 0px) * -1));
    }
  }
}

/* The library page's shell. Fixed and fading in while the route transition
   runs, then `relative` so it owns the document; `relative` and not `static`
   for the reason on the story wrapper: a static element drops its z-index and
   ends up under the fixed 3D stage. */
.library-wrapper {
  position: fixed;
  inset: 0;
  overflow: hidden;
  z-index: var(--z-index-layout-project);
  visibility: hidden;
  pointer-events: none;
  opacity: 0;
  transition:
    opacity var(--transition-route-duration) var(--transition-route-ease),
    visibility 0s linear var(--transition-route-duration);

  &-visible {
    visibility: visible;
    pointer-events: auto;
    opacity: 1;
    transition: opacity var(--transition-route-duration) var(--transition-route-ease);
  }

  &-settled {
    position: relative;
    overflow: visible;
  }

  &-closing {
    visibility: visible;
    opacity: 0;
  }
}

/* The game: the library's shell, minus the hand-over of the document. */
.game-wrapper {
  position: fixed;
  inset: 0;
  overflow: hidden;
  z-index: var(--z-index-layout-project);
  visibility: hidden;
  pointer-events: none;
  opacity: 0;
  transition:
    opacity var(--transition-route-duration) var(--transition-route-ease),
    visibility 0s linear var(--transition-route-duration);

  &-visible {
    visibility: visible;
    pointer-events: auto;
    opacity: 1;
    transition: opacity var(--transition-route-duration) var(--transition-route-ease);
  }

  &-closing {
    visibility: visible;
    opacity: 0;
  }
}

/* The book page: the object panel's shell, over the library and under the
   site header, which stays and carries the way back. */
.book-wrapper {
  position: fixed;
  inset: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  z-index: var(--z-index-book);
  visibility: hidden;
  pointer-events: none;
  opacity: 0;
  transition:
    opacity var(--transition-route-duration) var(--transition-route-ease),
    visibility 0s linear var(--transition-route-duration);

  .book-page-inner {
    transform: translateY(24px);
    transition: transform 0.7s var(--transition-route-ease);
  }

  &-visible {
    visibility: visible;
    pointer-events: auto;
    opacity: 1;
    transition:
      opacity var(--transition-route-duration) var(--transition-route-ease),
      visibility 0s;

    .book-page-inner {
      transform: translateY(0);
    }
  }
}

/* The object panel's shell. `fixed` with its own scroll, never `static` and
   never in flow: home keeps the document scroll the whole time it is open, so
   there is nothing to save and nothing to restore when it closes.

   `visibility` rather than `display` so the fade actually runs, and
   `overflow-y: auto` so long copy scrolls inside the panel instead of moving
   the page, and therefore the camera, behind it. */
.object-wrapper {
  position: fixed;
  inset: 0;
  overflow-y: auto;
  scrollbar-color: rgba(255, 255, 255, 0.4) transparent;
  overflow-x: hidden;
  overscroll-behavior: contain;
  z-index: var(--z-index-layout-project);
  visibility: hidden;
  pointer-events: none;
  opacity: 0;
  transition:
    opacity var(--transition-route-duration) var(--transition-route-ease),
    visibility 0s linear var(--transition-route-duration);

  .object-panel-inner {
    transform: translateY(24px);
    transition: transform 0.7s var(--transition-route-ease);
  }

  &-visible {
    visibility: visible;
    pointer-events: auto;
    opacity: 1;
    transition:
      opacity var(--transition-route-duration) var(--transition-route-ease),
      visibility 0s;

    .object-panel-inner {
      transform: translateY(0);
    }
  }
}

/* The CV, in its folder. Its own scroller, for the screens a whole page does not
   fit on; the page behind it must not move while it is being read. */
.cv-wrapper {
  position: fixed;
  inset: 0;
  overflow-y: auto;
  scrollbar-color: rgba(255, 255, 255, 0.4) transparent;
  overflow-x: hidden;
  overscroll-behavior: contain;
  z-index: var(--z-index-cv);
  visibility: hidden;
  pointer-events: none;
  opacity: 0;
  transition:
    opacity var(--transition-route-duration) var(--transition-route-ease),
    visibility 0s linear var(--transition-route-duration);

  &-visible {
    visibility: visible;
    pointer-events: auto;
    opacity: 1;
    transition:
      opacity var(--transition-route-duration) var(--transition-route-ease),
      visibility 0s;
  }
}

@media (prefers-reduced-motion: reduce) {
  .object-wrapper,
  .object-wrapper .object-panel-inner,
  .cv-wrapper,
  .library-wrapper,
  .game-wrapper,
  .book-wrapper,
  .book-wrapper .book-page-inner {
    transition-duration: 0.01s;
  }
}

.project-wrapper {
  position: fixed; /* <-- key */
  inset: 0;
  overflow: hidden; /* new page must NOT scroll during transition */
  z-index: var(--z-index-layout-project);
  visibility: hidden;
  pointer-events: none; /* avoid interaction before fully opened */

  /* `relative`, not `static`, for the reason spelled out on the story wrapper:
     a static element ignores z-index, so the page sat UNDER the fixed sheet it
     grows out of (ProjectBackground, z 47) and stayed invisible until the sheet
     hid, then popped in. Relative keeps the document scroll and paints the page
     above the sheet while the sheet finishes opening. */
  &-visible {
    visibility: visible;
    pointer-events: auto;
    position: relative;
  }

  /* Leaving: back to `fixed` so home can take the document scroll again, held
     at the offset the page was read to (Project.vue records it), so it
     recedes from where the visitor was instead of snapping to its top. Same
     idiom as the Experience story's closing fade. */
  &-closing {
    visibility: visible;

    .project-content {
      transform: translateY(calc(var(--project-exit-scroll, 0px) * -1));
    }
  }
}

.project-content {
  width: 100%;
  height: 100%;
  overflow: hidden; /* ensure no scroll container */
}
</style>
