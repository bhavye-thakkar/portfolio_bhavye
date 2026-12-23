import gsap from "gsap";
import { ref } from "vue";

export const sceneWeights = {
  hero: 1,
  about: 0,
  "about-1": 0,
  "about-2": 0,
  experience: 0,
  "experience-1": 0,
  "experience-2": 0,
  "experience-3": 0,
  projects: 0,
  contact: 0,
};

const sceneWeightKeys = Object.keys(sceneWeights);

//in = 1 and out = 0 = fully visible
//in = 0 and out = 0 = not reached yet
//out = 1 = scrolled past

export const sceneWeightsInOut = {
  hero: {
    in: 1,
    out: 0,
  },
  about: {
    in: 0,
    out: 0,
  },
  "about-1": {
    in: 0,
    out: 0,
  },
  "about-2": {
    in: 0,
    out: 0,
  },
  experience: {
    in: 0,
    out: 0,
  },
  "experience-1": {
    in: 0,
    out: 0,
  },
  "experience-2": {
    in: 0,
    out: 0,
  },
  "experience-3": {
    in: 0,
    out: 0,
  },
  contact: {
    in: 0,
    out: 0,
  },
};

/**
 * The Experience story page takes the stage over: it scrolls its own document,
 * which leaves the home page's ScrollTriggers measuring a `position: fixed`
 * layout. Holding freezes `sceneWeights` at whatever the last honest scroll
 * produced, so the story can set the stage by hand and nothing scrubs under it.
 */
export const stageHold = { value: false };

/**
 * Contact has the stage: Home.vue moves the canvas there and back on this.
 *
 * It was an IntersectionObserver, which reports after the frame it is about has
 * been painted, and the renderer had one of its own on top. Scrolling up from
 * Projects the stage was in view for 3 to 4 frames before the canvas was back in
 * it and drawn, and a fast flick covers a screen in that time (owner's recording,
 * 2026-12-23). Vue writes the change below in this same frame.
 */
export const contactOnStage = ref(false);

/**
 * How far his pose and Experience's camera get towards where the scroll wants
 * them in one 60 fps frame (`damp`): about 0.15 s behind a sudden change.
 *
 * Straight off the scroll, a flicked wheel (20,000 px a second on this page) sat
 * him down in 6 frames and took the camera across the desk in 5, a cut and not a
 * move (owner's 144 fps recording, 2026-12-23). On a slow scroll it trails by less
 * than can be seen. GSAP's numeric `scrub` was tried first: it starts the stage
 * later but moves it just as fast.
 */
export const STAGE_FOLLOW = 0.2;

const init = () => {
  gsap.ticker.add(tick);
};

const tick = () => {
  if (stageHold.value) return;

  for (const key of sceneWeightKeys) {
    const inOut = sceneWeightsInOut[key as keyof typeof sceneWeightsInOut];
    if (!inOut) continue;

    sceneWeights[key as keyof typeof sceneWeights] = Math.max(0, Math.min(1, inOut.in * (1 - inOut.out)));
  }
  contactOnStage.value = sceneWeights.contact > 0.001;
};

const destroy = () => {
  gsap.ticker.remove(tick);
};

export const scenes = { init, destroy };
