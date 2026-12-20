<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from "vue";
import { t } from "../../../i18n/utils/translate";
import { cvFile, cvHeader, cvPages } from "../../../content/cv";
import { ACTIONS_H, SPINE, layoutFor, pageWidthFor, pose, restState, stageHeight, step } from "../folder";
import ArrowRightLong from "../../../components/icons/ArrowRightLong.vue";
import CvPage from "./CvPage.vue";

/**
 * ─── THE FOLDER THE CV COMES IN ───────────────────────────────────────────
 *
 * A frosted plastic folder on the hologram's blue table. It arrives shut, so
 * its cover is seen, and opens by itself: the binder clip comes off, the cover
 * swings round its spine until it lands and the CV slides out. Where there is
 * room the open folder is the double page; where there is not, one page comes
 * out and there is a button for the other (`../folder.ts` decides, and has the
 * maths).
 *
 * While it is shut it turns toward the pointer, a sheen crosses the plastic and
 * the clips catch the light. Open, it lies still: it is there to be read.
 *
 * The frame loop writes styles straight to the elements and stops itself when
 * everything is at rest; Vue only renders the layout and which page is up.
 */

/** Long enough to take in the cover, short enough not to be waited for. */
const OPENS_AFTER = 650;

const uid = useId().replace(/\W/g, "");
const open = ref(false);
/** The page that is up in the single view. */
const page = ref(0);

const rootRef = ref<HTMLElement | null>(null);
const shellRef = ref<HTMLElement | null>(null);
const coverRef = ref<HTMLElement | null>(null);
const faceRef = ref<HTMLElement | null>(null);
const binderRef = ref<SVGSVGElement | null>(null);
const steelRef = ref<SVGLinearGradientElement | null>(null);
const lightRef = ref<SVGFEDistantLightElement | null>(null);
const glossRef = ref<SVGRectElement | null>(null);
const pageRefs: (HTMLElement | null)[] = [];

/** The screen, and the two pages as tall as their text makes them. */
const size = reactive({ W: 0, H: 0, heights: cvPages.map(() => 0) });
const layout = computed(() =>
  size.W && size.heights.every(Boolean) ? layoutFor(size.W, size.H, size.heights) : null,
);

const motion = restState(false);
/** Where the pointer is (m), where the folder has turned to (t) and how fast (v), all -1..1. */
const tilt = { mx: 0, my: 0, tx: 0, ty: 0, vx: 0, vy: 0 };
/** How far each page was scrolled when the visitor turned it: it leaves from there. */
const held = cvPages.map(() => 0);
let frame = 0;
let last = 0;

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

