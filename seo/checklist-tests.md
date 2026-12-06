# SEO checklist: test cases (frozen)

Written on 2026-12-06 from the owner's document `website_SEO_checklist.docx`,
before any test was run, and committed on its own so the history shows the
criteria were not changed afterwards. Every checklist line has at least one
test below, numbered by section. The runner (`scripts/seo-checklist.mjs`) and
the browser and phone steps implement these criteria; if the runner has a bug,
the runner is fixed, never the criterion.

## Rules for every test

- **Target.** The live site, `https://bhavye.vercel.app` (canonical host), plus
  the four Netlify copies where a test names them: `bhavyethakkar`,
  `thakkarbhavya`, `bhavyathakkar`, `thakkarbhavye` `.netlify.app`.
- **Page set.** "Every page" means every `<loc>` in the live `sitemap.xml`.
  "Static HTML" is the HTML the server sends, with no JavaScript run: what most
  crawlers and AI bots read. "Rendered" means the same page after JavaScript,
  in Chrome.
- **Rendered sample.** One page per kind of route: `/`, `/experience/unispace`,
  `/object/starry-night`, `/project/garbacircle`, `/library`,
  `/library/white-nights`.
- **Results.** PASS (every part measured and met), FAIL (any measured part
  missed), BLOCKED (a part cannot be measured by me: needs the owner's account,
  device or a tool I cannot use; never counted as a pass), N/A (the checklist's
  own skip condition holds, and that condition is itself checked). A test with
  a failed part is FAIL even if other parts are BLOCKED.
- **No softening.** A threshold is met or it is not. No rounding in the site's
  favour, no "close enough", no excluding a page because it is awkward.
  Exemptions are only the ones written into a test below.

## 1. Technical

