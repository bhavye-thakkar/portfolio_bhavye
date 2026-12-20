<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from "vue";
import { t } from "../../../i18n/utils/translate";
import { cvFile, cvHeader, cvPages, cvSections } from "../../../content/cv";
import { ACTIONS_H, BLANKS, SPINE, layoutFor, pose, restState, step } from "../folder";
import CvEntry from "./CvEntry.vue";

import type { Layout } from "../folder";

/**
 * ─── THE FOLDER THE CV COMES IN ───────────────────────────────────────────
 *
 * A frosted plastic folder on the hologram's blue table. It turns toward the
 * pointer, a sheen crosses the plastic and the clips catch the light; hovering
 * lifts the pages inside. Opening it pulls the binder clip off, swings the
 * cover round its spine until it lands and slides the pages out over the
 * table. Closing puts it all back.
 *
 * The motion is the "Frosted Folder Lookbook" by kedhareswer on 21st.dev,
 * ported from React (`../folder.ts` is its maths, untouched). The look is this
 * site's: its cyan and dark blues, ProFont, the CV's own paper, and the
 * accent orange on the one thing you pull.
 *
 * The frame loop writes styles straight to the elements and stops itself when
 * everything is at rest; Vue only renders the layout and the open flag.
 */
const emit = defineEmits<{ read: [page: number] }>();

const PAGES = cvPages.length;

const uid = useId().replace(/\W/g, "");
const open = ref(false);
const layout = shallowRef<Layout | null>(null);

const rootRef = ref<HTMLElement | null>(null);
const shellRef = ref<HTMLElement | null>(null);
const coverRef = ref<HTMLElement | null>(null);
const faceRef = ref<HTMLElement | null>(null);
const binderRef = ref<SVGSVGElement | null>(null);
const steelRef = ref<SVGLinearGradientElement | null>(null);
const lightRef = ref<SVGFEDistantLightElement | null>(null);
const glossRef = ref<SVGRectElement | null>(null);
const pageRefs: (HTMLButtonElement | null)[] = [];

let motion = restState(PAGES, false);
/** Where the pointer is (m), where the folder has turned to (t) and how fast (v), all -1..1. */
const tilt = { mx: 0, my: 0, tx: 0, ty: 0, vx: 0, vy: 0 };
const lift = { to: 0, value: 0, v: 0 };
let frame = 0;
let last = 0;

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

const paint = () => {
  const L = layout.value;
  const shell = shellRef.value;
  const cover = coverRef.value;
  if (!L || !shell || !cover) return;

  const P = pose(L, motion, lift.value);
  const { tx, ty } = tilt;
  const turn = 10 - 7.5 * (P.angle / 180);

  shell.style.transformOrigin = `${(L.W / 2 - P.bx).toFixed(1)}px ${(L.cy - P.by).toFixed(1)}px`;
  shell.style.transform = `translate3d(${P.bx.toFixed(2)}px,${P.by.toFixed(2)}px,0) rotateX(${(-ty * turn).toFixed(3)}deg) rotateY(${(tx * turn).toFixed(3)}deg)`;
  shell.style.setProperty("--light-x", `${(50 + tx * 40).toFixed(1)}%`);
  shell.style.setProperty("--light-y", `${(38 + ty * 34).toFixed(1)}%`);
  shell.style.setProperty("--flash", P.flash.toFixed(3));
  cover.style.transform = `rotateY(${(-P.angle).toFixed(2)}deg)`;
  if (faceRef.value) faceRef.value.style.opacity = P.front ? "1" : "0";

  P.prints.forEach((q, i) => {
    const el = pageRefs[i];
    if (!el) return;
    // inside the folder the pages sit deeper than the cover, so they slide a little against it as it tilts
    const deep = (1 - Math.max(0, Math.min(1, q.p))) * L.fw * 0.007 * (1 + i * 0.2);
    el.style.transform = `translate3d(${(q.x - L.pw / 2 - P.bx - tx * deep).toFixed(2)}px,${(q.y - L.ph / 2 - P.by - ty * deep).toFixed(2)}px,0) rotate(${q.r.toFixed(3)}deg)`;
    el.style.zIndex = P.front ? "2" : "6";
  });

  // the clip lies on the table, not on the folder: take the folder's own travel back out
  if (binderRef.value) {
    binderRef.value.style.transform = `translate3d(${(P.clip.x - L.jaw.x - (P.bx - L.closed.x)).toFixed(2)}px,${(P.clip.y - L.jaw.y).toFixed(2)}px,0) rotate(${P.clip.r.toFixed(2)}deg)`;
  }
  // the metal follows the light
  steelRef.value?.setAttribute("gradientTransform", `rotate(${(18 + tx * 50 + ty * 24).toFixed(1)} .5 .5)`);
  lightRef.value?.setAttribute("azimuth", (235 + tx * 70).toFixed(1));
  glossRef.value?.setAttribute("x", (86 + tx * 9).toFixed(1));
};

