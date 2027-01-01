import { onMounted, onUnmounted, ref, watch } from "vue";
import gsap from "gsap";
import { resources } from "../../../utils/resources";
import { lerp } from "../../../utils/math";
import { Howler } from "howler";
import { isFeatureEnabled } from "../../../utils/features";
import { tick as contactTick } from "../core/contact";
import { useAgent } from "../../../composables/useAgent";
import { stopSnoreRepetition } from "../core/contact";
import { tick as roomTick } from "../core/room";
import { sounds } from "../definitions/sounds";
import { getSoundsHowl } from "../utils/sounds";
import { preloaderVisible } from "../../../composables/usePreloader";

import type { SoundKey } from "../types";

export const howlerUnlocked = ref(false);
export const soundsEnabled = ref(false);

/** Off only for someone who switched it off. */
const wanted = () => localStorage.getItem("portfolio-soundsEnabled") !== "false";

export const useHowler = () => {
  const { isTouch } = useAgent();
  const enabledVolume = ref<number>(0);

  const handleUnlocked = () => {
    howlerUnlocked.value = true;

    // Disable sounds completely on touch devices
    if (isTouch.value) {
      soundsEnabled.value = false;
      return;
    }

    const storeItem = localStorage.getItem("portfolio-soundsEnabled");
    if (storeItem) {
      soundsEnabled.value = storeItem === "true";
    } else {
      soundsEnabled.value = true;
      localStorage.setItem("portfolio-soundsEnabled", "true");
    }
  };

  const tick = () => {
    if (!howlerUnlocked.value) {
      // No context yet (Web Audio refused, or not created): nothing to unlock.
      // Read guarded: this runs inside the shared gsap ticker, and a throw here
      // would abort every listener after it, the renderer included, every frame.
      if (!Howler.ctx || Howler.ctx.state !== "running") return;
      handleUnlocked();
    } else if (!isTouch.value && Howler.ctx) {
      // Only process sounds on non-touch devices, and once there is a context:
      // the music unlocks the switch 1.5 s before one is made (`start`).
      contactTick();
      roomTick();

      const currentVolume = Howler.volume();
      if (currentVolume > 0.99 && enabledVolume.value === 1) {
        return;
      }
      const speed = enabledVolume.value === 1 ? 0.01 : 0.05;
      Howler.volume(lerp(currentVolume, enabledVolume.value, speed));
    }
  };

  const handleVisibilityChange = () => {
    if (Howler.ctx) Howler.mute(document.visibilityState === "hidden");
  };

  const handleKeyPress = (event: KeyboardEvent) => {
    if (event.code === "KeyM" && !isTouch.value) {
      soundsEnabled.value = !soundsEnabled.value;
    }
  };

  watch(soundsEnabled, (newVal) => {
    if (!isFeatureEnabled("sounds") || isTouch.value) return;
    enabledVolume.value = newVal ? 1 : 0;
    localStorage.setItem("portfolio-soundsEnabled", newVal.toString());
  });

  const loadAllSounds = () => {
    /**
     * De-duplicated by Howl INSTANCE, not by sound key.
     *
     * Six of the keys in `sounds`, bird, keyboard, the three mouse wheels and
     * notification, are sprites on one shared `room` Howl, and two more share
     * the `contact` one. Howler starts a fresh XHR for every `load()` call
     * without checking whether that file is already loading, so looping over
     * the keys downloaded room.mp3 six times and contact.ogg twice: about
     * 0.9 MB of identical bytes on every single page load, measured as five
     * concurrent 145 KB requests for the same URL.
     */
    Howler.volume(0); // creates the context, muted until the unlock fades it in
    const howls = new Set((Object.keys(sounds) as SoundKey[]).map(getSoundsHowl).filter(Boolean));
    for (const howl of howls) howl.load();
  };

  // The first gesture, not boot (see definitions/sounds): nothing can play before one anyway.
  // And not IN the gesture: opening the audio device is ~85 ms of main thread
  // (measured, Chrome on Windows), and the first gesture is usually a click that
  // starts an animation, a book or a project opening, which froze for it. The
  // page keeps the gesture's activation, so Chrome and Firefox still start the
  // context; Safari's waits for the next click (Howler's own unlock).
  // The music is a plain <audio> and has no such cost: it starts in the gesture.
  let started = false;
  const start = (event?: Event) => {
    if (started) return;
    started = true;
    removeEventListener("pointerdown", start, true);
    removeEventListener("keydown", start, true);
    // Not from the switch itself, whose click would turn off what this turned on.
    if (!(event?.target instanceof Element && event.target.closest(".music-toggle"))) void comeIn();
    setTimeout(() => {
      if (resources.isReady) loadAllSounds();
      else resources.once("ready", loadAllSounds);
    }, 1500);
  };

  /**
   * The room's song (songs/player), once the opening is over: at once where the
   * browser lets it, which it does for a site it knows, or else with `start`.
   */
  let music: typeof import("../../songs/player") | undefined;
  const comeIn = async () => {
    if (!wanted() || !(await music?.enter())) return;
    handleUnlocked(); // so that the switch shows it, and stops it
    start();
  };

  onMounted(() => {
    if (!isFeatureEnabled("sounds")) return;
    if (Howler.ctx) Howler.volume(0);

    if (howlerUnlocked.value) {
      soundsEnabled.value = localStorage.getItem("portfolio-soundsEnabled") === "true";
    }

    gsap.ticker.add(tick);
    window.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("keydown", handleKeyPress);

    if (!isTouch.value) {
      // After the 3D assets, not alongside them: audio cannot play before a
      // user gesture anyway, so it has no business competing with the models
      // and textures for bandwidth during boot.
      addEventListener("pointerdown", start, true);
      addEventListener("keydown", start, true);
      const load = async () => {
        music = await import("../../songs/player");
        void comeIn();
        // Last of all, and not for someone who switched sound off.
        if (wanted()) void resources.complete.then(music.loadFirst);
      };
      if (preloaderVisible.value) watch(preloaderVisible, load, { once: true });
      else void load();
    }
  });

  onUnmounted(() => {
    if (!isFeatureEnabled("sounds")) return;
    gsap.ticker.remove(tick);
    window.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("keydown", handleKeyPress);
    removeEventListener("pointerdown", start, true);
    removeEventListener("keydown", start, true);
    stopSnoreRepetition();
  });
};
