import { avatar } from "../../three/objects/avatar";
import { sceneWeightsInOut } from "../scenes";
import { createMatchMedia, PORTRAIT_PACE } from "../utils/matchMedia";
import { room } from "../../three/objects/room";
import { lab } from "../../three/objects/lab";
import gsap from "gsap";

let inMM: gsap.MatchMedia | null = null;
let outTl: gsap.core.Timeline | null = null;
let progressMm: gsap.MatchMedia | null = null;
let sectionsMm: gsap.MatchMedia | null = null;
let scenesMm: gsap.MatchMedia | null = null;

export const aboutProgress = { value: 0 };

/**
 * The About spacer's height in vh, bound in Home.vue. Every timeline here runs
 * off the spacer's own edges, so this is the only number. 100vh of it is the
 * screen the stage sits in; the 300vh the scenes scrub through is what a phone
 * shortens (PORTRAIT_PACE, utils/matchMedia).
 */
export const aboutHeightVh = (isLandscape = false) => 100 + 300 * (isLandscape ? 1 : PORTRAIT_PACE);

type SectionsOptions = {
  about: HTMLElement;
  tlDescription: gsap.core.Timeline;
  contentDescription: HTMLDivElement;
  tlServices: gsap.core.Timeline;
  contentServices: HTMLDivElement;
  tlCertificates: gsap.core.Timeline;
  contentCertificates: HTMLDivElement;
  tlDetails: gsap.core.Timeline;
  contentDetails: HTMLDivElement;
  contentProgressCount: HTMLDivElement;
};

const setup = (options: SectionsOptions) => {
  const { about } = options;

  setupInAnimation(about);
  setupProgressAnimation(about);
  setupSectionsAnimation(options);
  setupOutAnimation(about);
  setupScenesAnimation(about);
};

const setupProgressAnimation = (about: HTMLElement) => {
  progressMm = createMatchMedia((_context, { isLandscape }) => {
    const tl = gsap.timeline({
      duration: 1,
      scrollTrigger: {
        trigger: about,
        start: isLandscape ? "top bottom" : "top 75%",
        end: "bottom bottom",
        scrub: true,
      },
    });
    const completed = { value: false };
    tl.to(completed, { value: true, duration: 0 }, 1);

    tl.fromTo(aboutProgress, { value: 0 }, { value: 1, duration: 0.95, ease: "none" }, 0);
  });
};