/** Tilt and lift ride on springs too, so the folder has some weight when the pointer moves. */
const stepPointer = (ms: number) => {
  let left = ms / 1000;
  while (left > 1e-6) {
    const h = Math.min(left, 0.008);
    left -= h;
    tilt.vx += ((tilt.mx - tilt.tx) * 70 - tilt.vx * 11.5) * h;
    tilt.tx += tilt.vx * h;
    tilt.vy += ((tilt.my - tilt.ty) * 70 - tilt.vy * 11.5) * h;
    tilt.ty += tilt.vy * h;
    lift.v += ((lift.to - lift.value) * 150 - lift.v * 14) * h;
    lift.value += lift.v * h;
  }
  return (
    Math.max(Math.abs(tilt.mx - tilt.tx), Math.abs(tilt.my - tilt.ty)) < 0.002 &&
    Math.max(Math.abs(tilt.vx), Math.abs(tilt.vy), Math.abs(lift.v)) < 0.01 &&
    Math.abs(lift.to - lift.value) < 0.003
  );
};

const tick = () => {
  const now = performance.now();
  const ms = last ? Math.min(100, now - last) : 16;
  last = now;

  let still = true;
  if (reduced.matches) {
    motion = restState(PAGES, open.value);
    Object.assign(tilt, { mx: 0, my: 0, tx: 0, ty: 0, vx: 0, vy: 0 });
    Object.assign(lift, { to: 0, value: 0, v: 0 });
  } else {
    const landed = step(motion, open.value, ms);
    still = stepPointer(ms) && landed;
  }
  paint();
  frame = still ? 0 : requestAnimationFrame(tick);
};

const wake = () => {
  if (frame) return;
  last = 0;
  frame = requestAnimationFrame(tick);
};

const toggle = (next = !open.value) => {
  if (next === open.value) return;
  open.value = next;
  if (next) lift.to = 0;
  wake();
};

const handlePointerMove = (event: PointerEvent) => {
  if (event.pointerType !== "mouse" || reduced.matches) return;
  tilt.mx = Math.max(-1, Math.min(1, (event.clientX / window.innerWidth) * 2 - 1));
  tilt.my = Math.max(-1, Math.min(1, (event.clientY / window.innerHeight) * 2 - 1));
  wake();
};

const handlePointerLeave = () => {
  tilt.mx = tilt.my = lift.to = 0;
  wake();
};

const handleHover = (event: PointerEvent, value: number) => {
  if (event.pointerType !== "mouse" || reduced.matches) return;
  lift.to = open.value ? 0 : value;
  wake();
};

let observer: ResizeObserver | null = null;

onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry!.contentRect;
    if (width > 10 && height > 10) layout.value = layoutFor(width, height, PAGES);
  });
  if (rootRef.value) observer.observe(rootRef.value);
});

// after the DOM has the new sizes, so a resize never shows one frame of the old pose
watch(layout, paint, { flush: "post" });

onBeforeUnmount(() => {
  observer?.disconnect();
  cancelAnimationFrame(frame);
});

const px = (value: number) => `${value.toFixed(2)}px`;
const clamp = (min: number, value: number, max: number) => Math.max(min, Math.min(max, value));

