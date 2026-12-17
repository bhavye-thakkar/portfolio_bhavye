import { experienceBySlug } from "./experience";
import { objectBySlug } from "./objects";
import { books, shelves, bookBySlug, bookSearchDescriptions } from "./library";
import { profile, site } from "./profile";

import type { ProjectPreview } from "./types";

/**
 * ─── THE HEAD OF EVERY DEEP ROUTE ─────────────────────────────────────────
 *
 * One source, two readers. `composables/useHead.ts` applies these in the
 * browser on every route change, and the build (`scripts/routePages.ts`, via
 * `routeData.ts`) writes them into a static HTML file per route, so a crawler
 * that never runs JavaScript still gets each page's own title, description,
 * canonical and text instead of the home page's.
 */

export const SUFFIX = "Bhavye Thakkar";

/**
 * The first candidate inside the range, else the first that is not too long,
 * else the last one cut at a word. The owner's SEO checklist (2026-12-06):
 * titles 50 to 60 characters, descriptions 150 to 160, which is also about
 * what Google shows whole (561 and 985 px); scripts/seo-check.mjs fails the
 * build outside them.
 */
const fit = ([min, max]: readonly [number, number], ...candidates: string[]) => {
  const inRange = candidates.find((text) => text.length >= min && text.length <= max);
  if (inRange) return inRange;
  const whole = candidates.find((text) => text.length <= max);
  if (whole) return whole;
  const last = candidates[candidates.length - 1]!;
  return `${last.slice(0, last.lastIndexOf(" ", max - 1)).replace(/[\s,;:.]+$/, "")}…`;
};
const TITLE = [50, 60] as const;
const DESCRIPTION = [150, 160] as const;
/** The Person in index.html's graph, which every route page carries. */
const PERSON = { "@id": `${site}/#person` };

export type Crumb = { name: string; url: string };
export type Meta = {
  title: string;
  description: string;
  url: string;
  breadcrumb?: Crumb[];
  /** Structured data of the page's own, beyond the breadcrumb (schema.org JSON-LD). */
  jsonLd?: Record<string, unknown>;
  /** A link-preview card of the page's own (1200x630 JPEG, like the site's), else the site's card stays. */
  image?: { url: string; alt: string };
};

/** Titles come from the same content files the pages render from. */
export const experienceMeta = (slug: string): Meta | null => {
  const entry = experienceBySlug(slug);
  if (!entry) return null;

  // A reserved slot has no statement and no dates; describing it as a role
  // that happened would be a lie in a search result.
  // The location goes in because this entry actually has one, not to put a city
  // in a meta tag: it is the page's own `location` field, the same string the
  // page renders, and an entry without one simply does not get the clause.
  // The only other geographic assertion is the Person schema in index.html
  // (Ahmedabad, Gujarat, IN), the city he actually publishes as his base.
  const place = entry.location ? `, ${entry.location}` : "";
  // The card's own summary sentence, the one line this entry already has for
  // "what was this job", rather than a generic one about chapter counts that
  // every entry shared word for word.
  // The statement already opens with "<role> at <company>" (the h1), so it
  // leads; the place, dates and author fill it to length.
  const summary = entry.statement || `How the role came about and what it turned into, in ${entry.story.length} chapters.`;
  const description = entry.placeholder
    ? `A chapter of ${SUFFIX}'s career journal that has not been filled in yet.`
    : fit(
        DESCRIPTION,
        summary,
        `${summary} ${entry.duration}.`,
        `${summary} By ${SUFFIX}.`,
        `${summary} ${entry.location}.`,
        `${entry.role} at ${entry.company}${place}${entry.duration ? `, ${entry.duration}` : ""}. ${summary}`,
        `${entry.role} at ${entry.company}${place}. ${summary}`,
      );
  const heading = `${entry.role} at ${entry.company}`;
  const city = entry.location.split(",")[0];

  return {
    title: fit(TITLE, `${heading}, ${city} | ${SUFFIX}`, `${heading} | ${SUFFIX}`, `${entry.company}, Experience | ${SUFFIX}`),
    description,
    url: `${site}/experience/${slug}`,
    jsonLd: entry.placeholder
      ? undefined
      : {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: heading,
          description: summary,
          url: `${site}/experience/${slug}`,
          inLanguage: "en",
          author: PERSON,
          about: { "@type": "Organization", name: entry.company, ...(entry.website ? { url: entry.website } : {}), address: entry.location },
        },
    breadcrumb: [
      { name: SUFFIX, url: `${site}/` },
      { name: "Experience", url: `${site}/#experience` },
      { name: entry.company, url: `${site}/experience/${slug}` },
    ],
  };
};