const paint = (atRest: boolean) => {
  const L = layout.value;
  const shell = shellRef.value;
  const cover = coverRef.value;
  if (!L || !shell || !cover) return;

  const P = pose(L, motion);
  const { tx, ty } = tilt;
  const cx = L.W / 2;
  const cy = L.H / 2;
  const turn = 10 * (1 - P.angle / 180);
  /**
   * On the move the pages are layers the compositor only shifts about; without
   * that every step of the zoom set all the type again, and the folder landed
   * with a 156 ms hitch. Open and at rest they are ordinary content on whole
   * pixels, so the type is sharp.
   */
  const settled = atRest && open.value;
  shell.toggleAttribute("data-moving", !settled);
  shell.style.transform = !settled
    ? `translate(${cx}px,${cy}px) rotateX(${(-ty * turn).toFixed(3)}deg) rotateY(${(tx * turn).toFixed(3)}deg) translate(${(P.bx - cx).toFixed(2)}px,${(P.by - cy).toFixed(2)}px) scale(${P.zoom.toFixed(4)})`
    : `translate(${Math.round(P.bx)}px,${Math.round(P.by)}px)`;
  shell.style.setProperty("--light-x", `${(50 + tx * 40).toFixed(1)}%`);
  shell.style.setProperty("--light-y", `${(38 + ty * 34).toFixed(1)}%`);
  shell.style.setProperty("--flash", P.flash.toFixed(3));
  cover.style.transform = `translateX(${P.fold.toFixed(2)}px) rotateY(${(-P.angle).toFixed(2)}deg)`;
  if (faceRef.value) faceRef.value.style.opacity = P.front ? "1" : "0";

  P.pages.forEach((q, i) => {
    const el = pageRefs[i];
    if (!el) return;
    el.style.transform = `translate(${(q.x - L.pw / 2).toFixed(1)}px,${(q.y - held[i]!).toFixed(1)}px) rotate(${q.r.toFixed(3)}deg) scale(${q.k.toFixed(4)})`;
    // the first page lies on top, and both come out from under the cover once it is past upright
    el.style.zIndex = String((P.front ? 1 : 6) + (i === 0 ? 1 : 0));
    el.style.clipPath = q.cut ? `inset(-60px -60px ${q.cut.toFixed(1)}px)` : "";
  });

  if (binderRef.value) {
    binderRef.value.style.transform = `translate(${P.clip.x.toFixed(2)}px,${P.clip.y.toFixed(2)}px) rotate(${P.clip.r.toFixed(2)}deg)`;
  }
  // the metal follows the light
  steelRef.value?.setAttribute("gradientTransform", `rotate(${(18 + tx * 50 + ty * 24).toFixed(1)} .5 .5)`);
  lightRef.value?.setAttribute("azimuth", (235 + tx * 70).toFixed(1));
  glossRef.value?.setAttribute("x", (86 + tx * 9).toFixed(1));
};

/** The tilt rides on a spring too, so the folder has some weight when the pointer moves. */
const stepTilt = (ms: number) => {
  let left = ms / 1000;
  while (left > 1e-6) {
    const h = Math.min(left, 0.008);
    left -= h;
    tilt.vx += ((tilt.mx - tilt.tx) * 70 - tilt.vx * 11.5) * h;
    tilt.tx += tilt.vx * h;
    tilt.vy += ((tilt.my - tilt.ty) * 70 - tilt.vy * 11.5) * h;
    tilt.ty += tilt.vy * h;
  }
  return (
    Math.max(Math.abs(tilt.mx - tilt.tx), Math.abs(tilt.my - tilt.ty)) < 0.002 &&
    Math.max(Math.abs(tilt.vx), Math.abs(tilt.vy)) < 0.01
  );
};

const tick = () => {
  const now = performance.now();
  const ms = last ? Math.min(100, now - last) : 16;
  last = now;

  let still = true;
  if (reduced.matches) Object.assign(motion, restState(open.value, page.value));
  else {
    const landed = step(motion, open.value, page.value, ms);
    still = stepTilt(ms) && landed;
  }
  paint(still);
  frame = still ? 0 : requestAnimationFrame(tick);
};

const wake = () => {
  if (frame) return;
  last = 0;
  frame = requestAnimationFrame(tick);
};

let timer: ReturnType<typeof setTimeout> | undefined;

const openUp = () => {
  clearTimeout(timer);
  if (open.value) return;
  open.value = true;
  tilt.mx = tilt.my = 0;
  wake();
};

/** The dialog's scroller: on it the pages scroll, and to it the buttons stay fixed. */
const scroller = () => rootRef.value?.closest<HTMLElement>(".cv-wrapper") ?? null;

const turnTo = (next: number) => {
  if (!open.value || layout.value?.double || next === page.value || !cvPages[next]) return;
  const box = scroller();
  // the new page starts at its top, and the old one leaves from where it was being read
  held[page.value] = box?.scrollTop ?? 0;
  held[next] = 0;
  if (box) box.scrollTop = 0;
  page.value = next;
  wake();
};

