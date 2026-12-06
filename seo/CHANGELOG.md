# SEO change log

What changed for search and AI answers, and when, so a later ranking or
Search Console change can be traced to a cause (owner's checklist: "note down
what you changed and when"). Dates are commit dates; the hash is the commit.
Newest first. Entries before 2026-12-06 were written from the git history.

## 2026-12-06

- Ran the owner's SEO checklist as frozen test cases (`seo/checklist-tests.md`,
  commit 09b6f0e, written before any test ran). Results, before and after the
  fixes: `seo/results/`.
- Fixes from that run (this commit): every title 50 to 60 characters and
  every description 150 to 160, uncut; experience pages titled and headed
  "<role> at <company>", with the role named in the first sentence; each
  page's first paragraph is a full sentence that names its subject; sources
  linked (company websites, MoMA for The Starry Night, Wikipedia for the
  orchid, Open Library or the publisher for every book); Article structured
  data for the experience and object pages; the Person node no longer points
  at a #webpage that deep pages do not define; a breadcrumb on project pages;
  book covers preloaded with high priority; build assets named after their
  source files; decorative images hidden from assistive tech; the static home
  page carries the Contact heading the page shows; a visible "By Bhavye
  Thakkar" line on the story, library and book pages.
- f820219: crawler text, llms.txt and the Person schema lead with who Bhavye
  Thakkar is; old About line replaced; quick answers for AI assistants in
  llms.txt.
- d422b6b: Unispace story back in the formal register with the AI Researcher
  role; orchid and Starry Night titles lead with "Blue Orchid" and "Vincent van
  Gogh"; Unispace and NotionMind linked to their own sites in the schema.

## 2026-11-26

- a8c090f: Netlify copies get Vercel's cache and security headers; both name
  spellings, "portfolio" and SSIT in every page's text; Unispace, NotionMind
  and SSIT tied to the Person in structured data.
- b90f34f: "Portfolio" and both spellings in the home title, description,
  share cards, schema and footer; bhavyethakkar.netlify.app folded into the
  mirrors.

## 2026-11-24

- 08ff596: Screaming Frog findings fixed; every build gated on
  `scripts/seo-check.mjs`; the live site checked after each deploy
  (`.github/workflows/deploy.yml`, with IndexNow).

## 2026-10-26 and earlier

- aace97e (10-26): route pages replace the body fallback, not the head's
  preloader noscript.
- ada9a26 (10-25): SEO fixes.
- e882763 (10-21): 404.html with its own title, noindex, no canonical.
- 1fa2a60 (10-21): one canonical host.
- f0287e6 (09-14): vercel.json and sitemap fixes.
- 34cbb7e (09-09): Search Console verification for bhavye.vercel.app.
- ee8b6e2 (08-29): 404 page, breadcrumbs, the Starry Night page.
- 04eb526 (08-28): sitemap and llms.txt.