const setupInAnimation = (about: HTMLElement) => {
  inMM = createMatchMedia((_context, { isMobile, isLandscape }) => {
    const tl = gsap.timeline({
      duration: 1,
      scrollTrigger: {
        trigger: about,
        start: isMobile ? "top bottom" : "-=200px bottom",
        /**
         * The whole hand-over, room shrinking away, him standing up out of
         * the chair, the camera pulling back to the lab, used to fit inside
         * one viewport of scroll, which is why leaving the hero felt like the
         * screen being swapped rather than the world moving. Landscape gives
         * it 165vh; the first About panel only arrives ~205vh in, so the
         * camera has fully settled before there is anything to read.
         * Portrait keeps the tight window, thumb-scroll covers distance
         * much faster and the layout has no room for a slow pull-back.
         */
        end: isLandscape ? "+=165%" : "top top",
        scrub: true,
      },
    });

    tl.fromTo(sceneWeightsInOut.hero, { out: 0 }, { out: 1, ease: "none", duration: 1 }, 0);

    tl.fromTo(room.chairScrollRotation, { x: 0, y: 0, z: 0 }, { y: -1.1, duration: 0.6, ease: "power4.out" }, 0);
    tl.fromTo(room.chairScrollRotation, { x: 0, y: 0, z: 0 }, { x: -0.9, z: -1.3, duration: 0.6 }, 0);

    tl.fromTo(avatar.tIdleIntensity, { value: 0 }, { value: 1, duration: 0.75, ease: "power1.out" }, 0);

    tl.fromTo(sceneWeightsInOut.about, { in: 0 }, { in: 1, ease: "none", duration: 1 }, 0);
    tl.fromTo(sceneWeightsInOut["about-1"], { in: 0 }, { in: 1, ease: "none", duration: 1 }, 0);

    tl.fromTo(room.group.scale, { x: 1, y: 1, z: 1 }, { x: 0.85, y: 0.85, z: 0.85, duration: 1, ease: "none" }, 0);
    if (!isLandscape) {
      tl.fromTo(room.group.position, { x: 0, y: 0, z: 0 }, { x: 0, y: 5.4, z: 0, duration: 1, ease: "none" }, 0);
      tl.fromTo(room.group.rotation, { x: 0, y: -2.1, z: 0 }, { x: 0, y: -2.1, z: 0, duration: 1, ease: "none" }, 0);
    } else {
      tl.fromTo(room.group.position, { x: 2, y: 0, z: 0 }, { x: 4.5, y: 5.7, z: 0, duration: 1, ease: "none" }, 0);
      tl.fromTo(
        room.group.rotation,
        { x: 0, y: -2.3, z: 0 },
        { x: 0.1, y: -2.3, z: 0.09, duration: 1, ease: "none" },
        0,
      );
    }

    const { waypointsPosition, waypointsRotation } = avatar;

    if (isLandscape) {
      //lab
      tl.fromTo(lab.group.position, { x: 0, y: 0, z: 6 }, { x: 0, y: 0, z: 6, duration: 1, ease: "power.1out" }, 0);

      tl.fromTo(waypointsPosition, { x: 2, y: 0, z: 0 }, { x: 0, y: 0, z: 6, duration: 1, ease: "power1.out" }, 0);
      tl.fromTo(
        waypointsRotation,
        { x: 0, y: -2.3 + Math.PI / 2, z: 0 },
        //{ x: 0, y: -Math.PI, z: 0, duration: 1, ease: "power1.out" },
        { x: 0, y: -Math.PI, z: 0, duration: 1, ease: "power1.out" },
        0,
      );

      tl.to(
        "#hero-content-inner",
        { x: "27vw", rotate: 4, y: isMobile ? "-5vh" : "10vh", duration: 1, ease: "none" },
        0,
      );
    } else {
      //lab
      tl.fromTo(lab.group.position, { x: 0, y: 0, z: 6 }, { x: 0, y: 0, z: 6, duration: 1, ease: "none" }, 0);

      tl.fromTo(waypointsPosition, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 6, duration: 1, ease: "power1.out" }, 0);
      tl.fromTo(
        waypointsRotation,
        { x: 0, y: -2.1 + Math.PI / 2, z: 0 },
        { x: 0, y: -Math.PI, z: 0, duration: 1, ease: "power1.out" },
        0,
      );
    }
  });
};

const setupOutAnimation = (about: HTMLElement) => {
  outTl = gsap.timeline({
    scrollTrigger: {
      trigger: about,
      start: "bottom bottom",
      end: "bottom top",
      scrub: true,
    },
  });

  outTl.fromTo(sceneWeightsInOut["about"], { out: 0 }, { out: 1, ease: "none", duration: 1 }, 0);
  outTl.fromTo(sceneWeightsInOut["about-2"], { out: 0 }, { out: 1, ease: "none", duration: 1 }, 0);
};

const setupScenesAnimation = (about: HTMLElement) => {
  scenesMm = createMatchMedia((_context) => {
    const tl = gsap.timeline({
      duration: 1,
      scrollTrigger: {
        trigger: about,
        start: "top top",
        end: "bottom bottom",
        scrub: true,
      },
    });

    const completed = { value: false };
    tl.to(completed, { value: true, duration: 1 }, 0);

    const delay = 0;
    const multiplier = 0.95;
    const duration = (1 - delay * 2) * multiplier;

    // No rotation tween here: the in-timeline already turns him to face the
    // camera (-PI). A second `.to` on the same object, over a range that overlaps
    // it on landscape, recorded its start value at whatever moment it first
    // rendered and fought the in-timeline for the last write, which ScrollTrigger
    // orders by scroll direction: the same scroll position turned him 7 degrees
    // differently going down than going up, so a hesitant scroll made him twitch.

    // Linear: the camera smoothsteps every waypoint weight itself (waypoints.ts),
    // an eased ramp here would ease the push twice.
    tl.to(sceneWeightsInOut["about-2"], { in: 1, duration: duration, ease: "none" }, delay);
    tl.to(sceneWeightsInOut["about-1"], { out: 1, duration: duration, ease: "none" }, delay);
  });
};

