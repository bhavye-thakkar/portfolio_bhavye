import fs from "node:fs";
import path from "node:path";
import { runnerImport } from "vite";
import { DEFAULT_ORIGIN, resolveOrigin } from "./siteOrigin";

import type { Plugin } from "vite";

/**
 * ─── A REAL HTML FILE FOR EVERY ROUTE ─────────────────────────────────────
 *
 * The app is one index.html and the hosts rewrote every path to it, so
 * /project/garbacircle answered with the HOME page's title, description,
 * canonical and <noscript> text. Google runs the JavaScript and can correct
 * that afterwards; most AI crawlers do not run it and saw the home page at
 * every URL. Even for Google the raw HTML declared every deep page a copy of
 * the home page (its canonical), which is an instruction not to index it.
 *
 * After the bundle is written, this copies the built index.html once per deep
 * route, `dist/project/garbacircle.html` and so on, with:
 *   · that route's head, from src/content/routeMeta.ts, the same values
 *     useHead.ts applies in the browser;
 *   · the text inside #app (index.html explains it) written from the content
 *     files the page renders, so every word is one the page shows, plus links
 *     to the other pages;
 *   · the home title and description on <html data-home-*>, which useHead
 *     needs for a visit that starts here and then navigates home.
 * The scripts are untouched: a browser boots the same app on the same route.
 *
 * The hosts map the clean URL onto the file (public/_redirects, vercel.json).
 * `vite preview` finds `<path>.html` on its own. `dist/404.html` is the app,
 * for the hosts to answer an unknown slug with a real 404 status.
 */

