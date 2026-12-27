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

/** Stopped by hand, or with the switch: quiet until a song or the switch is pressed, whatever was still loading. */
let stopped = false;

/** Gives a sound this song, at its beginning. False if it has it already: played before, or loaded ahead. */
const put = (sound: HTMLAudioElement, i: number) => {
  const { href } = new URL(sounds[i]!, location.href);
  if (sound.src === href) return false;
  sound.src = href;
  // Before a byte of it is here: the browser keeps this as the place to begin.
  sound.currentTime = songs[i]!.start ?? 0;
  return true;
};

/** Plays a song, or goes on with it. Resolves to whether it is heard. */
export const play = (i: number): Promise<boolean> => {
  stopped = false;
  playing.value = i;
  if (put(audio, i)) {
    length.value = 0;
    at.value = songs[i]!.start ?? 0;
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

const first = Math.max(
  0,
  songs.findIndex(({ file }) => file === ROOM_SONG),
);
/**
 * The opening of the first song, before the click that starts it: fetched in that
 * click it was heard 1.8 s later, and 4 on a slow line (2026-12-27); now 0.4. Not
 * the whole of it ("auto"): that is 4 MB for someone who may never click, and no
 * faster. Once the page has everything of its own (useHowler.ts).
 */
export const loadFirst = () => {
  audio.preload = "metadata";
  if (playing.value === null) put(audio, first);
};

const around = [0, 1, -1].map((by) => ({ by, sound: new Audio() }));
/** The openings of the disc in the middle and the two beside it, where a press or an arrow goes next. */
export const loadAround = (i: number) =>
  around.forEach(({ by, sound }) => {
    if (!by && playing.value === i) return;
    sound.preload = "metadata";
    put(sound, wrapIndex(i + by, songs.length));
  });

/** The first song, as someone comes in. Until their first click or key a browser may refuse: then nothing is playing yet. */
export const enter = async () => {
  if (playing.value !== null) return false;
  audio.volume = 0;
  const heard = await play(first);
  if (heard && !stopped) fade(songsOpen.value ? 1 : ROOM, 2);
  else if (audio.paused) playing.value = null;
  return heard;
};

const settle = () => {
  if (songsOpen.value) fade(1, 0.6);
  // At once: nothing fades in a hidden tab.
  else if (document.hidden) audio.pause();
  else if (!soundsEnabled.value) fade(0, 0.6, () => audio.pause());
  else if (stopped) fade(ROOM, 0.6);
  else if (playing.value === null) void enter();
  else {
    if (audio.paused) {
      audio.volume = 0;
      void play(playing.value);
    }
    fade(ROOM, 2);
  }
};
watch(soundsEnabled, (on) => {
  stopped = !on;
  // The M key, among the songs: their own pause.
  if (stopped && songsOpen.value) audio.pause();
  else settle();
});
watch(songsOpen, settle);
document.addEventListener("visibilitychange", settle);

// The pause key of a keyboard or a headset, and the browser's own list of what plays. Left to the browser, the room's
// next `settle` would put the song on again.
navigator.mediaSession?.setActionHandler("pause", pause);
navigator.mediaSession?.setActionHandler("play", () => void play(playing.value ?? 0));

// In dev an edit would load a second player, and leave the first one playing where no switch reaches it.
import.meta.hot?.accept(() => location.reload());