const setupSectionsAnimation = ({
  about,
  tlDescription,
  contentDescription,
  tlServices,
  contentServices,
  tlCertificates,
  contentCertificates,
  tlDetails,
  contentDetails,
  contentProgressCount,
}: SectionsOptions) => {
  // ponytail: the skills panel is read off the services wrapper instead of being
  // threaded through as an extra prop.
  const servicesPanel = contentServices.querySelector<HTMLElement>(".box-services-panel");

  sectionsMm = createMatchMedia((_context, { isLandscape }) => {
    const tl = gsap.timeline({
      duration: 1,
      scrollTrigger: {
        trigger: about,
        start: isLandscape ? "top 35%" : "top 25%",
        end: "bottom bottom",
        scrub: true,
      },
    });

    const completed = { value: false };
    tl.to(completed, { value: true, duration: 0 }, 1);

    if (isLandscape) {
      // Delays keep the original absolute scroll pacing of the panels, then
      // hand over to the certificates layer.
      const DETAILS_DELAY = 0;
      const DESCRIPTION_DELAY = 0.25;
      const SERVICES_DELAY = 0.5;
      const HAND_OFF_DELAY = 0.76;
      const CERTIFICATES_DELAY = 0.8;

      // Details animation (first, only on landscape)
      tl.fromTo(contentDetails, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.15, ease: "power1.out" }, DETAILS_DELAY);
      tl.add(() => {
        tlDetails?.play();
      }, DETAILS_DELAY);

      // Description animation
      tl.fromTo(
        contentDescription,
        { autoAlpha: 0 },
        { autoAlpha: 1, duration: 0.15, ease: "power1.out" },
        DESCRIPTION_DELAY,
      );
      tl.add(() => {
        tlDescription?.play();
      }, DESCRIPTION_DELAY);

      // Services animation
      if (servicesPanel) {
        tl.fromTo(
          servicesPanel,
          { autoAlpha: 0 },
          { autoAlpha: 1, duration: 0.15, ease: "power1.out" },
          SERVICES_DELAY,
        );
      }
      tl.add(() => {
        tlServices?.play();
      }, SERVICES_DELAY);

      // Hand the stage over to the certificates layer
      const handOff = [contentDetails, contentDescription, servicesPanel].filter(
        (element): element is HTMLElement => !!element,
      );
      tl.to(handOff, { autoAlpha: 0, duration: 0.12, ease: "power1.out" }, HAND_OFF_DELAY);

      // Certificates animation
      tl.fromTo(
        contentCertificates,
        { autoAlpha: 0 },
        { autoAlpha: 1, duration: 0.15, ease: "power1.out" },
        CERTIFICATES_DELAY,
      );
      tl.add(() => {
        tlCertificates?.play();
      }, CERTIFICATES_DELAY);
    } else {
      // Mobile: one panel occupies the bottom slot at a time (details hidden on portrait)
      const DESCRIPTION_DELAY = 0;
      const SERVICES_DELAY = 0.375;
      const CERTIFICATES_DELAY = 0.82;

      // Description animation
      tl.fromTo(
        contentDescription,
        { autoAlpha: 0, y: "10vh" },
        { autoAlpha: 1, y: "0vh", duration: 0.15, ease: "power1.out" },
        DESCRIPTION_DELAY,
      );
      tl.to(
        contentDescription,
        { autoAlpha: 0, y: "-10vh", duration: 0.15, ease: "power1.out" },
        SERVICES_DELAY - 0.075,
      );
      tl.add(() => {
        tlDescription?.play();
      }, DESCRIPTION_DELAY);

      // Services animation
      if (servicesPanel) {
        tl.fromTo(
          servicesPanel,
          { autoAlpha: 0, y: "10vh" },
          { autoAlpha: 1, y: "0vh", duration: 0.15, ease: "power1.out" },
          SERVICES_DELAY,
        );
        tl.to(
          servicesPanel,
          { autoAlpha: 0, y: "-10vh", duration: 0.15, ease: "power1.out" },
          CERTIFICATES_DELAY - 0.075,
        );
      }
      tl.add(() => {
        tlServices?.play();
      }, SERVICES_DELAY);

      // Certificates animation
      tl.fromTo(
        contentCertificates,
        { autoAlpha: 0, y: "10vh" },
        { autoAlpha: 1, y: "0vh", duration: 0.15, ease: "power1.out" },
        CERTIFICATES_DELAY,
      );
      tl.add(() => {
        tlCertificates?.play();
      }, CERTIFICATES_DELAY);

      // ProgressCount animation - fade in on portrait, never fade out
      tl.fromTo(
        contentProgressCount,
        { autoAlpha: 0, y: "10vh" },
        { autoAlpha: 1, y: "0vh", duration: 0.15, ease: "power1.out" },
        DESCRIPTION_DELAY,
      );
    }
  });
};

const destroy = () => {
  if (inMM) inMM.revert();
  if (progressMm) progressMm.revert();
  if (outTl) outTl.revert();
  if (sectionsMm) sectionsMm.revert();
  if (scenesMm) scenesMm.revert();
};

export const about = { setup, destroy };