/**
 * The two clickable props. Their copy is the only thing on the site that is
 * about a decision rather than about work, so the description is the one
 * written for the purpose in content/objects.ts rather than a stitched-up
 * sentence.
 */
export const objectMeta = (slug: string): Meta | null => {
  const entry = objectBySlug(slug);
  if (!entry) return null;

  return {
    // What a search for it types comes first: "The Blue Orchid, Phalaenopsis",
    // "The Starry Night, Vincent van Gogh" (the subtitle up to its first comma).
    title: fit(TITLE, `${entry.searchTitle} | ${SUFFIX}`, `${entry.title} | ${SUFFIX}`),
    description: entry.description,
    url: `${site}/object/${slug}`,
    breadcrumb: [
      { name: SUFFIX, url: `${site}/` },
      { name: entry.title, url: `${site}/object/${slug}` },
    ],
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: `Why ${entry.title} is here`,
      description: entry.description,
      url: `${site}/object/${slug}`,
      inLanguage: "en",
      author: PERSON,
      about: entry.about,
      citation: entry.source.url,
    },
  };
};

/**
 * ── THE LIBRARY ───────────────────────────────────────────────────────────
 *
 * The archive and one page per book. Descriptions are built from the data in
 * content/library.ts, so they say what the shelf says: titles, authors and
 * counts, no reading claims. The structured data is a schema.org ItemList of
 * Book nodes for the archive and a single Book for a book page.
 */
const bookNode = (slug: string) => {
  const book = bookBySlug(slug)!;
  const node: Record<string, unknown> = {
    "@type": "Book",
    name: book.title,
    author: { "@type": "Person", name: book.author },
    url: `${site}/library/${book.slug}`,
  };
  // Only a real year goes out as a date; "c. 180" and a span stay prose.
  if (/^\d{4}$/.test(book.year)) node.datePublished = book.year;
  if (book.series) node.isPartOf = { "@type": "BookSeries", name: book.series.name, position: book.series.volume };
  return node;
};

const surnames = (author: string) => author.split(" and ").map((name) => name.split(" ").pop()).join(" and ");
/** Title shapes in order of preference; `fit` takes the first that is 50 to 60 characters. */
const bookTitles = (book: NonNullable<ReturnType<typeof bookBySlug>>) => [
  `${book.title}, ${book.author} | Library | ${SUFFIX}`,
  `${book.title}, ${book.author} | ${SUFFIX}`,
  `${book.title}, ${book.author}, ${book.year} | Library | ${SUFFIX}`,
  `${book.title} | Library | ${SUFFIX}`,
  `${book.title} | ${SUFFIX}`,
  `${book.title}, ${surnames(book.author)} | ${SUFFIX}`,
  // The whole title always leads, subtitle included: it is the page's h1, and a
  // title that drops it no longer names the same page (Ikigai's is 52 alone).
  book.title,
];
/**
 * The book's own sentence, filled to 150 to 160 characters with what the page
 * also states (author, year, whose shelf it is on); six books whose sentence
 * cannot be filled that way have their own (library.ts).
 */
const bookDescriptions = (book: NonNullable<ReturnType<typeof bookBySlug>>) => {
  const d = book.description;
  const first = d.match(/^[^.!?]*[.!?]/)?.[0] ?? d;
  const shelf = ["", ` In ${SUFFIX}'s personal library.`, ` In ${SUFFIX}'s library.`, ` On ${SUFFIX}'s shelf.`, ` ${SUFFIX}'s library.`];
  const byline = [` By ${book.author}, ${book.year}.`, ` By ${book.author}.`, ` First published ${book.year}.`, ` By ${book.author}, in ${SUFFIX}'s library.`, ` By ${book.author}, ${book.year}, in ${SUFFIX}'s library.`];
  return [
    ...(bookSearchDescriptions[book.slug] ? [bookSearchDescriptions[book.slug]!] : []),
    ...[...shelf, ...byline].map((end) => d + end),
    ...[`${book.title} by ${book.author}, ${book.year}. ${d}`, `${book.title} by ${book.author}. ${d}`].flatMap((base) => shelf.map((end) => base + end)),
    ...[...shelf, ...byline].map((end) => first + end),
    ...[`${book.title} by ${book.author}, ${book.year}. ${first}`, `${book.title} by ${book.author}. ${first}`].flatMap((base) => shelf.map((end) => base + end)),
  ];
};