const sizes = computed(() => {
  const { fw, pw, compact } = layout.value ?? { fw: 0, pw: 0, compact: false };
  const margin = Math.max(6, Math.round(pw * 0.05));
  return {
    "--cover-title": px(clamp(13, fw * 0.05, 26)),
    "--cover-small": px(clamp(8, fw * 0.026, 13)),
    "--caption": px(clamp(10, pw * 0.052, 14)),
    "--margin": px(margin),
    // the page is typeset at reading size on a narrower sheet and scaled down to the print
    "--type-width": compact ? "300px" : "430px",
    "--type-scale": String((pw - margin * 2) / (compact ? 300 : 430)),
  };
});

defineExpose({
  open,
  close: () => toggle(false),
  page: (index: number) => pageRefs[index],
});
</script>

<template>
  <div
    ref="rootRef"
    class="cv-folder"
    :class="{ 'cv-folder-open': open }"
    :style="sizes"
    @pointermove="handlePointerMove"
    @pointerleave="handlePointerLeave"
  >
    <div class="cv-folder-table" aria-hidden="true"></div>

    <div v-if="layout" class="cv-folder-rig">
      <!-- Pointer convenience only: the button under the folder is the control
           a keyboard or a screen reader gets. -->
      <div
        ref="shellRef"
        class="cv-folder-shell"
        :style="{ width: px(layout.fw), height: px(layout.fh) }"
        data-sound="click"
        @click="toggle()"
        @pointerenter="handleHover($event, 1)"
        @pointerleave="handleHover($event, 0)"
      >
        <div class="cv-folder-back" aria-hidden="true"></div>
        <div v-if="!layout.compact" class="cv-folder-tab" aria-hidden="true"></div>
        <div
          v-for="(blank, i) in BLANKS"
          :key="i"
          class="cv-folder-blank"
          aria-hidden="true"
          :style="{
            left: `${(0.5 + blank.dx - blank.w / 2) * 100}%`,
            top: `${(0.5 + blank.dy - blank.h / 2) * 100}%`,
            width: `${blank.w * 100}%`,
            height: `${blank.h * 100}%`,
            transform: `rotate(${blank.r}deg)`,
          }"
        ></div>

        <!-- `inert` while the folder is shut: not focusable, and a click goes
             through to the folder, which opens. -->
        <button
          v-for="(page, i) in cvPages"
          :key="page.title"
          :ref="(el) => (pageRefs[i] = el as HTMLButtonElement | null)"
          type="button"
          class="cv-page"
          :style="{ width: px(layout.pw), height: px(layout.ph) }"
          :inert="!open"
          :aria-label="t('read-cv-page', { page: page.title })"
          data-sound="click"
          data-hoversound="hover"
          @click.stop="emit('read', i)"
        >
          <span class="cv-page-sheet" aria-hidden="true">
            <span class="cv-page-window">
              <span class="cv-page-type">
                <template
                  v-for="section in cvSections.filter((_, index) => page.sections.includes(index))"
                  :key="section.label"
                >
                  <span class="cv-page-label">{{ section.label }}</span>
                  <CvEntry v-for="entry in section.entries" :key="entry.title" :entry="entry" />
                </template>
              </span>
            </span>
            <span class="cv-page-caption">
              <span class="cv-page-title">{{ page.title }}</span>
              <span class="cv-page-number">{{ i + 1 }}/{{ PAGES }}</span>
              <span class="cv-page-detail">{{ page.detail }}</span>
            </span>
          </span>
        </button>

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
            width: px(layout.bcW),
            left: px(layout.fw - layout.bcW * (104 / 120)),
            top: px(layout.fh * 0.415 - layout.bcW * (32 / 120)),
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
      </div>
    </div>

    <div class="cv-folder-actions" :style="{ bottom: `${layout?.vp ?? 18}px`, height: `${ACTIONS_H}px` }">
      <button
        type="button"
        class="cv-folder-action"
        :aria-expanded="open"
        data-sound="click"
        data-hoversound="hover"
        @click="toggle()"
      >
        {{ open ? t("close-the-folder") : t("open-the-folder") }}
      </button>
      <a
        class="cv-folder-action cv-folder-action-ghost"
        :href="cvFile"
        target="_blank"
        rel="noopener noreferrer"
        data-sound="click"
        data-hoversound="hover"
      >
        {{ t("open-the-pdf") }}
      </a>
    </div>
  </div>
</template>