**T1 PageSpeed Insights, green on LCP, INP and CLS.**
Run pagespeed.web.dev (the checklist's tool) on `/`, `/experience/unispace` and
`/library/white-nights`, mobile and desktop (6 runs). PASS needs, in every run:
lab LCP ≤ 2.5 s, lab CLS ≤ 0.1, lab Total Blocking Time ≤ 200 ms (the lab
stand-in for INP), and field data (Chrome UX Report) for the URL or origin
showing LCP, INP and CLS all "Good". No field data = that part is BLOCKED.

**T2 Checked on an actual phone.**
On a physical Android phone in Chrome (the owner's phone over USB), load `/`,
`/experience/unispace` and `/library/white-nights`. PASS needs on each page:
no horizontal scroll (`scrollWidth ≤ innerWidth`), every visible text ≥ 12 px,
largest-contentful-paint ≤ 2.5 s and cumulative layout shift ≤ 0.1 from the
page's own PerformanceObserver. Browser resizing or device emulation does not
count. No phone connected = BLOCKED.

**T3 HTTPS on every page, no mixed content.**
(a) every sitemap URL is `https://`; (b) `http://` on the canonical host and on
each Netlify copy answers one 301/308 hop to the `https://` URL; (c) the
canonical host sends `Strict-Transport-Security` with `max-age ≥ 31536000`;
(d) no `http://` URL in any `src`, `href`, `srcset`, `poster`, `action`,
`content` (meta) attribute or CSS `url()` in the static HTML of every page or in
the live CSS files (exempt: `xmlns` namespace values, which are never fetched);
(e) no "Mixed Content" console message on the rendered sample.

**T4 sitemap.xml created and submitted (Search Console and Bing).**
(a) `/sitemap.xml` answers 200 and parses as XML; (b) every `<loc>` is on the
canonical host, answers 200 with no redirect, its canonical tag equals the
`<loc>`, and it is not `noindex` (meta robots or `X-Robots-Tag`); (c) every
`<lastmod>` is a valid date and not after the test date; (d) every internal
page reachable by links from the home page's static HTML, answering 200 and
indexable, is in the sitemap; (e) robots.txt names the sitemap; (f) submitted
in Google Search Console: owner evidence needed, else BLOCKED; (g) submitted
in Bing Webmaster Tools: owner evidence needed, else BLOCKED.

**T5 robots.txt blocks nothing important.**
(a) `/robots.txt` answers 200 as `text/plain` on the canonical host and every
Netlify copy; (b) for Googlebot, Bingbot, GPTBot, OAI-SearchBot, ClaudeBot,
PerplexityBot and Google-Extended, under RFC 9309 longest-match rules, every
sitemap URL and every same-host script, stylesheet, image, font and model file
the home page's static HTML references is allowed; (c) the file contains only
`User-agent`, `Allow`, `Disallow`, `Sitemap` lines, comments and blank lines.

**T6 Canonical tags on duplicates and URL variations.**
For every sitemap URL: (a) exactly one `<link rel="canonical">`, absolute,
https, equal to the `<loc>`; (b) `<url>/` (trailing slash, non-root) answers one
301/308 hop to `<url>`; (c) `<url>.html` answers one 301/308 hop to `<url>`;
(d) `<url>?utm_source=test` answers 200 with canonical `<url>`; (e) the
upper-case path (`/LIBRARY`) does not answer 200 with a canonical to itself.
For each Netlify copy: (f) `/` and `/library/white-nights` answer 200 with the
canonical pointing at the same path on `https://bhavye.vercel.app`.

**T7 No broken links or 404s, 301 redirects, no chains.**
(a) every internal `<a href>` in the static HTML of every page answers 200
directly (an internal link that answers a redirect is a FAIL: link to the final
URL); (b) every external link answers < 400 within at most one redirect hop
(a host that refuses bots, e.g. LinkedIn's 999, is BLOCKED for that link);
(c) a made-up URL answers 404 and carries `noindex`; (d) every redirect rule in
`vercel.json` answers a single 301/308 hop to a URL that answers 200.

**T8 Short, readable URLs.**
Every sitemap path: lower case; segments of `a-z`, `0-9` and single hyphens
only (no underscores, no file extension, no query string); no segment made of
digits only; at most 3 segments; at most 60 characters.

**T9 Schema markup where it fits.**
For every sitemap page: (a) every JSON-LD block parses; (b) every `@type`
exists in the current schema.org vocabulary; (c) every property is defined for
its node's type or one of the type's supertypes, per schema.org; (d) every
bare `{"@id": …}` reference resolves to a node defined on the same page;
(e) a primary entity describes the page's main content, beyond
BreadcrumbList/WebPage/WebSite (home: Person; experience: an Article or a role
entity; object: an Article or the artwork/plant; library: ItemList or
CollectionPage; book: Book; project: CreativeWork or SoftwareApplication);
(f) every non-home page has a BreadcrumbList whose last item URL equals its
canonical; (g) FAQPage, Review, Product or LocalBusiness appear only where the
matching content is visible on the page.

**T10 Hreflang if more than one language.**
N/A only if verified: every page has `<html lang="en">`, the app ships English
strings only, and no page serves another language. If any other language is
served, PASS needs a complete, reciprocal hreflang set.

**T11 Google can see the content of a JavaScript-heavy site.**
(a) Search Console URL Inspection > View crawled page for `/`,
`/experience/unispace`, `/library/white-nights`: owner evidence needed, else
BLOCKED. (b) For the rendered sample, the static HTML contains the same
`<title>`, the same `<h1>` text and every `<h2>` text that the rendered page
shows.

## 2. On each page

**P1 One main topic per page.** On every page the title's lead phrase (text
before the first ` | `) contains the `<h1>` text, or the `<h1>` contains the
lead phrase (case and punctuation ignored); no two pages share a lead phrase.

**P2 Unique title, 50 to 60 characters.** Every `<title>` is unique and 50 to
60 characters long (inclusive, entities decoded). On the rendered sample,
`document.title` equals the static title.

**P3 Meta description, 150 to 160 characters.** Every meta description is
unique, 150 to 160 characters long (inclusive), and not cut off (does not end
in `…` or `...`). On the rendered sample it equals the static one.

**P4 One H1, then H2 and H3 in order.** In the static HTML of every page and in
the rendered DOM of the sample: exactly one `<h1>` in the document, the first
heading inside `<main>` is that `<h1>`, and no heading is more than one level
deeper than the heading before it.

**P5 Keyword in title, H1, first paragraph, body; no stuffing.** Keyword = the
`<h1>` text without a leading "The " (home: "Bhavye Thakkar"). It appears in
the title, in the first `<p>` inside `<main>` of the static HTML, and its
density in the static main text is ≤ 3% (occurrences × keyword words ÷ words).

**P6 Images compressed, WebP, proper file names.** Every image the static HTML
of every page or the rendered sample references (`img`, `srcset`,
`picture source`, `og:image`): (a) WebP, AVIF or SVG (exempt: `og:image` /
`twitter:image`, kept JPEG for share previews; icons the platform requires as
PNG/ICO); (b) ≤ 200 KB transferred; (c) a descriptive file name: the name
without extension or size suffix contains 3+ letters in a row, is not an
8-character build hash, and does not start like `IMG_1234`, `DSC…`, `PXL…`,
`photo1`, `screenshot2`.

**P7 Alt text that describes the image.** Every `<img>` (static, every page;
rendered sample) has an `alt`. A non-empty alt is ≥ 5 characters, is not a file
name, is not just "image"/"photo"/"picture"/"logo", and is not shared with a
different image on the same page. `alt=""` is allowed only when the image or an
ancestor has `aria-hidden="true"` or `role="presentation"`/`"none"`.

**P8 Internal links with proper anchor text.** Every internal `<a>` (static,
every page; rendered sample) has an accessible name (text, `aria-label`, or an
image's alt) of ≥ 2 characters that is not "click here", "here", "read more",
"learn more", "more", "link" or "this". Every sitemap page is linked from at
least 2 other pages' static HTML.

**P9 Open Graph tags.** Every page has `og:title`, `og:description`,
`og:type`, `og:url`, `og:image`, `og:image:alt` and `twitter:card`; `og:url`
equals the canonical; on every non-home page `og:title` and `og:description`
differ from the home page's; every `og:image` is absolute https, answers 200
as `image/*`, is at least 1200×630 px and at most 300 KB (WhatsApp's preview
limit).

## 3. Content

**C1 Each page answers what the searcher wants.** Judged, not scripted: for
each kind of page I write down the query its title targets and quote the first
100 words of its static main text, and say whether those words answer it.
Recorded as JUDGED PASS or JUDGED FAIL with the quote.

**C2 Who wrote it: name, short bio, real experience.** Every non-home page's
static HTML shows the name "Bhavye Thakkar" in visible text, links to `/`, and
has a one-line bio containing "AI Researcher"; every Article, CreativeWork or
Book node that presents his writing names him as `author` or `creator`. The
rendered sample shows his name on screen.

**C3 Sources cited for stats and claims.** Every page that states third-party
facts (object pages: the painting's date and museum, the plant's species and
colour; book pages: author, year, page count; experience pages: what the
company does) links to at least one source for them (the museum, Open Library
or the publisher, the company's own site, an encyclopedia). First-person claims
about his own work (for example the 37% figure) are first-party and exempt.

**C4 No thin pages.** Every indexable page has ≥ 200 words of main content in
its static HTML, counting the text in `<main>` without navigation,
breadcrumbs, the footer credit line, and list items that are only a link. A
failing page must be updated, merged or deleted (noindex and out of the
sitemap) before this passes.

**C5 Topic clusters: a hub plus pages linking back.** In static HTML: `/library`
links to every book page and every book page links to `/library`; the home page
links to every experience, project and object page; each of those links back
to `/` (or a `/#section` of it).

**C6 Short, direct answer near the top.** On every page, the first `<p>` after
the `<h1>` in static `<main>` is 12 to 60 words, ends with `.`, `!` or `?`, and
contains the P5 keyword.

**C7 Mix of formats.** The site offers at least 3 of: a guide or article of
≥ 800 words on one page, a visible FAQ section, a comparison, a video.

## 4. Off-site

**O1 Backlinks from relevant sites.** Needs a backlink index (Ahrefs, Moz,
Search Console Links). None is available to me: BLOCKED.

**O2 Social profiles active and linked to the site.** (a) GitHub profile
`blog` field is the site, and the profile README links to it; (b) GitHub shows
public activity in the last 30 days; (c) the site's static home page and
`Person.sameAs` link to GitHub, LinkedIn and X; (d) LinkedIn and X link back
to the site: cannot be read without a login, BLOCKED unless the owner confirms.

**O3 Spammy backlinks watched.** Needs Search Console Links or a backlink
tool: BLOCKED.

## 5. Local

**L1 to L5 (Business Profile, NAP, reviews, directories, location pages).**
N/A only if verified that the site offers no service to a specific area: no
LocalBusiness or service-area markup, no address or phone for a business, no
"serving <city>" offer. The checklist says to skip local in that case.

## 6. User experience

**U1 Things found in 2 to 3 clicks.** Breadth-first over internal links in the
static HTML from `/`: every sitemap URL is at most 3 clicks deep. The rendered
home page's header has at most 7 top-level links.

**U2 Breadcrumbs on deeper pages.** Every page with 2+ path segments has a
visible breadcrumb navigation in the rendered DOM (sample) and a BreadcrumbList
in JSON-LD (every page) whose item URLs answer 200 (fragment removed).

**U3 No annoying pop-ups, especially on mobile.** Rendered sample in Chrome at
390×844: (a) no dialog, modal, cookie, consent or newsletter element is visible
without a user action within 5 s after the load event; (b) 2 s after the load
event, no fixed or sticky element other than the site header covers ≥ 30% of
the viewport.

**U4 Readable text, contrast, keyboard.** Rendered sample: (a) every visible
text ≥ 12 px at 390 px wide; (b) every visible text element whose background
can be computed (nearest opaque ancestor colour) meets WCAG AA contrast (4.5:1,
or 3:1 at ≥ 24 px or ≥ 18.66 px bold); text over the 3D canvas with no opaque
background is BLOCKED for that element; (c) on `/`, 25 real Tab presses each
move focus to an on-screen element with a visible focus style (outline or box
shadow), no element has a positive `tabindex`, and nothing focusable sits
inside `aria-hidden="true"`.

## 7. Tracking

**K1 Search Console and GA4 set up and connected.** (a) Search Console
ownership is proven on the live site (verification meta tag or file);
(b) a GA4 tag (`gtag.js` with a `G-` ID, or Google Tag Manager) is on every
page and allowed by the Content-Security-Policy; (c) GA4 linked to Search
Console: owner evidence needed, else BLOCKED.

**K2 Full audit with a crawler.** A Screaming Frog crawl of the live site is
run on the test date and its export saved; PASS if it completes and finds no
4xx/5xx internal URL, no non-indexable sitemap URL and no page missing a title,
description or H1.

**K3 Rankings, CTR and indexing errors checked.** (a) Rankings for the owner's
names checked on the test date in Google and Bing and recorded; (b) CTR and
indexing errors need Search Console: BLOCKED unless the owner provides them.

**K4 Changes written down with dates.** The repository holds a dated SEO change
log listing what changed and when.
