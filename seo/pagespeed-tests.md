# PageSpeed Insights: test cases (frozen)

Written on 2026-12-06, before the baseline run, for the owner's request "now
do this for PageSpeed Insights, https://bhavye.vercel.app". Committed on its
own so the history shows the criteria were not changed afterwards. The same
result rules as `seo/checklist-tests.md` apply: PASS (every part measured and
met), FAIL (any measured part missed), BLOCKED (cannot be measured by me,
never a pass), N/A (not used here).

## How every test is measured

- **Tool:** pagespeed.web.dev, the Lighthouse version it serves on the day,
  URL `https://bhavye.vercel.app/` exactly.
- **Runs:** 3 separate analyses, each read on both tabs, Mobile and Desktop:
  6 reports. A test passes only if **every one of the 6 reports** meets it
  (no best-of, no median, no re-running until it passes). If an analysis
  errors, it is repeated and the error is recorded.
- **Colours are PageSpeed's own.** "Green" means the colour PageSpeed gives the
  score or metric (score ≥ 90, or the metric rated good), not a threshold I
  pick.

## Tests

**PS1 Performance score green.** Performance score ≥ 90 in all 6 reports.

**PS2 Every lab metric green.** First Contentful Paint, Largest Contentful
Paint, Total Blocking Time, Cumulative Layout Shift and Speed Index each shown
green in all 6 reports.

**PS3 Real-user data passes.** The "Discover what your real users are
experiencing" section shows field data (URL or origin) and the Core Web Vitals
assessment is "Passed" (LCP, INP and CLS good), on Mobile and Desktop. No
field data = BLOCKED.

**PS4 Accessibility 100.** Accessibility score 100 in all 6 reports.

**PS5 Best Practices.** (a) Best Practices score 100 in all 6 reports.
(b) Nothing listed under the Trust and Safety group (for example "Ensure CSP
is effective against XSS attacks", "Ensure proper origin isolation with COOP",
"Mitigate DOM-based XSS with Trusted Types"), in all 6 reports, even though
PageSpeed does not count those items in the score.

**PS6 SEO 100.** SEO score 100 in all 6 reports.

**PS7 Agentic Browsing.** Every Agentic Browsing check passes (for example
3/3) in all 6 reports.

**PS8 No open insight or diagnostic.** In all 6 reports, the Performance
section lists no insight or diagnostic outside "Passed audits" (each listed
item, with or without an estimated saving, is a failure of this test).

**PS9 No console errors and no failed requests.** Best Practices' "Browser
errors were logged to the console" and "Issues were logged in the Chrome
DevTools Issues panel" are not listed as failing in any of the 6 reports.
