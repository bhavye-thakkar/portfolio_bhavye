<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import gsap from "gsap";
import { t } from "../../../i18n/utils/translate";
import { useAgent } from "../../../composables/useAgent";
import { lenis } from "../../../composables/useScroll";
import { once, queueMedia } from "../../../composables/useMediaQueue";
import { LICENCES, songs } from "../../../content/songs";
import { songsCover, songsOpen, songsPanel } from "../state";
import { at, length, loadAround, pause, play, playing, seek, sounding } from "../player";
import { SLIDE, SWING, nearest, offsetOf, poseOf, restAfter, springStep, wrapIndex } from "../cascade";
import Banner from "../../../components/Banner.vue";
import ButtonRound from "../../../components/ButtonRound.vue";
import ArrowRight from "../../../components/icons/ArrowRight.vue";
import Plus from "../../../components/icons/Plus.vue";
import sheen from "../../../assets/songs/disc/sheen.webp";
import shade from "../../../assets/songs/disc/shade.webp";

/**
 * ─── THE SONGS, OUT OF THE SPEAKER ────────────────────────────────────────
 *
 * Every song is a disc on a line that climbs toward you. Drag, throw, wheel,
 * arrow keys and buttons all move one number (`target`); the springs in
 * `../cascade.ts` do the rest, straight to the DOM, on the site's one ticker,
 * and only until they settle. A press on the disc in the middle plays it, and so
 * does coming to it by the two buttons; the rest only looks round. What plays is
 * `../player.ts`, which the room keeps when this closes.
 *
 * A disc's face is its album cover and nothing else, cut to the ring by one clip
 * path. It stands upright to be looked at, and turns while its song is heard.
 *
 * It opens in the CV's layer (App.vue) and is a dialog the way the CV is one:
 * see `../../cv/components/CvPanel.vue` for the scroll lock, the focus and why
 * the scene does not hear its clicks.
 *
 * The sound and the cover of a song are two files of one name in assets/songs;
 * only the openings of the middle disc and the two beside it are fetched ahead.
 */

const files = import.meta.glob<string>("../../../assets/songs/*.{jpg,jpeg,png,webp}", { eager: true, query: "?url", import: "default" });
const discsOf = songs.map((song) => ({ ...song, cover: Object.entries(files).find(([path]) => path.replace(/^.*\/|\.\w+$/g, "") === song.file)?.[1] }));

const n = songs.length;
const { isTouch } = useAgent();
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

const rootRef = ref<HTMLElement | null>(null);
const stageRef = ref<HTMLElement | null>(null);

/** The disc in the middle: to begin with, the one the room is playing. */
const active = ref(playing.value ?? 0);
const dragging = ref(false);

const song = computed(() => songs[active.value]!);