type Meta = {
  title: string;
  description: string;
  url: string;
  breadcrumb?: { name: string; url: string }[];
  jsonLd?: Record<string, unknown>;
  image?: { url: string; alt: string };
};
type Book = {
  slug: string;
  title: string;
  author: string;
  year: string;
  pages: number;
  series?: { name: string; volume: number; of?: number };
  description: string;
  personalNote: string | null;
};
type Chapter = { label: string; headline: string; body: string[]; meta?: string };
type Component = { type: string; props: Record<string, any> };
type Route =
  | {
      kind: "experience";
      meta: Meta;
      entry: { company: string; role: string; type: string; location: string; duration: string; chapter: string; statement: string; website?: string; story: Chapter[] };
    }
  | {
      kind: "object";
      meta: Meta;
      entry: {
        eyebrow: string;
        title: string;
        subtitle: string;
        statement: string;
        body: string[];
        facts: { label: string; value: string }[];
        source: { label: string; url: string };
      };
    }
  | {
      kind: "project";
      meta: Meta;
      preview: { title: string; description: string };
      content?: { title: string; description?: string; live?: string; app?: string; msi?: string; source?: string; note?: string; components?: Component[] };
      tags: string[];
    }
  | { kind: "library"; meta: Meta; shelves: { title: string; books: string[] }[]; books: Book[] }
  | { kind: "game"; meta: Meta }
  | { kind: "book"; meta: Meta; book: Book; shelf?: { title: string }; lede: string; source?: { label: string; url: string } };

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escape = (value: string) => value.replace(/[&<>"]/g, (char) => ENTITIES[char]!);
/** JSON inside <script> must not be able to close the tag. */
const json = (value: unknown) => JSON.stringify(value, null, 2).replace(/</g, "\\u003c");
const lines = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join("\n");
const paragraphs = (texts: string[]) => lines(...texts.map((text) => `<p>${escape(text)}</p>`));

/**
 * Footer.vue's credit line, in every route page's text as well: both spellings
 * and "portfolio", for a search result to quote whichever name is looked for
 * (owner, 2026-11-26: "visible on all pages"). Keep the two in step.
 */
const CREDIT = "Bhavye Thakkar · 3D portfolio · also spelled Bhavya Thakkar · the portfolio of an AI Researcher in Ahmedabad, India · BE Computer Engineering, SSIT Gandhinagar (GTU)";

// `text`, `items` and project `description` are authored HTML (<br/>, <strong>)
// and go in as written; every other field is plain text and is escaped.
const component = ({ type, props }: Component): string => {
  switch (type) {
    case "text":
      return lines(props.title && `<h2>${escape(props.title)}</h2>`, props.text && `<p>${props.text}</p>`);
    case "list":
      return lines(
        props.title && `<h2>${escape(props.title)}</h2>`,
        `<ul>${(props.items as string[]).map((item) => `<li>${item.replace(/<\/strong>/g, "</strong> ")}</li>`).join("")}</ul>`,
      );
    case "media":
      return `<figure><figcaption>${escape([props.caption, props.alt].filter(Boolean).join(": "))}</figcaption></figure>`;
    case "imageText":
      return lines(props.alt && `<p>${escape(props.alt)}</p>`, props.component && component(props.component));
    default:
      return "";
  }
};

const bookLine = (book: Book) =>
  `<li><a href="/library/${book.slug}">${escape(book.title)}</a>, ${escape(book.author)}, ${escape(book.year)}${
    book.series ? ` (${escape(book.series.name)}, book ${book.series.volume}${book.series.of ? ` of ${book.series.of}` : ""})` : ""
  }</li>`;

/** `shelfMates`: the other books of a book's own group, which its page is opened over. */
const body = (route: Route, shelfMates: Book[]) => {
  switch (route.kind) {
    case "experience": {
      const { entry } = route;
      return lines(
        // The h1 and its first sentence say the same thing as the title, as on the page.
        `<h1>${escape(entry.role)} at ${escape(entry.company)}</h1>`,
        entry.statement && `<p>${escape(entry.statement)}</p>`,
        `<p>${escape([entry.chapter, entry.type, entry.location, entry.duration].filter(Boolean).join(", "))}</p>`,
        entry.website && `<p>Company website: <a href="${escape(entry.website)}">${escape(new URL(entry.website).hostname)}</a></p>`,
        ...entry.story.map((chapter) =>
          lines(
            `<h2>${escape(chapter.label)}</h2>`,
            `<p><strong>${escape(chapter.headline)}</strong></p>`,
            paragraphs(chapter.body),
            chapter.meta && `<p>${escape(chapter.meta)}</p>`,
          ),
        ),
      );
    }
    case "object": {
      const { entry } = route;
      return lines(
        `<h1>${escape(entry.title)}</h1>`,
        `<p>${escape(entry.subtitle)}</p>`,
        `<p>${escape(entry.eyebrow)}.</p>`,
        // The page's own label (i18n "why-this-is-here"), not the title again.
        `<h2>Why this is here</h2>`,
        `<p><strong>${escape(entry.statement)}</strong></p>`,
        paragraphs(entry.body),
        `<dl>${entry.facts.map((fact) => `<dt>${escape(fact.label)}</dt><dd>${escape(fact.value)}</dd>`).join("")}<dt>Source</dt><dd><a href="${escape(entry.source.url)}">${escape(entry.source.label)}</a></dd></dl>`,
      );
    }
    case "library": {
      const bySlug = new Map(route.books.map((book) => [book.slug, book]));
      return lines(
        `<h1>Library</h1>`,
        // The same sentence as the page's intro (i18n "library-intro").
        `<p>The library is a personal reading archive: ${route.books.length} books on one shelf, in three groups, kept as the objects they are rather than as a list.</p>`,
        ...route.shelves.map((shelf) =>
          lines(`<h2>${escape(shelf.title)}</h2>`, `<ul>${shelf.books.map((slug) => bySlug.get(slug)).filter((book): book is Book => !!book).map(bookLine).join("")}</ul>`),
        ),
      );
    }
    case "game":
      // The page's own words (i18n "game", "game-line"), then what the canvas shows.
      return lines(
        `<h1>Toybox Drive</h1>`,
        `<p>Drive the toy car around the yard. Ram the name hard enough and it goes up in a fireball.</p>`,
        `<p>A small game in the browser: a low-poly toy yard on a red ground, with the name BHAVYE standing in it as big block letters. Drive with the arrow keys or WASD, or tap the ground on a phone. Hit the letters fast and they are thrown into the air and land where they land, and a scorch mark stays behind. Left alone, the car drives a loop around the name.</p>`,
      );
    case "book": {
      const { book, shelf, lede, source } = route;
      return lines(
        `<h1>${escape(book.title)}</h1>`,
        `<p>${escape(lede)}</p>`,
        `<p>${escape(book.author)}, ${escape(book.year)}${book.series ? `. ${escape(book.series.name)}, book ${book.series.volume}${book.series.of ? ` of ${book.series.of}` : ""}` : ""}</p>`,
        `<p>${escape(book.description)}</p>`,
        `<p>About ${book.pages} pages.${shelf ? ` Group: ${escape(shelf.title)}, in <a href="/library">the library</a>.` : ""}</p>`,
        source && `<p>Source: <a href="${escape(source.url)}">${escape(source.label)}</a></p>`,
        book.personalNote ? `<p>${escape(book.personalNote)}</p>` : undefined,
        `<h2>On the same shelf</h2>`,
        `<ul>${shelfMates.map(bookLine).join("")}</ul>`,
      );
    }
    case "project": {
      const { content, preview, tags } = route;
      return lines(
        `<h1>${escape(content?.title ?? preview.title)}</h1>`,
        // The hero's paragraphs first, as on the page; its <br/><br/> breaks become paragraphs.
        content?.description && lines(...content.description.split(/(?:<br\s*\/?>\s*){2}/).map((part) => `<p>${part}</p>`)),
        `<p>${escape(preview.description)}</p>`,
        tags.length > 0 && `<p>Built with ${escape(tags.join(", "))}</p>`,
        content?.live && `<p><a href="${escape(content.live)}">${escape(content.live)}</a></p>`,
        content?.app && `<p><a href="${escape(content.app)}">${escape(content.app)}</a></p>`,
        content?.msi && `<p><a href="${escape(content.msi)}" download>Windows installer (.msi)</a></p>`,
        content?.source && `<p>Source code: <a href="${escape(content.source)}">${escape(content.source)}</a></p>`,
        content?.note && `<p>${escape(content.note)}</p>`,
        ...(content?.components ?? []).map(component),
      );
    }
  }
};

/** Swaps the one tag a pattern finds, and fails the build if it is gone. */
const replace = (html: string, pattern: RegExp, replacement: string) => {
  if (!pattern.test(html)) throw new Error(`[route-pages] no match for ${pattern} in the built index.html`);
  return html.replace(pattern, () => replacement);
};

const metaTag = (attribute: "name" | "property", key: string) =>
  new RegExp(`<meta\\s+${attribute}="${key}"\\s+content="[^"]*"\\s*/?>`);

export const routePages = (): Plugin => {
  let root = "";
  let outDir = "";

  return {
    name: "route-pages",
    apply: "build",
    configResolved(config) {
      root = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const { module } = await runnerImport<{ site: string; why: string; routes: Route[] }>(path.join(root, "src/content/routeData.ts"), {
        root,
        configFile: false,
        logLevel: "error",
      });
      const { routes, why } = module;

      // The origin this deployment is served from (scripts/siteOrigin.ts).
      // The content files and index.html are written with DEFAULT_ORIGIN;
      // every built text file gets the real one.
      const origin = resolveOrigin();
      const site = origin;
      // The source comments go: they were over a quarter of every page's HTML.
      const stamp = (text: string) => text.split(DEFAULT_ORIGIN).join(origin).replace(/[ \t]*<!--[\s\S]*?-->\r?\n?/g, "");
      for (const name of ["index.html", "sitemap.xml", "robots.txt", "llms.txt"]) {
        const file = path.join(outDir, name);
        if (fs.existsSync(file)) fs.writeFileSync(file, stamp(fs.readFileSync(file, "utf8")));
      }
      // The footer's paragraph, in home's own text (content/profile.ts holds it once).
      const home = path.join(outDir, "index.html");
      fs.writeFileSync(home, replace(fs.readFileSync(home, "utf8"), /<p data-why><\/p>/, `<p>${escape(why)}</p>`));

      const index = fs.readFileSync(path.join(outDir, "index.html"), "utf8");
      const homeTitle = (index.match(/<title>([^<]*)<\/title>/)?.[1] ?? "").replace(/"/g, "&quot;");
      const homeDescription = index.match(metaTag("name", "description"))?.[0].match(/content="([^"]*)"/)?.[1] ?? "";
      const graphMatch = index.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
      if (!graphMatch) throw new Error("[route-pages] no JSON-LD graph in the built index.html");
      const graph = JSON.parse(graphMatch[1]!);

      const pathOf = (route: Route) => new URL(route.meta.url).pathname;
      // The text inside #app (index.html says why it is there).
      const BODY = /<div id="app">\s*<main>[\s\S]*?<\/main>\s*<\/div>/;
      const main = (...parts: (string | false | undefined)[]) => `<div id="app">\n    <main>\n${lines(...parts)}\n    </main>\n    </div>`;
      const linkTo = (route: Route) => `<li><a href="${pathOf(route)}">${escape(route.meta.title.split(" | ")[0]!)}</a></li>`;

      // The entrance is home's alone: no name, no door and no walk to download on any other page (index.html says why).
      const inner = replace(index, /<p class="preloader-name">[\s\S]*?(?=<button type="button" class="preloader-retry">)/, "");

      for (const route of routes) {
        const { title, description, url, breadcrumb } = route.meta;
        // A book links to its own shelf, and every book is one link from
        // /library. (All 37 links on all 38 pages made the books near-copies.)
        const others = routes.filter((other) => other !== route && other.kind !== "book");
        const shelfMates =
          route.kind === "book"
            ? routes.flatMap((other) => (other !== route && other.kind === "book" && other.shelf?.title === route.shelf?.title ? [other.book] : []))
            : [];

        // The home page's ProfilePage node describes the home URL; here the
        // page is a WebPage of its own, still about the same Person.
        const pageGraph = {
          ...graph,
          "@graph": graph["@graph"].map((node: { "@type": string; mainEntityOfPage?: unknown }) =>
            node["@type"] === "Person"
              ? (({ mainEntityOfPage: _, ...person }) => person)(node)
              : node["@type"] === "ProfilePage"
              ? {
                  "@type": "WebPage",
                  "@id": `${url}#webpage`,
                  url,
                  name: title,
                  description,
                  isPartOf: { "@id": `${site}/#website` },
                  about: { "@id": `${site}/#person` },
                  inLanguage: "en",
                }
              : node,
          ),
        };

        let html = inner;
        html = replace(html, /<html lang="en">/, `<html lang="en" data-home-title="${homeTitle}" data-home-description="${homeDescription}">`);
        html = replace(html, /<title>[^<]*<\/title>/, `<title>${escape(title)}</title>`);
        html = replace(html, metaTag("name", "description"), `<meta name="description" content="${escape(description)}" />`);
        html = replace(html, /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${url}" />`);
        html = replace(html, metaTag("property", "og:title"), `<meta property="og:title" content="${escape(title)}" />`);
        html = replace(html, metaTag("property", "og:description"), `<meta property="og:description" content="${escape(description)}" />`);
        html = replace(html, metaTag("property", "og:type"), `<meta property="og:type" content="article" />`);
        html = replace(html, metaTag("property", "og:url"), `<meta property="og:url" content="${url}" />`);
        html = replace(html, metaTag("name", "twitter:title"), `<meta name="twitter:title" content="${escape(title)}" />`);
        html = replace(html, metaTag("name", "twitter:description"), `<meta name="twitter:description" content="${escape(description)}" />`);
        // Link scrapers never run the app, so a page's own card lives here only. Same size as the site's (1200x630).
        if (route.meta.image) {
          const { url: image, alt } = route.meta.image;
          html = replace(html, metaTag("property", "og:image"), `<meta property="og:image" content="${image}" />`);
          html = replace(html, metaTag("property", "og:image:alt"), `<meta property="og:image:alt" content="${escape(alt)}" />`);
          html = replace(html, metaTag("name", "twitter:image"), `<meta name="twitter:image" content="${image}" />`);
        }
        html = replace(html, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">\n${json(pageGraph)}\n    </script>`);
        if (breadcrumb) {
          const crumbs = {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: breadcrumb.map((crumb, i) => ({ "@type": "ListItem", position: i + 1, name: crumb.name, item: crumb.url })),
          };
          html = replace(html, /<\/head>/, `    <script type="application/ld+json" id="route-breadcrumb">${json(crumbs)}</script>\n  </head>`);
        }
        if (route.kind === "book") {
          const cover = `/library/${route.book.slug}`;
          html = replace(
            html,
            /<\/head>/,
            `    <link rel="preload" as="image" href="${cover}-480.webp" imagesrcset="${cover}-240.webp 240w, ${cover}-480.webp 480w" imagesizes="(orientation: portrait) 46vw, 30vw" fetchpriority="high" />\n  </head>`,
          );
        }
        if (route.meta.jsonLd) {
          html = replace(html, /<\/head>/, `    <script type="application/ld+json" id="route-jsonld">${json(route.meta.jsonLd)}</script>\n  </head>`);
        }
        // A <nav>, not an <h2>: the same heading on every page says nothing about any of them.
        html = replace(
          html,
          BODY,
          main(
            body(route, shelfMates),
            // a <p>, not a <footer>: text extractors drop footers
            `<p>${CREDIT}</p>`,
            `<nav aria-label="More from this portfolio"><ul><li><a href="/">Bhavye Thakkar, AI Researcher</a></li>${others.map(linkTo).join("")}</ul></nav>`,
          ),
        );

        const file = path.join(outDir, `${pathOf(route)}.html`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, stamp(html));
      }

      // The 404 page is the app (it boots NotFound.vue on the unknown path), but
      // its static head must not be the home page's: a crawler that gets a 404
      // status with the home title and a canonical to "/" reads a broken copy
      // of the home page. Own title, no canonical, noindex; and the home title
      // on <html data-home-*> for the client's way back (useHead.ts, readBase).
      let notFound = inner;
      notFound = replace(notFound, /<html lang="en">/, `<html lang="en" data-home-title="${homeTitle}" data-home-description="${homeDescription}">`);
      notFound = replace(notFound, /<title>[^<]*<\/title>/, "<title>Page not found, Bhavye Thakkar</title>");
      notFound = replace(notFound, metaTag("name", "robots"), '<meta name="robots" content="noindex, follow" />');
      notFound = replace(notFound, /\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/, "");
      notFound = replace(notFound, BODY, main("<h1>Page not found</h1>", `<p><a href="/">Bhavye Thakkar, home</a></p>`));
      fs.writeFileSync(path.join(outDir, "404.html"), stamp(notFound));
      this.info?.(`wrote ${routes.length} route pages and 404.html for ${origin}`);
    },
  };
};