const handlePointerMove = (event: PointerEvent) => {
  if (open.value || event.pointerType !== "mouse" || reduced.matches) return;
  tilt.mx = Math.max(-1, Math.min(1, (event.clientX / size.W) * 2 - 1));
  tilt.my = Math.max(-1, Math.min(1, (event.clientY / size.H) * 2 - 1));
  wake();
};

let observer: ResizeObserver | null = null;

/** `offsetWidth`, scrollbar included: a page that just starts to scroll must not change its own layout. */
const measure = () => {
  const box = scroller();
  if (box) {
    size.W = box.offsetWidth;
    size.H = box.offsetHeight;
  }
  size.heights = pageRefs.map((el) => el?.offsetHeight ?? 0);
};

onMounted(() => {
  observer = new ResizeObserver(measure);
  const box = scroller();
  if (box) observer.observe(box);
  for (const el of pageRefs) if (el) observer.observe(el);
  measure();

  if (reduced.matches) openUp();
  else timer = setTimeout(openUp, OPENS_AFTER);
});

// after the DOM has the new sizes, so a resize never shows one frame of the old pose
watch(layout, () => paint(!frame), { flush: "post" });

onBeforeUnmount(() => {
  clearTimeout(timer);
  observer?.disconnect();
  cancelAnimationFrame(frame);
});

const px = (value: number) => `${value.toFixed(2)}px`;

const sizes = computed(() => {
  const L = layout.value;
  // lettering is sized for the shut folder as it is seen, from as far back as the camera then is
  const seen = L ? L.fw * L.shut : 0;
  const type = (min: number, share: number, max: number) =>
    px(Math.max(min, Math.min(max, seen * share)) / (L?.shut ?? 1));
  return {
    "--cover-title": type(13, 0.05, 26),
    "--cover-small": type(8, 0.026, 13),
    "--page-width": px(pageWidthFor(size.W)),
    height: L ? px(stageHeight(L, page.value)) : "100%",
  };
});

defineExpose({ turnBy: (by: number) => turnTo(page.value + by) });
</script>