<style scoped lang="scss">
.cv-folder {
  --tint: var(--color-cyan-400);
  --ice: var(--color-text-cyan-400);
  --deep: #001a5a;

  position: fixed;
  inset: 0;
  overflow: hidden;
  background: var(--deep);
  color: var(--ice);
  isolation: isolate;
  /* nothing scrolls here, and a drag on the folder must not move the page behind it */
  touch-action: pinch-zoom;
}

/* The hologram room's floor seen from straight above: the same glow from
   below, the same grid with a dot on every crossing. */
.cv-folder-table {
  position: absolute;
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
  perspective: 2600px;
  cursor: pointer;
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

.cv-folder-tab {
  position: absolute;
  z-index: 1;
  left: 100%;
  top: 52%;
  width: 3.6%;
  height: 25%;
  margin-left: -1px;
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--tint) 62%, var(--deep)),
    color-mix(in srgb, var(--tint) 36%, var(--deep))
  );
  box-shadow: inset -1px 0 0 color-mix(in srgb, var(--tint) 70%, #fff);
}

.cv-folder-blank {
  position: absolute;
  z-index: 1;
  border-radius: 2px;
  background: linear-gradient(180deg, #eef5fa, #d8e6f0);
  box-shadow:
    0 0 0 1px rgba(0, 36, 116, 0.12),
    0 6px 16px -8px rgba(0, 8, 36, 0.5);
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

/* ── the pages ─────────────────────────────────────────────────────────── */
.cv-page {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 2;
  border: 0;
  background: none;
  color: #1c1c1c;
  text-align: left;
  outline: none;
}

.cv-page-sheet {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  padding: var(--margin);
  background: #fdfcfa;
  border-radius: 3px;
  box-shadow:
    0 0 0 1px rgba(0, 36, 116, 0.16),
    0 10px 24px -10px rgba(0, 8, 36, 0.62);
  transition:
    transform 0.38s var(--ease-out-quint),
    box-shadow 0.38s var(--ease-out-quint);
}

.cv-page-window {
  position: relative;
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
  /* the page goes on: it fades instead of being cut through a line of text */
  mask-image: linear-gradient(to bottom, #000 72%, transparent);
}

.cv-page-type {
  position: absolute;
  left: 0;
  top: 0;
  width: var(--type-width);
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  transform: scale(var(--type-scale));
  transform-origin: 0 0;
}

.cv-page-label {
  padding-bottom: var(--space-xs);
  border-bottom: 2px solid var(--color-cyan-400);
  font-size: var(--font-size-sm);
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;

  .cv-entry + & {
    margin-top: var(--space-sm);
  }
}

.cv-page-caption {
  flex: none;
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 3px var(--space-xs);
  align-items: baseline;
  margin-top: var(--margin);
  padding-top: calc(var(--margin) * 0.7);
  border-top: 1px solid rgba(28, 28, 28, 0.55);
  font-size: var(--caption);
  line-height: 1.25;
  white-space: nowrap;
}

.cv-page-title {
  font-weight: 700;
}

.cv-page-number,
.cv-page-detail {
  font-size: 0.86em;
  color: #55606b;
}

.cv-page-detail {
  grid-column: 1 / -1;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cv-folder-open .cv-page {
  @include mixins.hover {
    &:hover .cv-page-sheet {
      transform: translateY(-8px);
      box-shadow:
        0 0 0 2px var(--color-cyan-400),
        0 26px 44px -14px rgba(0, 8, 36, 0.7);
    }
  }

  &:focus-visible .cv-page-sheet {
    box-shadow:
      0 0 0 3px var(--color-cyan-400),
      0 26px 44px -14px rgba(0, 8, 36, 0.7);
  }
}

/* ── the buttons: the same two as on the bar that brought the visitor here ─ */
.cv-folder-actions {
  position: absolute;
  left: 0;
  right: 0;
  display: flex;
  justify-content: center;
  gap: var(--space-xs);
}

.cv-folder-action {
  display: inline-flex;
  align-items: center;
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
    background: rgba(0, 36, 116, 0.6);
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

  .cv-page-sheet {
    transition: none;
  }

  .cv-folder-open .cv-page:hover .cv-page-sheet {
    transform: none;
  }
}
</style>
