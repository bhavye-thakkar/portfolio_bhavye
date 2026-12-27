<script setup lang="ts">
import Social from "./Social.vue";
import NotchSection from "./NotchSection.vue";
import ButtonRound from "./ButtonRound.vue";
import { lenis } from "../composables/useScroll";
import ArrowRightLong from "./icons/ArrowRightLong.vue";
import Link from "./Link.vue";
import { t } from "../i18n/utils/translate";
import { why } from "../content/profile";

interface Props {
  withSocial?: boolean;
}
const { withSocial = true } = defineProps<Props>();

/** Home's sections (a link scrolls up to them, see `useRouter`), then what is on a page of its own. */
const groups = [
  {
    title: t("portfolio"),
    links: (["about", "experience", "projects", "contact"] as const).map((id) => ({ to: `/#${id}`, name: t(id), external: false })),
  },
  {
    title: t("more"),
    links: [
      { to: "/library", name: t("library"), external: false },
      { to: "/cv/Bhavye-Thakkar-CV.pdf", name: t("cv"), external: true },
      { to: "/game", name: t("footer-game"), external: false },
    ],
  },
];

const handleBackToTop = () => {
  if (!lenis.value) return;
  lenis.value.scrollTo(0);
};
</script>

<template>
  <footer class="footer">
    <NotchSection class="footer-notch" />
    <div class="footer-content">
      <div class="footer-top">
        <section class="footer-why">
          <h2 class="footer-why-title">{{ t("footer-why") }}</h2>
          <p class="footer-why-text">{{ why }}</p>
          <!-- Not on home: Contact, right above, has the same row. -->
          <Social v-if="withSocial" />
        </section>
        <nav class="footer-pages" :aria-label="t('footer-pages')">
          <section v-for="group in groups" :key="group.title" class="footer-group">
            <h3 class="footer-group-title">{{ group.title }}</h3>
            <ul class="footer-group-list">
              <li v-for="link in group.links" :key="link.to">
                <Link
                  :to="link.to"
                  :external="link.external"
                  class="footer-link"
                  data-cursor="circle-white"
                  data-sound="click"
                  data-hoversound="hover"
                  >{{ link.name }}</Link
                >
              </li>
            </ul>
          </section>
        </nav>
      </div>

      <!--
        ── ONE ROW, IN FLOW ──────────────────────────────────────────────────

        Credits on the left, back-to-top on the right, at every size. The
        button used to be `position: absolute` centred over the content, which
        put it directly on top of the copyright line the moment the social row
        above it was absent (which is every page except a project). Two
        elements in a flex row with a gap between them cannot overlap, so the
        fix is the layout rather than a nudge that has to be re-tuned per
        breakpoint.
      -->
      <div class="footer-bar">
        <!-- Both spellings of the name, in rendered text and not only in the
             head: search engines and answer engines rank what the page shows,
             and the owner is looked for as "Bhavya" as often as "Bhavye"
             (2026-10-07). Kept to one quiet line beside the credit. The role
             and the city are what tells this Bhavye Thakkar from the others
             (2026-11-24). "Portfolio" is the word people add to the name
             when they look for the site (2026-11-26). So is SSIT, his BE
             college (owner, 2026-11-26). scripts/routePages.ts repeats this
             line in every page's text (CREDIT): keep the two in step. -->
        <div class="footer-left">
          <p class="footer-credits">
            <!-- "3D portfolio" in words a visitor can read (2026-12-20): the rest of the line is the footer's own colour. -->
            © {{ new Date().getFullYear() }} Bhavye Thakkar · 3D portfolio
            <span class="footer-credits-alt">· also spelled Bhavya Thakkar · the portfolio of an AI Researcher in Ahmedabad, India · BE Computer Engineering, SSIT Gandhinagar (GTU)</span>
          </p>
        </div>

        <div
          class="footer-back-to-top"
          tabindex="0"
          role="button"
          aria-label="Back to top"
          @click="handleBackToTop"
          @keydown.enter="handleBackToTop"
          data-cursor="circle-white"
          data-sound="click"
        >
          <ButtonRound renderAs="div" variant="border" class="children-unclickable" data-hoversound="hover">
            <ArrowRightLong class="footer-back-to-top-icon" />
          </ButtonRound>
        </div>
      </div>
    </div>
  </footer>
</template>

<style scoped lang="scss">
.footer {
  background: var(--color-background-300, var(--color-beige-400));
  width: 100%;
  display: flex;
  justify-content: center;
  position: relative;

  &-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-xl);
    width: 100%;
    max-width: calc(var(--breakpoint-xxxl));
    padding: calc(var(--space-outer) + var(--space-sm)) var(--space-outer);
    /* Clears the home indicator on a phone without adding a gap on anything
       that has no inset to clear. */
    padding-bottom: max(calc(var(--space-outer) + var(--space-sm)), calc(env(safe-area-inset-bottom) + var(--space-md)));
  }

  &-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    /* The floor on the gap is what guarantees the two never touch, even at
       320px where the copyright line is at its widest relative to the row. */
    gap: var(--space-lg);
    width: 100%;
    padding-top: var(--space-md);
    border-top: 1px solid color-mix(in srgb, currentColor 18%, transparent);
  }

  &-back-to-top {
    cursor: pointer;
    flex: 0 0 auto;

    &-icon {
      transform: rotate(-90deg);
    }
  }

  &-top {
    display: flex;
    flex-direction: column;
    gap: var(--space-xl);
    width: 100%;

    @include mixins.mq("md") {
      flex-direction: row;
      justify-content: space-between;
    }
  }

  &-why {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-md);

    /* The Contact title's own voice, a step down. */
    &-title {
      font-size: var(--font-size-title-sm);
      font-weight: 900;
      letter-spacing: 0.02em;
      text-wrap: balance;
    }

    &-text {
      max-width: 44ch;
      font-size: var(--font-size-md);
      line-height: var(--line-height-copy);
      text-wrap: pretty;
    }
  }

  &-pages {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-md);

    @include mixins.mq("md") {
      grid-template-columns: repeat(2, minmax(160px, auto));
    }
  }

  &-group-title {
    margin-bottom: var(--space-xs);
    font-size: var(--font-size-title-xxs);
    font-weight: 900;
    letter-spacing: 0.02em;
  }

  &-link {
    display: block;
    width: fit-content;
    padding: 10px 0;
    font-size: var(--font-size-md);
    line-height: 1.35;
    text-decoration: underline 2px transparent;
    text-underline-offset: 4px;
    transition: text-decoration-color 0.15s ease-in-out;

    @include mixins.hover {
      &:hover {
        text-decoration-color: var(--color-orange-400);
      }
    }
  }

  &-left {
    display: flex;
    flex-direction: column;
    gap: var(--space-xs);
    min-width: 0;
  }

  &-credits {
    font-size: var(--font-size-sm);
    /* Wrapping is fine, overlapping is not: the row grows and the button stays
       beside it. */
    min-width: 0;

    /* Present for crawlers and answer engines, but the same colour as the
       footer so a reader sees only the name. ponytail: owner wants it invisible
       (2026-12-20); note this is the hidden-text pattern Google's spam policy
       flags, so if the name rankings move, make it visible again or drop it. */
    &-alt {
      color: var(--color-background-300, var(--color-beige-400));
    }
  }

  &-notch {
    position: absolute;
    top: 0;
    left: 0;
    transform: translateY(-100%);
    color: var(--color-background-300, var(--color-beige-400));
    --icon-color: var(--color-background-300, var(--color-beige-400));
  }
}
</style>