<template>
  <div
    ref="rootRef"
    class="cv-folder"
    :class="{ 'cv-folder-phone': layout && layout.pw < 600 }"
    :style="sizes"
    @pointermove="handlePointerMove"
  >
    <div class="cv-folder-table" aria-hidden="true"></div>

    <div
      class="cv-folder-rig"
      :style="{ perspectiveOrigin: `50% ${size.H / 2}px`, visibility: layout ? 'visible' : 'hidden' }"
    >
      <!-- It opens by itself; a click only hurries it. -->
      <div
        ref="shellRef"
        class="cv-folder-shell"
        :style="{ width: px(layout?.fw ?? 0), height: px(layout?.fh ?? 0) }"
        @click="openUp"
      >
        <div class="cv-folder-back" aria-hidden="true"></div>

        <div class="cv-pages">
          <section
            v-for="(_, i) in cvPages"
            :key="i"
            :ref="(el) => (pageRefs[i] = el as HTMLElement | null)"
            class="cv-page"
            :aria-label="t('cv-page-n-of-m', { n: String(i + 1), m: String(cvPages.length) })"
            :inert="!open || (!layout?.double && page !== i)"
          >
            <CvPage :page="i" />
          </section>
        </div>

        <template v-if="layout">
          <div ref="coverRef" class="cv-folder-cover" :style="{ left: `${SPINE * 100}%` }">
            <div class="cv-folder-sheen" aria-hidden="true"></div>
            <div ref="faceRef" class="cv-folder-face">
              <div class="cv-folder-head">
                <h1 id="cv-title" class="cv-folder-title">{{ t("curriculum-vitae") }}</h1>
                <p>{{ cvHeader.name }}</p>
                <p>{{ cvHeader.role }}</p>
              </div>
              <div class="cv-folder-foot">
                <p>{{ cvHeader.address }}</p>
                <svg class="cv-folder-mark" viewBox="0 0 124 70" aria-hidden="true">
                  <defs>
                    <linearGradient :id="`${uid}-chrome`" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stop-color="#ffffff" />
                      <stop offset=".42" stop-color="#81bdd8" />
                      <stop offset=".56" stop-color="#e1f5ff" />
                      <stop offset="1" stop-color="#34bfff" />
                    </linearGradient>
                    <filter
                      :id="`${uid}-liquid`"
                      x="-8%"
                      y="-30%"
                      width="116%"
                      height="160%"
                      color-interpolation-filters="sRGB"
                    >
                      <feTurbulence type="fractalNoise" baseFrequency="0.016 0.03" numOctaves="2" seed="4" result="n" />
                      <feDisplacementMap
                        in="SourceGraphic"
                        in2="n"
                        scale="14"
                        xChannelSelector="R"
                        yChannelSelector="G"
                        result="d"
                      />
                      <feGaussianBlur in="d" stdDeviation="1.5" result="b" />
                      <feColorMatrix
                        in="b"
                        type="matrix"
                        values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -6"
                        result="goo"
                      />
                      <feGaussianBlur in="goo" stdDeviation="1.6" result="h" />
                      <feSpecularLighting
                        in="h"
                        surfaceScale="4"
                        specularConstant="1.25"
                        specularExponent="18"
                        lighting-color="#ffffff"
                        result="s"
                      >
                        <feDistantLight ref="lightRef" azimuth="235" elevation="44" />
                      </feSpecularLighting>
                      <feComposite in="s" in2="goo" operator="in" result="sp" />
                      <feComposite in="goo" in2="sp" operator="arithmetic" k1="0" k2="0.78" k3="0.7" k4="0" />
                    </filter>
                  </defs>
                  <text
                    x="62"
                    y="60"
                    text-anchor="middle"
                    font-size="76"
                    font-weight="900"
                    fill="none"
                    :stroke="`url(#${uid}-chrome)`"
                    stroke-width="5"
                    stroke-linejoin="round"
                    :filter="`url(#${uid}-liquid)`"
                  >
                    CV
                  </text>
                </svg>
              </div>
              <svg
                class="cv-folder-paperclip"
                viewBox="0 0 24 94"
                :style="{ height: px(layout.fh * 0.17), top: px(layout.fh * -0.022) }"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    ref="steelRef"
                    :id="`${uid}-steel`"
                    x1="0"
                    y1="0"
                    x2="1"
                    y2="0"
                    gradientTransform="rotate(18 .5 .5)"
                  >
                    <stop offset="0" stop-color="#81bdd8" />
                    <stop offset=".3" stop-color="#ffffff" />
                    <stop offset=".5" stop-color="#5f8fb5" />
                    <stop offset=".72" stop-color="#e1f5ff" />
                    <stop offset="1" stop-color="#4c7aa6" />
                  </linearGradient>
                </defs>
                <path
                  d="M9 26V72a4.5 4.5 0 0 0 9 0V12a8 8 0 0 0-16 0V80a10 10 0 0 0 20 0V30"
                  fill="none"
                  :stroke="`url(#${uid}-steel)`"
                  stroke-width="2.1"
                  stroke-linecap="round"
                />
              </svg>
            </div>
          </div>

          <div class="cv-folder-spine" :style="{ width: `${SPINE * 100}%` }" aria-hidden="true"></div>

          <svg
            ref="binderRef"
            class="cv-folder-binder"
            viewBox="0 0 120 64"
            :style="{
              width: px(layout.clipW),
              left: px(layout.fw - layout.clipW * (104 / 120)),
              top: px(layout.fh * 0.415 - layout.clipW * (32 / 120)),
            }"
            aria-hidden="true"
          >
            <defs>
              <linearGradient :id="`${uid}-wire`" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#ffffff" />
                <stop offset=".5" stop-color="#7aa3c4" />
                <stop offset="1" stop-color="#e1f5ff" />
              </linearGradient>
              <linearGradient :id="`${uid}-binder`" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#ffa441" />
                <stop offset=".35" stop-color="#ff8400" />
                <stop offset="1" stop-color="#d96c00" />
              </linearGradient>
              <linearGradient :id="`${uid}-gloss`" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#ffffff" stop-opacity="0" />
                <stop offset=".5" stop-color="#ffffff" stop-opacity=".5" />
                <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
              </linearGradient>
              <clipPath :id="`${uid}-body`">
                <path d="M76 5h30a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H76z" />
              </clipPath>
            </defs>
            <path
              d="M80 15C60 19 46 27 31 23.5a9 9 0 1 0 0 17C46 37 60 45 80 49"
              fill="none"
              :stroke="`url(#${uid}-wire)`"
              stroke-width="2.6"
              stroke-linecap="round"
            />
            <path d="M76 5h30a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H76z" :fill="`url(#${uid}-binder)`" />
            <g :clip-path="`url(#${uid}-body)`">
              <rect ref="glossRef" x="86" y="5" width="9" height="54" :fill="`url(#${uid}-gloss)`" />
            </g>
            <path d="M76 5v54" stroke="#a85300" stroke-width="1.4" />
          </svg>
        </template>
      </div>
    </div>

    <div class="cv-folder-actions" :style="{ height: `${ACTIONS_H}px` }">
      <template v-if="layout && !layout.double">
        <p class="cv-folder-count" aria-live="polite">
          <span class="visually-hidden">{{
            t("cv-page-n-of-m", { n: String(page + 1), m: String(cvPages.length) })
          }}</span>
          <span aria-hidden="true">{{ page + 1 }}/{{ cvPages.length }}</span>
        </p>
        <button
          type="button"
          class="cv-folder-action"
          data-sound="click"
          data-hoversound="hover"
          @click="turnTo(page === 0 ? 1 : 0)"
        >
          <ArrowRightLong class="cv-folder-arrow" :class="{ 'cv-folder-arrow-back': page > 0 }" />
          {{ page === 0 ? t("next-page") : t("previous-page") }}
        </button>
      </template>
      <a
        class="cv-folder-action cv-folder-action-ghost"
        :href="cvFile"
        target="_blank"
        rel="noopener noreferrer"
        data-sound="click"
        data-hoversound="hover"
        :aria-label="t('open-the-pdf')"
      >
        <!-- beside the page buttons on a phone there is room for the word and no more -->
        {{ layout && layout.pw < 600 ? "PDF" : t("open-the-pdf") }}
      </a>
    </div>
  </div>
