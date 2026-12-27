import { ref, watch } from "vue";
import gsap from "gsap";
import { ROOM_SONG, songs } from "../../content/songs";
import { soundsEnabled } from "../sounds/composables/useHowler";
import { wrapIndex } from "./cascade";
import { songsOpen } from "./state";

/**
 * One sound for the room and the panel: the music in the room is the song in the
 * player. It plays low under the page while the header's sound switch is on, comes
 * up when the songs are opened, and goes on with whatever song was left playing.
 * A phone has no such switch (SoundsToggle.vue), so there the songs play in their
 * panel and nowhere else.
 */
const files = import.meta.glob<string>("../../assets/songs/*.{mp3,m4a,ogg}", { eager: true, query: "?url", import: "default" });
const sounds = songs.map(({ file }) => Object.entries(files).find(([path]) => path.replace(/^.*\/|\.\w+$/g, "") === file)?.[1]);

/** How loud the room's music is, of 1: under the page, not over it. */
const ROOM = 0.3;

/** The song in the player, whether it is heard now, and where in it we are. */
export const playing = ref<number | null>(null);
export const sounding = ref(false);
export const at = ref(0);
export const length = ref(0);

const audio = document.createElement("audio");
audio.preload = "none";
audio.onplay = () => (sounding.value = true);
audio.onpause = () => (sounding.value = false);
audio.onloadedmetadata = () => (length.value = audio.duration);
audio.ontimeupdate = () => (at.value = audio.currentTime);
audio.onended = () => void play(wrapIndex(playing.value! + 1, songs.length));
document.body.append(audio);

/** Stopped by hand: the room stays quiet until a song or the sound switch is pressed. */
let stopped = false;

/** Plays a song, or goes on with it. Resolves to whether it is heard. */
export const play = (i: number): Promise<boolean> => {
  stopped = false;
  if (playing.value !== i) {
    playing.value = i;
    at.value = length.value = 0;
    audio.src = sounds[i]!;
  }
  return audio.play().then(
    () => true,
    (error: DOMException) => {
      // Aborted: another song was put on before this one began, and that one is heard.
      if (error.name !== "AbortError") sounding.value = false;
      return false;
    },
  );
};
export const pause = () => {
  stopped = true;
  audio.pause();
};
export const seek = (seconds: number) => {
  audio.currentTime = at.value = seconds;
};

const fade = (volume: number, duration: number, onComplete?: () => void) => {
  gsap.killTweensOf(audio);
  gsap.to(audio, { volume, duration, onComplete });
};

/** The first song, as someone comes in. Until their first click or key a browser may refuse: then nothing is playing yet. */
export const enter = async () => {
  if (playing.value !== null) return false;
  audio.volume = 0;
  const heard = await play(Math.max(0, songs.findIndex(({ file }) => file === ROOM_SONG)));
  if (heard) fade(songsOpen.value ? 1 : ROOM, 2);
  else if (audio.paused) playing.value = null;
  return heard;
};

const settle = () => {
  if (songsOpen.value) fade(1, 0.6);
  // At once: nothing fades in a hidden tab.
  else if (document.hidden) audio.pause();
  else if (!soundsEnabled.value) fade(0, 0.6, () => audio.pause());
  else if (playing.value === null) void enter();
  else if (!stopped) {
    if (audio.paused) {
      audio.volume = 0;
      void play(playing.value);
    }
    fade(ROOM, 2);
  }
};
watch(soundsEnabled, (on) => {
  if (on) stopped = false;
  settle();
});
watch(songsOpen, settle);
document.addEventListener("visibilitychange", settle);

// A second copy of this file, in dev, is a second song over the first.
import.meta.hot?.dispose(() => {
  audio.remove();
  audio.pause();
});
