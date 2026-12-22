# SEO change log

What changed for search and AI answers, and when, so a later ranking or
Search Console change can be traced to a cause (owner's checklist: "note down
what you changed and when"). Dates are commit dates; the hash is the commit.
Newest first. Entries before 2026-12-06 were written from the git history.

## 2026-12-22

- /experience/unispace: names the Unispace Group and Medhaansh at Shela
  Extension.

## 2026-12-20

- Home: the title says "3D Portfolio" (60 characters), the About line says
  "this 3D portfolio" and "Many people write my name as Bhavya."
- Every page's text says "3D portfolio" (before: one hidden description), and the
  footer shows it next to the name.
- /experience/notionmind: titled "NotionMind Internship Experience, Ahmedabad",
  a "What is NotionMind?" chapter, question headings with the answer first, and
  the line that tells it from NotionMindz Technology.
- /experience/unispace: titled "AI Researcher at Unispace Ahmedabad (Real
  Estate)" and a "What is Unispace?" chapter that tells it from the global firm.
- seo-check fails the build if a page loses the phrase "3D portfolio".
- The 404 page is the game again: the yard's letters read 404 over NOT FOUND,
  with a line that the page does not exist and a link home. It is still a 404
  status, titled "Page not found", so nothing about indexing changes.

## 2026-12-18

- /project/monday: both clips re-made to explain themselves, with a caption on
  every beat: a 37-second tour of the whole app (the file drop, Home's
  Verified tasks, Ctrl+Space from any app, a watched Claude Code session,
  SAFE / ASK / BLOCK, AI limits) and the 20-second file-drop clip, each
  landscape on desktop with a vertical cut for phones, both looping without a
  seam. New alt texts describe them; the photo captions now say what each
  picture shows. New card art and share image (`/meta/monday.jpg`).
- llms.txt: the Monday file-drop answer points at the captioned clip and tour.
- The home page's empty project slot is now "Start a project with me" (an
  email link); the reserved project-03…05 placeholders were removed (they had
  no routes or sitemap entries).
- The opening walk is an entrance, not a loader (the page shows as the door
  clears, the room builds behind it): first content no longer waits on the
  3D room's files.

## 2026-12-12

- /project/monday: a "Drop a file on the notch" section (what Monday offers
  for each kind of file, checked against its code) and a 20-second portrait
  reel of it; both reach the crawler HTML (h2 + figcaption). llms.txt gets a
  matching quick answer ("What does Monday do with a file?") and a sentence
  in the Monday entry; the sitemap dates /project/monday 2026-12-12.
- Pictures no longer wait to be scrolled to: project pages, the next-project
  card and every library cover download with their page; the home project
  cards load eagerly at low priority, after the room. The offline-cache
  backfill stopped re-downloading whole videos after load.
- The checklist re-run (`seo/results/after-2026-12-12.json`) found one new
  failure, C6: the home page's first paragraph had grown to 68 words with the
  education line (9b61629). Education is now its own paragraph; the lead is
  35 words.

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