</template>

<style scoped lang="scss">
.cv-folder {
  --tint: var(--color-cyan-400);
  --ice: var(--color-text-cyan-400);
  --deep: #001a5a;

  position: relative;
  min-height: 100%;
  overflow: hidden;
  color: var(--ice);
  isolation: isolate;
}

/* The hologram room's floor seen from straight above: the same glow from
   below, the same grid with a dot on every crossing. */
.cv-folder-table {
  position: fixed;
  inset: 0;
  background:
    radial-gradient(52% 46% at 50% 47%, color-mix(in srgb, var(--tint) 16%, transparent), transparent 72%),
    radial-gradient(90% 62% at 50% 108%, color-mix(in srgb, var(--color-cyan-500) 85%, transparent), transparent 72%),
    radial-gradient(120% 110% at 50% 40%, var(--color-dark-blue-400) 30%, #00103c 100%);

  &::after {
    content: "";
    position: absolute;
    inset: 0;
    background:
      radial-gradient(circle, color-mix(in srgb, var(--tint) 70%, transparent) 1.2px, transparent 1.8px),
      linear-gradient(color-mix(in srgb, var(--tint) 16%, transparent) 1px, transparent 1px),
      linear-gradient(90deg, color-mix(in srgb, var(--tint) 16%, transparent) 1px, transparent 1px);
    background-size: 96px 96px;
    background-position:
      calc(50% + 48px) 48.5px,
      50% 0.5px,
      calc(50% + 0.5px) 0;
    mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.25), #000 85%);
  }
}

