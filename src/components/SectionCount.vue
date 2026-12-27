<script setup lang="ts">
import { computed, ref } from "vue";
import ArrowRightLong from "./icons/ArrowRightLong.vue";
import { useHeaderTheme } from "../composables/useHeaderTheme";
import { lenis } from "../composables/useScroll";
import { t } from "../i18n/utils/translate";

/**
 * "02 / 05": which of home's five sections is on screen, and a press goes on.
 * The first screen has none: it comes in from the second section on.
 * On a phone, where the menu is hidden, it is the only thing that says either.
 * Each name is a text key, and the id of its section (home is the top).
 */
const sections = ["home", "about", "experience", "projects", "contact"] as const;
const current = ref(1);
const shown = ref(false);

const { isDarkTheme } = useHeaderTheme({
  // The menu's own lines (HeaderHome.vue): About when the stage turns dark, the
  // rest at mid-screen. Counted, not matched, so the footer still reads 05.
  onUpdate: (_about, _box, pastHero) => {
    const reached = (id: string) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < innerHeight / 2;
    shown.value = pastHero;
    // Over the hero it keeps its number, so it never reads 01 while it leaves.
    if (pastHero) current.value = 1 + sections.slice(2).filter(reached).length;
  },
});

// The next section, and from the last one back to the top.
const next = computed(() => (current.value + 1) % sections.length);

const go = () => {
  lenis.value?.scrollTo(next.value === 0 ? 0 : `#${sections[next.value]}`);
  // It is gone at the top, so focus goes there with the page, as with the logo.
  if (next.value === 0) document.querySelector<HTMLElement>(".hero-title")?.focus({ preventScroll: true });
};

const two = (n: number) => String(n).padStart(2, "0");
</script>

<template>
  <button
    type="button"
    class="section-count children-unclickable"
    :class="{ 'section-count-dark': isDarkTheme, 'section-count-shown': shown }"
    @click="go"
    data-scene-blocker
    data-cursor="circle-white"
    data-sound="click"
    data-hoversound="hover"
  >
    <span>{{ two(current + 1) }} / {{ two(sections.length) }}</span>
    <span class="visually-hidden">{{ next === 0 ? t("back-to-top") : t("go-to-section", { name: t(sections[next]!) }) }}</span>
    <ArrowRightLong class="section-count-icon" :class="{ 'section-count-icon-up': next < current }" />
  </button>
</template>

<style scoped lang="scss">
/* The menu's pill, in small. */
.section-count {
  @include mixins.tap-area;
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  height: 34px;
  padding: 0 var(--space-sm);
  border: 0;
  border-radius: 100px;
  background-color: var(--color-beige-500);
  color: var(--color-text-400);
  --icon-color: currentColor;
  --stroke-lg: 3px;
  font-size: var(--font-size-sm);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  cursor: pointer;
  /* Out of the logo's side, a moment after it (the stage changes in that same frame and
     would swallow the start), and back quicker than it came. */
  visibility: hidden;
  opacity: 0;
  transform: translateX(-12px);
  transition:
    opacity 0.15s ease-out,
    transform 0.15s ease-out,
    visibility 0s 0.15s;

  &-shown {
    visibility: visible;
    opacity: 1;
    transform: none;
    transition:
      opacity 0.6s var(--ease-out-quint) 0.1s,
      transform 0.6s var(--ease-out-quint) 0.1s,
      color 0.1s ease-in-out,
      background-color 0.1s ease-in-out;
  }

  @media (prefers-reduced-motion: reduce) {
    transform: none;
  }

  &-dark {
    background-color: var(--color-dark-blue-500);
    color: var(--color-white-400);
  }

  &-icon {
    width: var(--icon-size-xs);
    transform: rotate(90deg);
    transition: transform 0.3s var(--ease-smooth);

    &-up {
      transform: rotate(-90deg);
    }
  }

  @include mixins.hover {
    &:hover {
      background-color: var(--color-text-400);
      color: var(--color-white-400);
    }

    &-dark:hover {
      background-color: var(--color-dark-blue-600);
    }
  }
}
</style>
