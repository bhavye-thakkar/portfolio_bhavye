<script setup lang="ts">
import type { CvEntry } from "../../../content/cv";

/** One job, degree or project of the CV, set the same on a folder page and on the reading sheet. */
const props = defineProps<{ entry: CvEntry }>();
</script>

<template>
  <div class="cv-entry">
    <p class="cv-entry-title">{{ props.entry.title }}</p>
    <p v-if="props.entry.subtitle" class="cv-entry-sub">{{ props.entry.subtitle }}</p>
    <p v-if="props.entry.note" class="cv-entry-note">{{ props.entry.note }}</p>
    <ul v-if="props.entry.bullets?.length" class="cv-bullets">
      <li v-for="bullet in props.entry.bullets" :key="bullet">{{ bullet }}</li>
    </ul>
  </div>
</template>

<style scoped lang="scss">
.cv-entry {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  &-title {
    font-size: var(--font-size-sm);
    font-weight: 700;
    line-height: var(--line-height-copy);
    text-wrap: balance;
  }

  &-sub,
  &-note {
    font-size: var(--font-size-sm);
    line-height: var(--line-height-copy);
    color: #3a3a3a;
  }

  &-note {
    padding-top: var(--space-xxs);
  }
}

.cv-bullets {
  margin: var(--space-xs) 0 0;
  padding-left: 1.1rem;
  display: flex;
  flex-direction: column;
  gap: var(--space-xxs);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-copy);
  color: #2a2a2a;

  li {
    list-style: disc;
  }
}
</style>