.cv-folder-rig {
  position: absolute;
  inset: 0;
  perspective: 1900px;
  animation: cv-folder-arrive 0.7s var(--transition-route-ease) backwards;
}

@keyframes cv-folder-arrive {
  from {
    transform: translateY(28px);
  }
}

.cv-folder-shell {
  --light-x: 50%;
  --light-y: 38%;
  --flash: 0;

  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
  perspective: 2600px;

  &[data-moving],
  &[data-moving] .cv-page,
  &[data-moving] .cv-folder-cover {
    will-change: transform;
  }
}

/* ── the plastic ───────────────────────────────────────────────────────── */
.cv-folder-back {
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: 3px var(--radius-md) var(--radius-md) 3px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--tint) 46%, var(--deep)),
    #00308a 34%,
    #00246e 70%,
    color-mix(in srgb, var(--tint) 52%, var(--deep))
  );
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, var(--tint) 60%, transparent),
    0 40px 80px -30px rgba(0, 8, 36, 0.85);
}

.cv-folder-cover {
  position: absolute;
  z-index: 3;
  top: 0;
  bottom: 0;
  right: 0;
  transform-origin: 0 50%;
  border-radius: 2px var(--radius-md) var(--radius-md) 2px;
  background:
    linear-gradient(
      90deg,
      color-mix(in srgb, var(--tint) 30%, transparent),
      transparent 9%,
      transparent 93%,
      color-mix(in srgb, var(--tint) 26%, transparent)
    ),
    linear-gradient(
      180deg,
      color-mix(in srgb, var(--tint) 50%, rgba(0, 53, 133, 0.5)),
      rgba(0, 53, 133, 0.92) 18%,
      rgba(0, 30, 98, 0.96) 56%,
      rgba(0, 50, 126, 0.92) 80%,
      color-mix(in srgb, var(--tint) 60%, rgba(0, 53, 133, 0.7))
    );
  backdrop-filter: blur(7px) saturate(1.15);
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, var(--tint) 75%, transparent),
    inset 0 0 46px color-mix(in srgb, var(--tint) 20%, transparent);

  /* the frosting */
  &::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 0'/></filter><rect width='160' height='160' filter='url(%23n)'/></svg>");
    opacity: 0.11;
    mix-blend-mode: overlay;
    pointer-events: none;
  }
}

.cv-folder-sheen {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background:
    linear-gradient(100deg, transparent 22%, rgba(225, 245, 255, var(--flash)) 50%, transparent 78%),
    radial-gradient(
      60% 46% at var(--light-x) var(--light-y),
      rgba(160, 222, 255, 0.28),
      rgba(160, 222, 255, 0.06) 46%,
      transparent 70%
    );
}

.cv-folder-spine {
  position: absolute;
  z-index: 4;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: 3px 0 0 3px;
  pointer-events: none;
  background: linear-gradient(
    90deg,
    rgba(240, 250, 255, 0.92),
    rgba(150, 215, 250, 0.62) 30%,
    rgba(225, 245, 255, 0.74) 34%,
    rgba(110, 200, 250, 0.5) 63%,
    rgba(215, 241, 255, 0.6) 67%,
    rgba(52, 191, 255, 0.36)
  );
  box-shadow:
    inset 1px 0 0 rgba(250, 254, 255, 0.8),
    -10px 0 26px -12px rgba(52, 191, 255, 0.5);
}

/* ── what is printed on it ─────────────────────────────────────────────── */
.cv-folder-face {
  position: absolute;
  inset: 0;
}

.cv-folder-head {
  position: absolute;
  left: 13.5%;
  right: 8%;
  top: 30.5%;
  display: grid;
  row-gap: 0.9em;
  text-transform: uppercase;
  font-size: var(--cover-small);
  letter-spacing: 0.22em;
  line-height: 1;
  color: var(--ice);
}

