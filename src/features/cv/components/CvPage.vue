<script setup lang="ts">
import { t } from "../../../i18n/utils/translate";
import { cvHeader, cvPages } from "../../../content/cv";

/**
 * One page of the CV, typeset. The same document as the owner's PDF: same
 * sections, same order, same words, broken onto two pages at the same place.
 * `content/cv.ts` is the only source; nothing on it is written for the site.
 *
 * It answers to its own width (a container query), not the window's: the folder
 * gives it a sheet's width and scales it, a phone gives it the screen's.
 */
const props = defineProps<{ page: number }>();
</script>

<template>
  <div class="cv-paper">
    <template v-if="props.page === 0">
      <header class="cv-masthead">
        <h2 class="cv-name">{{ cvHeader.name }}</h2>
        <p class="cv-role">{{ cvHeader.role }}</p>
      </header>
      <section class="cv-section">
        <h3 class="cv-label">{{ t("cv-contact") }}</h3>
        <div class="cv-contact">
          <p>
            <strong>{{ t("cv-email") }}</strong> <a :href="`mailto:${cvHeader.email}`">{{ cvHeader.email }}</a>
          </p>
          <p>
            <strong>{{ t("cv-address") }}</strong> {{ cvHeader.address }}
          </p>
          <p>
            <strong>{{ t("cv-portfolio") }}</strong>
            {{ " " }}<a :href="cvHeader.portfolio" target="_blank" rel="noopener noreferrer">{{ cvHeader.portfolio }}</a>
          </p>
        </div>
      </section>
    </template>

    <section v-for="section in cvPages[props.page]" :key="section.label" class="cv-section">
      <h3 class="cv-label">{{ section.label }}</h3>
      <div class="cv-entries" :class="{ 'cv-entries-two-up': section.columns === 2 }">
        <div v-for="entry in section.entries" :key="entry.title" class="cv-entry">
          <p class="cv-entry-title">{{ entry.title }}</p>
          <p v-if="entry.subtitle">{{ entry.subtitle }}</p>
          <p v-if="entry.note">{{ entry.note }}</p>
          <ul v-if="entry.scores?.length" class="cv-bullets cv-scores">
            <li v-for="score in entry.scores" :key="score">{{ score }}</li>
          </ul>
          <ul v-if="entry.bullets?.length" class="cv-bullets">
            <li v-for="bullet in entry.bullets" :key="bullet">{{ bullet }}</li>
          </ul>
        </div>
      </div>
    </section>

    <p class="cv-number" aria-hidden="true">{{ props.page + 1 }}/{{ cvPages.length }}</p>
  </div>
</template>

<style scoped lang="scss">
.cv-paper {
  display: flex;
  flex-direction: column;
  gap: 22px;
  padding: 24px 20px 20px;
  background: #fdfcfa;
  color: #1c1c1c;
  border-radius: 4px;
  font-size: 14px;
  line-height: var(--line-height-copy);

  @container (min-width: 600px) {
    gap: 14px;
    padding: 26px 42px 12px;
    line-height: 1.27;
  }

  a {
    color: #1b6f9c;
    text-decoration: underline;
    /* a long URL must not push the page wider than the phone */
    overflow-wrap: anywhere;
  }
}

/* name left, role right, the way the document sets it */
.cv-masthead {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 20px;
}

.cv-name {
  font-size: 30px;
  font-weight: 700;
  line-height: 1.1;
}

.cv-role {
  font-weight: 700;
  /* The PDF letterspaces this line hard, and it is the one flourish in an
     otherwise plain document. */
  letter-spacing: 0.24em;
  text-transform: uppercase;
}

.cv-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cv-label {
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(28, 28, 28, 0.55);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  line-height: 1.2;
  text-transform: uppercase;
}

.cv-contact {
  display: grid;
  gap: 4px 20px;

  @container (min-width: 600px) {
    grid-template-columns: auto auto;
    justify-content: space-between;
  }
}

.cv-entries {
  display: grid;
  gap: 12px 24px;

  /* Certificates are set two-up in the document. On a phone they stack, or a
     four-word certificate name becomes four lines. */
  &-two-up {
    @container (min-width: 600px) {
      grid-template-columns: 1fr 1fr;
    }
  }
}

.cv-entry {
  min-width: 0;
  color: #3a3a3a;

  &-title {
    color: #1c1c1c;
    font-weight: 700;
  }
}

.cv-bullets {
  display: grid;
  gap: 2px;
  margin-top: 4px;
  padding-left: 16px;
  color: #2a2a2a;

  li {
    list-style: disc;
  }
}

/* Not in the document's own face: its 9 and its slashed 0 are the same shape at
   this size, and 7.95 was read as 7.05 (owner, 2026-12-20). */
.cv-scores {
  font-family: "Urbanist", system-ui, sans-serif;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: 0.02em;
  color: #1c1c1c;
}

/* at the foot of the page, whatever is on it */
.cv-number {
  margin-top: auto;
  font-size: 12px;
  text-align: center;
  color: #55606b;
}
</style>
