<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import gsap from "gsap";
import { Vector3 } from "three";
import { camera } from "../three/core/camera";
import { threeSizes } from "../three/utils/sizes";
import { sizes } from "../utils/sizes";
import Link from "./Link.vue";

import type { Box3 } from "three";

/**
 * ─── A LABEL THAT RIDES ON A THING IN THE ROOM ────────────────────────────
 *
 * "See what I'm reading right now" on the bookshelf, "See my CV" on the book on
 * the desk. Nothing said those could be clicked until the pointer happened to
 * cross them. The label keeps to the object's own box on screen: to its left in
 * landscape, above or below it in portrait, where there is no room beside it. It
 * shows only while there is a box to point at (both are empty before the scene
 * boots and once the object has scrolled away), and hovering it lights the
 * object (`hint`), so the words and the thing read as one.
 */
const props = defineProps<{
  box: () => Box3 | null;
  /** A route. Without one it is a button, and the click is the parent's. */
  to?: string;
  /** In portrait, under the object instead of over it. */
  below?: boolean;
  /** On the blue stage, in the blue stage's colours. */
  hologram?: boolean;
}>();
const emit = defineEmits<{ press: []; hint: [on: boolean] }>();
// what a parent adds (tabindex, aria) is for the control, not for the box that carries it
defineOptions({ inheritAttrs: false });

const rootRef = ref<HTMLElement | null>(null);
// A ref, not a class toggled by hand: Vue rewrites the whole class when `hologram`
// flips with the page's theme, and the label was gone for good.
const on = ref(false);
const corner = new Vector3();
let placed = "";
let width = 0;

const place = () => {
  const el = rootRef.value;
  if (!el) return;
  const box = props.box();
  let next = "";
  if (box && !box.isEmpty()) {
    // ponytail: the 8 corners projected each frame, trivial next to the render.
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      const p = camera.project(corner);
      left = Math.min(left, p.x);
      right = Math.max(right, p.x);
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
    }
    left += threeSizes.width / 2;
    right += threeSizes.width / 2;
    // not at something that is mostly past the edge of the screen
    const middle = (left + right) / 2;
    if (middle > 0 && middle < threeSizes.width) {
      if (!placed) width = (el.firstElementChild as HTMLElement).offsetWidth;
      const x = sizes.isLandscape ? left : Math.max(12, Math.min(left, threeSizes.width - width - 12));
      const y = (sizes.isLandscape ? (top + bottom) / 2 : props.below ? bottom : top) + threeSizes.height / 2;
      next = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
  }
  if (next === placed) return;
  placed = next;
  if (next) el.style.transform = next;
  on.value = !!next;
};

onMounted(() => gsap.ticker.add(place));
onBeforeUnmount(() => {
  gsap.ticker.remove(place);
  emit("hint", false);
});
</script>

<template>
  <div
    ref="rootRef"
    class="scene-label"
    :class="{ 'scene-label-on': on, 'scene-label-below': props.below, 'scene-label-hologram': props.hologram }"
  >
    <component
      :is="props.to ? Link : 'button'"
      v-bind="{ ...$attrs, ...(props.to ? { to: props.to } : { type: 'button' }) }"
      class="scene-label-chip"
      data-scene-blocker
      :data-cursor="props.hologram ? 'circle-cyan' : 'circle-black'"
      data-sound="click"
      data-hoversound="hover"
      @click="emit('press')"
      @pointerenter="emit('hint', true)"
      @pointerleave="emit('hint', false)"
    >
      <slot></slot><span class="scene-label-arrow" aria-hidden="true">→</span>
    </component>
  </div>
</template>

<style scoped lang="scss">
/* Fixed at the viewport origin; the script moves it onto the object (the canvas
   is the viewport, so its projection is viewport pixels). The chip hangs off
   that point. */
.scene-label {
  --chip: var(--color-beige-500);
  --chip-hover: var(--color-beige-600);
  --chip-line: var(--color-beige-700);
  --chip-ink: var(--color-text-400);
  --chip-arrow: var(--color-orange-400);

  position: fixed;
  top: 0;
  left: 0;
  z-index: 1;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity 0.4s var(--ease-smooth),
    visibility 0s linear 0.4s;

  &-on {
    opacity: 1;
    /* Not `visible`: that shows it even while home is hidden under another
       page, and it lay across a project's first paragraph. */
    visibility: inherit;
    transition:
      opacity 0.4s var(--ease-smooth) 0.2s,
      visibility 0s;
  }

  &-hologram {
    --chip: var(--color-dark-blue-500);
    --chip-hover: var(--color-dark-blue-600);
    --chip-line: var(--color-cyan-400);
    --chip-ink: var(--color-text-cyan-400);
    --chip-arrow: var(--color-cyan-400);
  }

  &-chip {
    position: absolute;
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    padding: var(--space-xs) var(--space-sm);
    white-space: nowrap;
    background-color: var(--chip);
    color: var(--chip-ink);
    border: var(--stroke-sm) solid var(--chip-line);
    border-radius: 999px;
    font-size: var(--font-size-sm);
    font-weight: 700;
    pointer-events: auto;
    /* Portrait: on the object's top-left corner, 10px clear above it. */
    transform: translateY(calc(-100% - 10px));
    transition: background-color 0.2s ease-in-out;

    @include mixins.landscape {
      /* Landscape: ends 16px short of the object, centred on it. */
      transform: translate(calc(-100% - 16px), -50%);
    }

    &:focus-visible {
      outline: var(--stroke-md) solid var(--chip-ink);
      outline-offset: 2px;
    }

    @include mixins.hover {
      &:hover {
        background-color: var(--chip-hover);
      }
    }
  }

  &-arrow {
    --point: 90deg;

    display: inline-block;
    color: var(--chip-arrow);
    /* Portrait: first, pointing at the object over the chip's left end.
       Landscape: last, pointing sideways at it. */
    order: -1;
    transform: rotate(var(--point));
    transition: transform 0.25s var(--ease-smooth);

    @include mixins.landscape {
      --point: 0deg;
      order: 0;
    }
  }

  &-below &-chip {
    transform: translateY(10px);

    @include mixins.landscape {
      transform: translate(calc(-100% - 16px), -50%);
    }
  }

  &-below &-arrow {
    --point: -90deg;

    @include mixins.landscape {
      --point: 0deg;
    }
  }

  @include mixins.hover {
    &-chip:hover &-arrow {
      transform: rotate(var(--point)) translateX(3px);
    }
  }
}
</style>