.cv-folder-title {
  margin-bottom: 0.3em;
  font-size: var(--cover-title);
  font-weight: 700;
  letter-spacing: 0.1em;
  line-height: 1;
  color: #ffffff;
}

.cv-folder-foot {
  position: absolute;
  left: 13.5%;
  right: 8%;
  bottom: 4.2%;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 6%;
  text-transform: uppercase;
  font-size: var(--cover-small);
  letter-spacing: 0.08em;
  line-height: 1.3;
  color: var(--ice);
}

.cv-folder-mark {
  flex: 0 0 40%;
  min-width: 0;
  overflow: visible;
  font-family: "Urbanist", system-ui, sans-serif;
}

/* ── the metal ─────────────────────────────────────────────────────────── */
.cv-folder-paperclip {
  position: absolute;
  left: 5.6%;
  width: auto;
  overflow: visible;
  pointer-events: none;
  filter: drop-shadow(0 2px 2px rgba(0, 8, 36, 0.45));
}

.cv-folder-binder {
  position: absolute;
  z-index: 9;
  max-inline-size: none;
  overflow: visible;
  pointer-events: none;
  transform-origin: 80% 50%;
  filter: drop-shadow(0 6px 8px rgba(0, 8, 36, 0.5));
}

/* ── the pages: paper-coloured on purpose, the one surface here that is not
      HUD ──────────────────────────────────────────────────────────────── */
/* Both in the one cell, so the shorter page is as tall as the longer: two sheets
   of the same paper. On a phone each is as long as its text. (No z-index here:
   the pages take their place between the back and the cover themselves.) */
.cv-pages {
  position: absolute;
  left: 0;
  top: 0;
  display: grid;
  width: var(--page-width);

  .cv-folder-phone & {
    align-items: start;
  }
}

.cv-page {
  position: relative;
  z-index: 1;
  grid-area: 1 / 1;
  display: grid;
  container-type: inline-size;
  transform-origin: 50% 0;
  border-radius: 4px;
  box-shadow:
    0 0 0 1px rgba(0, 36, 116, 0.16),
    0 10px 30px -10px rgba(0, 8, 36, 0.6);
  cursor: auto;
}

/* ── the buttons ───────────────────────────────────────────────────────── */
.cv-folder-actions {
  position: fixed;
  z-index: 1;
  left: 0;
  right: 0;
  bottom: 10px;
  display: flex;
  justify-content: center;
  gap: var(--space-xs);
  /* only the buttons: the page scrolls under the gaps between them */
  pointer-events: none;

  > * {
    pointer-events: auto;
  }
}

.cv-folder-count {
  display: flex;
  align-items: center;
  padding: 0 var(--space-sm);
  border-radius: var(--radius-sm);
  background: var(--color-dark-blue-400);
  font-size: var(--font-size-sm);
}

.cv-folder-arrow {
  width: 18px;
  --icon-color: currentColor;

  &-back {
    transform: rotate(180deg);
  }
}

.cv-folder-action {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: 0 var(--space-md);
  border-radius: var(--radius-sm);
  border: var(--stroke-sm) solid var(--color-cyan-400);
  background: var(--color-cyan-400);
  color: #041020;
  font-family: inherit;
  font-size: var(--font-size-xs);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.18s ease-in-out,
    color 0.18s ease-in-out;

  @include mixins.mq("sm") {
    font-size: var(--font-size-sm);
  }

  &-ghost {
    background: var(--color-dark-blue-400);
    color: var(--ice);
  }

  &:focus-visible {
    outline: 2px solid #ffffff;
    outline-offset: 2px;
  }

  @include mixins.hover {
    &:hover {
      background: var(--ice);
      border-color: var(--ice);
      color: #041020;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .cv-folder-rig {
    animation: none;
  }
}
</style>