export const libraryMeta = (): Meta => ({
  title: `Library, a personal reading archive | ${SUFFIX}`,
  description: fit(
    DESCRIPTION,
    `${SUFFIX}'s personal library: ${books.length} books on one shelf in ${shelves.length} groups, from the Shiva Trilogy and White Nights to Meditations, each with a page of its own.`,
    `${SUFFIX}'s personal library: ${books.length} books on one shelf in ${shelves.length} groups, from the Shiva Trilogy and White Nights to Meditations, each with its own page.`,
    `${SUFFIX}'s personal library: ${books.length} books on one shelf in ${shelves.length} groups, from the Shiva Trilogy to Meditations, each with its own page.`,
  ),
  url: `${site}/library`,
  breadcrumb: [
    { name: SUFFIX, url: `${site}/` },
    { name: "Library", url: `${site}/library` },
  ],
  jsonLd: {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${SUFFIX}'s library`,
    numberOfItems: books.length,
    itemListElement: books.map((book, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: bookNode(book.slug),
    })),
  },
});

/** /game, the toybox yard (features/game). No schema.org node of its own: a VideoGame is a SoftwareApplication, which Google reports as an error without ratings. */
export const gameMeta = (): Meta => ({
  title: `Toybox Drive, a small 3D driving game | ${SUFFIX}`,
  description: `Toybox Drive, a small browser game on ${SUFFIX}'s portfolio: drive a toy car around a low-poly yard and ram the 3D letters of his name until they blow up.`,
  url: `${site}/game`,
  breadcrumb: [
    { name: SUFFIX, url: `${site}/` },
    { name: "Toybox Drive", url: `${site}/game` },
  ],
});

export const bookMeta = (slug: string): Meta | null => {
  const book = bookBySlug(slug);
  if (!book) return null;
  // Whose shelf it is closes the description only where the book's own sentence
  // leaves room for it (the group is on the page).
  return {
    title: fit(TITLE, ...bookTitles(book)),
    description: fit(DESCRIPTION, ...bookDescriptions(book)),
    url: `${site}/library/${slug}`,
    breadcrumb: [
      { name: SUFFIX, url: `${site}/` },
      { name: "Library", url: `${site}/library` },
      { name: book.title, url: `${site}/library/${slug}` },
    ],
    jsonLd: { "@context": "https://schema.org", ...bookNode(slug) },
  };
};

/**
 * A project with a written summary gets it as its description and a schema.org
 * CreativeWork tied to the Person in index.html. CreativeWork, not
 * SoftwareApplication: Google only accepts that one with ratings or reviews,
 * and an app node without them is reported as an error in Search Console.
 *
 * The title carries the card's one-line description, so a result says what the
 * project is ("Monday" alone is a weekday): the owner's SEO checklist
 * (2026-10-30) asks for about 50-60 characters with the topic in the title.
 */
export const projectMeta = (preview: ProjectPreview): Meta => ({
  title: fit(TITLE, `${preview.title}, ${preview.description} | ${SUFFIX}`, `${preview.title} | ${SUFFIX}`),
  description: fit(DESCRIPTION, preview.summary ?? `${preview.title}: ${preview.description}. A project by ${SUFFIX}, ${profile.role}.`),
  url: `${site}/project/${preview.slug}`,
  breadcrumb: [
    { name: SUFFIX, url: `${site}/` },
    { name: "Projects", url: `${site}/#projects` },
    { name: preview.title, url: `${site}/project/${preview.slug}` },
  ],
  image: preview.share ? { url: `${site}${preview.share}`, alt: `${preview.title}: ${preview.description}` } : undefined,
  jsonLd: preview.summary
    ? {
        "@context": "https://schema.org",
        "@type": "CreativeWork",
        name: preview.title,
        description: preview.summary,
        url: `${site}/project/${preview.slug}`,
        creator: { "@id": `${site}/#person` },
      }
    : undefined,
});