/** The covers that are in: the three in the middle first, and the rest behind them. Until then a disc is plain. */
const covers = ref(new Set<number>());
const loadCover = (i: number) => {
  const image = new Image();
  image.src = discsOf[i]!.cover!;
  return once(image, ["load", "error"]).then(() => covers.value.add(i));
};
const middle = songs.map((_, i) => Math.abs(offsetOf(i, active.value, n)) <= 1);
const dropCovers = [true, false].map((now) =>
  queueMedia(() => Promise.all(songs.flatMap((_, i) => (middle[i] === now ? [loadCover(i)] : [])))),
);
/** Two lines at full size hold about 24 letters; a longer name is set smaller, to fill the same area and not the discs. */
const fit = computed(() => Math.min(1, Math.sqrt(24 / song.value.title.length)));
const two = (value: number) => String(value).padStart(2, "0");
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${two(Math.floor(seconds % 60))}`;

// ── the discs ─────────────────────────────────────────────────────────────

type Disc = { el: HTMLElement; tilt: HTMLElement; roll: HTMLElement; sheen: HTMLElement; spin?: Animation };
let discs: Disc[] = [];
let size = 300;
let target = active.value;
// Two discs short of it: they come round to it as the panel fades in.
let pos = still ? target : target - 2;
let vel = 0;
let swing = pos;
let swingVel = 0;
let last = 0;
let moving = false;
/** The mouse over the middle disc, -1 to 1 each way: it leans and its light turns. */
let mouse = { x: 0, y: 0 };

const paint = () => {
  discs.forEach(({ el, roll, sheen: light }, i) => {
    // The short way round is worked out once, for the slide, and the swing follows it:
    // apart, the two could send a disc to opposite ends of the row.
    const dx = i - pos - n * Math.round((i - pos) / n);
    const pose = poseOf(dx, dx + pos - swing, n);
    const seen = !pose.hidden && pose.opacity > 0;
    el.style.visibility = seen ? "" : "hidden";
    if (!seen) return;
    el.style.transform = `translate3d(${pose.x * size}px, ${pose.y * size}px, ${pose.z * size}px) rotateZ(-6deg) rotateY(${pose.yaw}deg) rotateX(8deg)`;
    el.style.zIndex = String(pose.zIndex);
    el.style.opacity = String(pose.opacity);
    roll.style.transform = `rotate(${pose.roll}deg)`;
    light.style.transform = `rotate(${pose.yaw * 3 + pose.x * 40 + (i === active.value ? mouse.x * 70 : 0)}deg)`;
  });
};

const frame = () => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  if (still && !drag) {
    pos = swing = target;
  } else {
    // Under a finger the row is the finger's, and only the swing chases it.
    if (!drag) [pos, vel] = springStep(pos, vel, target, SLIDE, dt);
    [swing, swingVel] = springStep(swing, swingVel, pos, SWING, dt);
  }
  if (!drag && Math.abs(pos - target) + Math.abs(swing - pos) < 1e-3 && Math.abs(vel) + Math.abs(swingVel) < 1e-2) {
    pos = swing = target;
    vel = swingVel = 0;
    moving = false;
    gsap.ticker.remove(frame);
    loadAround(active.value);
  }
  paint();
};

const move = (to: number) => {
  target = to;
  active.value = wrapIndex(Math.round(to), n);
  if (moving) return;
  moving = true;
  last = performance.now();
  gsap.ticker.add(frame);
};
const step = (by: number) => move(Math.round(target) + by);
const go = (i: number) => move(nearest(i, target, n));

const lean = () => {
  const over = Math.hypot(mouse.x, mouse.y) < 0.5 && (mouse.x || mouse.y);
  discs.forEach(({ tilt }, i) => {
    tilt.style.transform =
      i === active.value ? `translateZ(${over ? size * 0.05 : 0}px) rotateX(${mouse.y * -12}deg) rotateY(${mouse.x * 12}deg)` : "";
  });
  if (!moving) paint();
};
watch(active, lean);

const PLAY = "M36 24L76 50L36 76z";
const PAUSE = "M30 28h14v44h-14zM56 28h14v44h-14z";

// ── playing ───────────────────────────────────────────────────────────────

const toggle = (i: number) => (playing.value === i && sounding.value ? pause() : void play(i));
/** The two buttons: on to the next disc, or back, and it plays. */
const skip = (by: number) => {
  step(by);
  void play(active.value);
};
const press = (i: number) => {
  if (thrown) return;
  if (i !== active.value) go(i);
  else toggle(i);
};
/** A song is over and the next one plays: the row goes with it unless you are looking elsewhere. */
watch(playing, (i, was) => {
  if (i !== null && was === active.value) go(i);
});

/** One turn of a disc, in ms: the length of `songs-spin`. */
const TURN = 3000;
// The disc that is heard gets up to speed like a record; any other turns on until its cover is upright.
const turnDiscs = () => {
  discs.forEach(({ spin }, i) => {
    if (!spin) return;
    gsap.killTweensOf(spin);
    if (sounding.value && playing.value === i) {
      spin.play();
      gsap.fromTo(spin, { playbackRate: 0.1 }, { playbackRate: 1, duration: 1.2 });
      return;
    }
    spin.pause();
    const from = Number(spin.currentTime);
    const upright = Math.ceil(from / TURN) * TURN;
    gsap.to(spin, { currentTime: upright, duration: 1 + (2 * (upright - from)) / TURN, ease: "power1.out" });
  });
};
watch([sounding, playing], turnDiscs);

// ── the pointer, the wheel and the keys ───────────────────────────────────

let drag: { id: number; x: number; from: number; moved: boolean; trail: [time: number, x: number][] } | null = null;
/** A drag just ended: the click that follows it is not a press. */
let thrown = false;

const onDown = (event: PointerEvent) => {
  if (event.button !== 0 || (event.target as Element).closest("[data-songs-ui]")) return;
  drag = { id: event.pointerId, x: event.clientX, from: pos, moved: false, trail: [[event.timeStamp, event.clientX]] };
};
const onMove = (event: PointerEvent) => {
  if (event.pointerType === "mouse" && !drag?.moved && stageRef.value) {
    const box = stageRef.value.getBoundingClientRect();
    const part = (value: number, from: number, length: number) => Math.max(-1, Math.min(1, (value - from) / length - 0.5));
    mouse = { x: part(event.clientX, box.left, box.width), y: part(event.clientY, box.top, box.height) };
    lean();
  }
  if (drag?.id !== event.pointerId) return;
  if (!drag.moved) {
    if (Math.abs(event.clientX - drag.x) < 6) return;
    Object.assign(drag, { moved: true, x: event.clientX, from: pos });
    rootRef.value?.setPointerCapture(event.pointerId);
    dragging.value = true;
    vel = 0;
  }
  pos = drag.from - (event.clientX - drag.x) / (size * 1.02);
  drag.trail = [...drag.trail.slice(-5), [event.timeStamp, event.clientX]];
  move(pos);
};
const onUp = (event: PointerEvent) => {
  if (drag?.id !== event.pointerId) return;
  const { moved, trail } = drag;
  drag = null;
  if (!moved) return;
  dragging.value = false;
  thrown = true;
  setTimeout(() => (thrown = false));
  const [first, end] = [trail[0]!, trail[trail.length - 1]!];
  // Songs a second, against the way the hand went.
  if (event.type !== "pointercancel") vel = ((first[1] - end[1]) / Math.max(end[0] - first[0], 1) / (size * 1.02)) * 1000;
  move(restAfter(pos, vel));
};
const onLeave = () => {
  mouse = { x: 0, y: 0 };
  lean();
};

let turned = 0;
let turnedAt = 0;
let steppedAt = 0;
const onWheel = (event: WheelEvent) => {
  const now = performance.now();
  if (now - turnedAt > 160) turned = 0;
  turnedAt = now;
  turned += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  if (Math.abs(turned) < 50 || now - steppedAt < 320) return;
  step(Math.sign(turned));
  turned = 0;
  steppedAt = now;
};

const onKey = (event: KeyboardEvent) => {
  if (event.key === "Escape") songsPanel.close();
  // The arrows are the slider's own while it has the focus.
  else if (event.target instanceof HTMLInputElement) return;
  else if (event.key === "ArrowRight" || event.key === "ArrowDown") step(1);
  else if (event.key === "ArrowLeft" || event.key === "ArrowUp") step(-1);
  else if (event.key === "Home") go(0);
  else if (event.key === "End") go(n - 1);
};

// ── the dialog ────────────────────────────────────────────────────────────

/** A little longer than the wrapper's fade (--transition-route-duration). */
const covered = setTimeout(() => (songsCover.value = songsOpen.value), 600);
const resize = new ResizeObserver(() => {
  size = stageRef.value?.offsetWidth || size;
  paint();
});

onMounted(async () => {
  discs = [...stageRef.value!.querySelectorAll<HTMLElement>(".songs-disc")].map((el) => ({
    el,
    tilt: el.querySelector(".songs-disc-tilt")!,
    roll: el.querySelector(".songs-disc-roll")!,
    sheen: el.querySelector(".songs-disc-sheen")!,
    spin: el.querySelector(".songs-disc-spin")!.getAnimations()[0],
  }));
  resize.observe(stageRef.value!);
  move(target);
  turnDiscs();
  lenis.value?.stop();
  window.addEventListener("keydown", onKey);
  await nextTick();
  rootRef.value?.focus({ preventScroll: true });
});

onBeforeUnmount(() => {
  clearTimeout(covered);
  dropCovers.forEach((drop) => drop());
  resize.disconnect();
  gsap.ticker.remove(frame);
  gsap.killTweensOf(discs.map(({ spin }) => spin).filter(Boolean));
  window.removeEventListener("keydown", onKey);
  lenis.value?.start();
  songsPanel.giveFocusBack();
});
</script>

<template>
  <article
    ref="rootRef"
    class="songs"
    :class="{ 'songs-dragging': dragging }"
    tabindex="-1"
    role="dialog"
    aria-modal="true"
    :aria-label="t('songs')"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
    @pointerleave="onLeave"
    @wheel.prevent="onWheel"
  >
    <div :key="active" class="songs-head">
      <h2 class="songs-title songs-in" :style="{ '--fit': fit }">{{ song.title }}</h2>
      <div class="songs-artist songs-in"><Banner size="sm" :copy="song.artist" /></div>
      <dl v-if="song.album || song.year || song.licence" class="songs-facts songs-in">
        <div v-if="song.album"><dt>{{ t("album") }}</dt><dd>{{ song.album }}</dd></div>
        <div v-if="song.year"><dt>{{ t("year") }}</dt><dd>{{ song.year }}</dd></div>
        <div v-if="song.licence" class="songs-facts-credit" data-songs-ui>
          <dt>{{ t("licence") }}</dt>
          <dd>
            <a :href="LICENCES[song.licence]" target="_blank" rel="noopener license">{{ song.licence }}</a>
            <a v-if="song.source" :href="song.source" target="_blank" rel="noopener">{{ t("source") }}</a>
            <small v-if="song.licence !== 'CC0'">{{ t("licence-changes") }}</small>
          </dd>
        </div>
      </dl>
    </div>

    <div ref="stageRef" class="songs-stage">
      <button
        v-for="(item, i) in discsOf"
        :key="i"
        type="button"
        class="songs-disc"
        :class="{ 'songs-disc-active': i === active }"
        :tabindex="i === active ? 0 : -1"
        :aria-label="i !== active ? t('go-to-section', { name: item.title }) : t(playing === i && sounding ? 'pause-song' : 'play-song', { name: item.title })"
        data-cursor="circle-white"
        @click="press(i)"
      >
        <span class="songs-disc-tilt">
          <img class="songs-disc-shade" :src="shade" alt="" draggable="false" />
          <svg class="songs-disc-edge" viewBox="0 0 200 200" aria-hidden="true">
            <path fill="#b5a994" fill-rule="evenodd" d="M0 100a100 100 0 1 0 200 0a100 100 0 1 0 -200 0zM88 100a12 12 0 1 0 24 0a12 12 0 1 0 -24 0z" />
          </svg>
          <span class="songs-disc-roll">
            <svg class="songs-disc-spin" viewBox="0 0 200 200" aria-hidden="true">
              <clipPath :id="`song-ring-${i}`"><path clip-rule="evenodd" d="M0 100a100 100 0 1 0 200 0a100 100 0 1 0 -200 0zM88 100a12 12 0 1 0 24 0a12 12 0 1 0 -24 0z" /></clipPath>
              <g :clip-path="`url(#song-ring-${i})`">
                <image v-if="covers.has(i)" :href="item.cover" width="200" height="200" preserveAspectRatio="xMidYMid slice" />
                <!-- The clear plastic round the hole, and the light on both rims. -->
                <circle cx="100" cy="100" r="15.5" fill="none" stroke="#e6e0d6" stroke-width="7" />
                <circle cx="100" cy="100" r="19" fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="0.8" />
                <circle cx="100" cy="100" r="99.2" fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="1.6" />
              </g>
            </svg>
          </span>
          <img class="songs-disc-sheen" :src="sheen" alt="" draggable="false" />
          <svg class="songs-disc-play" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
            <path :d="playing === i && sounding ? PAUSE : PLAY" />
          </svg>
        </span>
      </button>
    </div>

    <p v-if="song.note" :key="`note-${active}`" class="songs-note songs-in" :class="{ 'songs-note-aside': playing !== null }">{{ song.note }}</p>
    <p class="songs-hint" :class="{ 'songs-hint-aside': playing !== null }">{{ t(isTouch ? "songs-hint-touch" : "songs-hint-pointer") }}</p>

    <div class="songs-side" data-songs-ui>
      <div v-if="playing !== null" class="songs-player">
        <ButtonRound type="button" variant="accent" :aria-label="t(sounding ? 'pause-song' : 'play-song', { name: songs[playing]!.title })" data-cursor="circle-white" @click="toggle(playing)">
          <svg viewBox="16 16 68 68" aria-hidden="true"><path fill="currentColor" :d="sounding ? PAUSE : PLAY" /></svg>
        </ButtonRound>
        <div class="songs-player-song">
          <p><strong>{{ songs[playing]!.title }}</strong> {{ songs[playing]!.artist }}</p>
          <div class="songs-player-line">
            <i :style="{ transform: `scaleX(${length ? at / length : 0})` }"></i>
            <input type="range" min="0" :max="length" step="1" :value="at" :aria-label="t('song-position')" :aria-valuetext="`${clock(at)} / ${clock(length)}`" @input="seek(+($event.target as HTMLInputElement).value)" />
          </div>
        </div>
        <span class="songs-player-clock">{{ clock(at) }} / {{ clock(length) }}</span>
      </div>
      <div class="songs-controls">
        <ButtonRound type="button" variant="theme" :aria-label="t('previous-song')" data-cursor="circle-white" data-sound="click" @click="skip(-1)">
          <ArrowRight class="songs-back" />
        </ButtonRound>
        <span class="songs-count" aria-hidden="true">{{ two(active + 1) }} / {{ two(n) }}</span>
        <ButtonRound type="button" variant="theme" :aria-label="t('next-song')" data-cursor="circle-white" data-sound="click" @click="skip(1)">
          <ArrowRight />
        </ButtonRound>
      </div>
    </div>

    <ButtonRound
      type="button"
      variant="theme"
      class="songs-close"
      data-songs-ui
      :aria-label="t('close-songs')"
      data-cursor="circle-white"
      data-sound="click"
      @click="songsPanel.close()"
    >
      <Plus />
    </ButtonRound>

    <p class="visually-hidden" aria-live="polite">{{ t("song-of", { number: active + 1, count: n, title: song.title, artist: song.artist }) }}</p>
  </article>
</template>

<style scoped lang="scss">
/* The room's own cream, so the room clears and the discs are what is left. Flat,
   like the discs: a gradient, a blur or a mask each freezes Chrome the first time it
   is painted, so the light and the shadow of a disc are two small pictures. */
.songs {
  --disc: min(calc(var(--svw) * 58), calc(var(--svh) * 34), 420px);
  position: relative;
  height: 100%;
  min-height: 540px;
  overflow: hidden;
  outline: none;
  background-color: var(--color-background-400);
  touch-action: pan-y;
  user-select: none;
  -webkit-user-select: none;

  @include mixins.landscape {
    --disc: min(calc(var(--svh) * 50), calc(var(--svw) * 36), 480px);
    min-height: 320px;
  }

  &-dragging,
  &-dragging .songs-disc {
    cursor: grabbing;
  }
}

.songs-stage {
  position: absolute;
  left: 50%;
  top: 46%;
  width: var(--disc);
  aspect-ratio: 1;
  transform: translate(-50%, -50%);
  perspective: calc(var(--disc) * 3.2);

  @include mixins.landscape {
    top: 52%;
  }
}

.songs-disc {
  position: absolute;
  inset: 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: inherit;
  cursor: pointer;
  will-change: transform;
  transform-style: preserve-3d;
  -webkit-tap-highlight-color: transparent;

  &:focus-visible {
    outline: var(--stroke-md) solid var(--color-text-400);
    outline-offset: 6px;
  }

  > span,
  span,
  svg,
  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  &-tilt {
    transform-style: preserve-3d;
    transition: transform 0.5s var(--ease-out-quint);
  }

  &-shade {
    transform: translate3d(0, 7%, -18px) scale(1.06);
  }

  &-edge {
    transform: translateZ(-5px);
  }

  /* Run by the script, which knows what is heard. */
  &-spin {
    animation: songs-spin 3s linear infinite paused;
  }

  /* The way to say that the disc in the middle is a button. */
  &-play {
    inset: 40.5% !important;
    width: 19% !important;
    height: 19% !important;
    opacity: 0;
    transform: scale(0.6);
    transition:
      opacity 0.3s var(--ease-smooth),
      transform 0.5s var(--ease-out-quint);

    circle {
      fill: var(--color-orange-400);
    }

    path {
      fill: var(--color-black-400);
      stroke: var(--color-black-400);
      stroke-width: 6;
      stroke-linejoin: round;
    }
  }

  &-active &-play {
    opacity: 1;
    transform: none;
  }

  @include mixins.hover {
    &-active:hover &-play {
      transform: scale(1.1);
    }
  }
}

@keyframes songs-spin {
  to {
    transform: rotate(1turn);
  }
}

.songs-head {
  position: absolute;
  z-index: 2;
  top: var(--space-md);
  left: var(--space-outer);
  /* Clear of the close button. */
  width: calc(100% - var(--space-outer) * 2 - 60px);
  pointer-events: none;

  /* Down to the note, for the credit to stand at its foot, under the discs. */
  @media (orientation: portrait) {
    bottom: 172px;
    display: flex;
    flex-direction: column;
  }

  @include mixins.landscape {
    top: calc(var(--height-header) / 2 - 22px);
    width: calc(var(--svw) * 36);

    @media (max-height: 560px) {
      bottom: var(--space-md);
    }
  }
}

.songs-title {
  font-weight: 900;
  font-size: calc(var(--font-size-title-md) * var(--fit));
  line-height: var(--line-height-title);
  letter-spacing: 0.02em;
  text-wrap: balance;
  overflow-wrap: anywhere;

  @include mixins.landscape {
    font-size: calc(clamp(28px, calc(var(--svw) * 4.2), var(--font-size-title-xl)) * var(--fit));
  }
}

/* The hero's own pair: the heavy name and the banner across its corner. */
.songs-artist {
  width: fit-content;
  margin-left: var(--space-xs);
  rotate: -4deg;
  /* From its right end: a long one would swing up over the name. */
  transform-origin: right top;
}

.songs-facts {
  max-width: 260px;
  margin-top: var(--space-xl);
  font-size: var(--font-size-sm);

  div {
    display: flex;
    justify-content: space-between;
    gap: var(--space-md);
    padding: var(--space-xs) 0;
    border-top: var(--stroke-sm) solid var(--color-beige-700);
  }

  dt {
    color: var(--color-text-300);
  }

  dd {
    margin: 0;
    font-weight: 700;
    text-align: right;
  }

  a {
    text-decoration: underline;
    text-underline-offset: 0.2em;
    pointer-events: auto;

    + a {
      margin-left: var(--space-sm);
    }
  }

  small {
    display: block;
    font-size: inherit;
    font-weight: 400;
    color: var(--color-text-300);
  }

  /* Room for the credit there, which has to be shown, and no more. */
  @media (orientation: portrait), (max-height: 680px) {
    margin-top: var(--space-md);

    div:not(.songs-facts-credit) {
      display: none;
    }

    .songs-facts-credit {
      justify-content: flex-start;
      gap: var(--space-xs);
      border: 0;
    }

    dd {
      text-align: left;
    }
  }

  /* In the middle, where the row leaves room: the disc on the left hangs lower. */
  @media (orientation: portrait) {
    width: calc(100% + 60px);
    max-width: none;
    margin: auto 0 0;

    .songs-facts-credit {
      justify-content: center;
    }
  }

  @media (orientation: landscape) and (max-height: 560px) {
    position: absolute;
    bottom: 0;
    left: calc(var(--svw) * 33);
    width: max-content;
  }
}

.songs-in {
  animation: songs-in 0.7s var(--ease-out-quint) both;

  + .songs-in {
    animation-delay: 60ms;
  }

  + .songs-in + .songs-in {
    animation-delay: 120ms;
  }
}

@keyframes songs-in {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
}

.songs-note {
  position: absolute;
  z-index: 2;
  left: 50%;
  bottom: 118px;
  width: min(30ch, calc(100% - var(--space-outer) * 2));
  margin-left: max(-15ch, calc(var(--svw) * -50 + var(--space-outer)));
  font-size: var(--font-size-lg);
  font-weight: 700;
  line-height: var(--line-height-copy);
  text-align: center;
  text-wrap: balance;
  pointer-events: none;

  @include mixins.landscape {
    bottom: 52px;

    @media (max-height: 560px) {
      display: none;
    }
  }

  @media (orientation: portrait) {
    &-aside {
      display: none;
    }
  }
}

.songs-hint {
  position: absolute;
  z-index: 2;
  left: var(--space-outer);
  right: var(--space-outer);
  bottom: 78px;
  color: var(--color-text-300);
  font-size: var(--font-size-sm);
  text-align: center;
  pointer-events: none;

  @include mixins.landscape {
    /* Under the note, clear of the row on one side and the player on the other. */
    left: calc(var(--svw) * 25);
    right: calc(var(--svw) * 25);
    bottom: var(--space-md);

    @media (max-height: 560px) {
      display: none;
    }
  }

  @media (orientation: portrait) {
    &-aside {
      display: none;
    }
  }
}

/* The player over the buttons: in the corner the row leaves free, and across the
   foot of a phone. */
.songs-side {
  position: absolute;
  z-index: 3;
  left: 0;
  right: 0;
  bottom: var(--space-md);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-sm);
  pointer-events: none;

  > * {
    pointer-events: auto;
  }

  @include mixins.landscape {
    left: auto;
    right: var(--space-outer);
    align-items: flex-end;
  }
}

