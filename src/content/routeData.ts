import projectPreviews from "./projects/previews/en";
import { experiences } from "./experience";
import { roomObjects } from "./objects";
import { site, why } from "./profile";
import { projectModules } from "./projects/index";
import { tagLabels } from "../components/tagVariants";
import { books, shelves, shelfOf, bookLede, bookSources } from "./library";
import { experienceMeta, objectMeta, projectMeta, libraryMeta, bookMeta, gameMeta } from "./routeMeta";

import type { ProjectContent } from "./types";

/**
 * Every deep route with its head and the content its page renders, for the
 * build (scripts/routePages.ts), which writes a static HTML file per route. The
 * app never imports this file.
 *
 * Everything is imported statically and computed at load, including the
 * previews the app loads lazily: the build reads this through Vite's module
 * runner, which is closed as soon as the import resolves, so an `import()`
 * inside a function here fails when called.
 */

export { site, why };

export const routes = [
  ...experiences.map((entry) => ({ kind: "experience" as const, meta: experienceMeta(entry.slug)!, entry })),
  ...roomObjects.map((entry) => ({ kind: "object" as const, meta: objectMeta(entry.slug)!, entry })),
  { kind: "library" as const, meta: libraryMeta(), shelves, books },
  { kind: "game" as const, meta: gameMeta() },
  ...books.map((book) => ({
    kind: "book" as const,
    meta: bookMeta(book.slug)!,
    book,
    shelf: shelfOf(book.slug),
    lede: bookLede(book),
    source: bookSources[book.slug],
  })),
  ...projectPreviews.map((preview) => {
    const content = projectModules.en[preview.slug]?.default as ProjectContent | undefined;
    return {
      kind: "project" as const,
      meta: projectMeta(preview),
      preview,
      content,
      tags: (content?.tags ?? []).map((tag) => tagLabels[tag]),
    };
  }),
];