.songs-player {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  width: min(400px, calc(var(--svw) * 100 - var(--space-outer) * 2));
  padding: var(--space-xs) var(--space-md) var(--space-xs) var(--space-xs);
  border-radius: 100px;
  background-color: var(--color-grayscale-400);

  &-song {
    flex: 1;
    min-width: 0;
  }

  p {
    overflow: hidden;
    font-size: var(--font-size-sm);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &-clock {
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* The slider is the browser's own and unseen; what is seen is the line under it. */
  &-line {
    position: relative;
    height: 16px;

    &::before,
    i {
      content: "";
      position: absolute;
      inset: 6px 0;
      border-radius: 2px;
      background-color: var(--color-background-400);
    }

    i {
      background-color: var(--color-text-400);
      transform-origin: left center;
    }

    input {
      position: absolute;
      inset: -8px 0;
      width: 100%;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }

    &:has(input:focus-visible) {
      outline: var(--stroke-md) solid var(--color-text-400);
      outline-offset: 2px;
    }
  }
}

.songs-controls {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.songs-count {
  min-width: 7ch;
  font-size: var(--font-size-sm);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.songs-back {
  transform: scaleX(-1);
}

/* The header's round button, in the header's own seat, as on the CV. */
.songs-close {
  position: absolute;
  z-index: 3;
  top: calc((var(--height-header) - 44px) / 2);
  right: var(--space-outer);
  rotate: 45deg;
}

.songs-close,
.songs-side button {
  cursor: pointer;

  &:focus-visible {
    outline: var(--stroke-md) solid var(--color-text-400);
    outline-offset: 2px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .songs-in,
  .songs-disc-spin {
    animation: none;
  }

  .songs-disc-tilt,
  .songs-disc-play {
    transition: none;
  }
}
</style>
