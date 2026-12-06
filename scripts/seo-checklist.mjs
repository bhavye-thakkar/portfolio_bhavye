/**
 * Runs the scripted parts of seo/checklist-tests.md against the live site.
 *
 *   node scripts/seo-checklist.mjs <label> [--chrome <path>] [--port 9223]
 *
 * Writes seo/results/<label>.json. The criteria live in checklist-tests.md and
 * were frozen before this file existed; a fix here may correct how a criterion
 * is measured, never what it demands. Parts that need the owner's accounts, the
 * phone or PageSpeed Insights are recorded by hand in the report, not here.
 *
 * Zero dependencies: Node 22 (fetch, WebSocket) and a local Chrome, whose own
 * HTML parser (DOMParser) reads the static pages and whose renderer runs the
 * rendered sample.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const LABEL = process.argv[2] ?? "run";
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const CHROME = arg("--chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe");
const PORT = Number(arg("--port", "9223"));
const PROFILE = path.resolve("node_modules/.cache/claude-qa/chrome-profile-seo-checklist");
const ORIGIN = "https://bhavye.vercel.app";
const MIRRORS = ["bhavyethakkar", "thakkarbhavya", "bhavyathakkar", "thakkarbhavye"].map((n) => `https://${n}.netlify.app`);
const SAMPLE = ["/", "/experience/unispace", "/object/starry-night", "/project/garbacircle", "/library", "/library/white-nights"];
const TODAY = new Date().toISOString().slice(0, 10);
const OWNER_HOSTS = ["github.com", "www.linkedin.com", "linkedin.com", "in.linkedin.com", "x.com", "twitter.com", "drive.google.com"];
const GENERIC_ANCHORS = ["click here", "here", "read more", "learn more", "more", "link", "this"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── results ──────────────────────────────────────────────────────────────
const results = {};
const part = (id, name, status, detail = []) => {
  (results[id] ??= { parts: [] }).parts.push({ name, status, detail: [].concat(detail).slice(0, 60) });
};
const judge = (id) => {
  const parts = results[id]?.parts ?? [];
  if (parts.some((p) => p.status === "FAIL")) return "FAIL";
  if (parts.some((p) => p.status === "BLOCKED")) return "BLOCKED";
  if (parts.length && parts.every((p) => p.status === "N/A")) return "N/A";
  return parts.length ? "PASS" : "NOT RUN";
};
const check = (id, name, failures, blocked = []) =>
  part(id, name, failures.length ? "FAIL" : blocked.length ? "BLOCKED" : "PASS", failures.length ? failures : blocked);

// ── HTTP (Node: real status codes and headers, no redirect following) ────
const get = async (url, { method = "GET", ua } = {}) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method,
        redirect: "manual",
        signal: AbortSignal.timeout(25_000),
        headers: { "user-agent": ua ?? "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36 seo-checklist" },
      });
      const body = method === "HEAD" ? "" : await res.text().catch(() => "");
      return { status: res.status, headers: res.headers, body, location: res.headers.get("location") };
    } catch (error) {
      if (attempt === 2) return { status: 0, headers: new Headers(), body: "", error: String(error.cause?.code ?? error.message) };
      await sleep(1500);
    }
  }
};
const getBytes = async (url) => {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(25_000) });
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, type: res.headers.get("content-type") ?? "", bytes: buf };
  } catch (error) {
    return { status: 0, type: "", bytes: Buffer.alloc(0), error: String(error.message) };
  }
};
const pool = async (items, n, fn) => {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }));
  return out;
};
/** Follow redirects by hand, counting hops. */
const follow = async (url, max = 5) => {
  const hops = [];
  let current = url;
  for (let i = 0; i <= max; i++) {
    const res = await get(current);
    if (res.status >= 300 && res.status < 400 && res.location) {
      hops.push(res.status);
      current = new URL(res.location, current).href;
      continue;
    }
    return { final: current, status: res.status, hops, res };
  }
  return { final: current, status: -1, hops };
};

// ── Chrome over CDP ──────────────────────────────────────────────────────
const launchChrome = async () => {
  fs.mkdirSync(PROFILE, { recursive: true });
  const child = spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio",
    "--enable-unsafe-swiftshader", "--window-size=1366,768",
  ], { stdio: "ignore", detached: false });
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/json/version`);
      return child;
    } catch {
      await sleep(500);
    }
  }
  throw new Error("Chrome did not start");
};
const openTab = async () => {
  const info = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id !== undefined) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (p) msg.error ? p.reject(new Error(`${p.method}: ${msg.error.message}`)) : p.resolve(msg.result);
    } else for (const fn of listeners.get(msg.method) ?? []) fn(msg.params);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const myId = ++id;
      pending.set(myId, { method, resolve, reject });
      ws.send(JSON.stringify({ id: myId, method, params }));
    });
  const on = (method, fn) => listeners.set(method, [...(listeners.get(method) ?? []), fn]);
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, on, evaluate, close: () => fetch(`http://127.0.0.1:${PORT}/json/close/${info.id}`).catch(() => {}) };
};

/**
 * Runs in Chrome: parses one static HTML document with DOMParser and returns
 * the facts every test reads. Plain function, serialised with toString().
 */
function extractStatic(html, base) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const abs = (u) => { try { return new URL(u, base).href; } catch { return null; } };
  const text = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? []).length;
  const main = doc.querySelector("#app main") ?? doc.querySelector("main");
  const meta = (sel) => doc.querySelector(sel)?.getAttribute("content") ?? null;
  const name = (a) => {
    const label = a.getAttribute("aria-label");
    if (label) return label.trim();
    const t = text(a);
    if (t) return t;
    return [...a.querySelectorAll("img[alt]")].map((i) => i.getAttribute("alt").trim()).join(" ").trim();
  };
  // Main content for word counts: no nav, no breadcrumbs, no credit line, no link-only list items.
  let mainText = "";
  if (main) {
    const clone = main.cloneNode(true);
    clone.querySelectorAll("nav, [aria-label*='readcrumb' i], .breadcrumbs, script, style, noscript").forEach((n) => n.remove());
    clone.querySelectorAll("p").forEach((p) => { if (/also spelled Bhavya Thakkar/.test(p.textContent)) p.remove(); });
    clone.querySelectorAll("li").forEach((li) => {
      const links = li.querySelectorAll("a");
      if (links.length === 1 && text(links[0]) === text(li)) li.remove();
    });
    mainText = text(clone);
  }
  const headings = main ? [...main.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) => ({ level: +h.tagName[1], text: text(h) })) : [];
  const h1 = doc.querySelector("h1");
  let firstPAfterH1 = null;
  if (main && h1) {
    const all = [...main.querySelectorAll("h1, p")];
    const i = all.indexOf(h1);
    firstPAfterH1 = all.slice(i + 1).find((n) => n.tagName === "P");
  }
  const attrHttp = [];
  for (const el of doc.querySelectorAll("*")) {
    for (const at of ["src", "href", "srcset", "poster", "action", "content", "data"]) {
      const v = el.getAttribute(at);
      if (v && /(^|[\s,])http:\/\//i.test(v)) attrHttp.push(`<${el.tagName.toLowerCase()} ${at}="${v.slice(0, 80)}">`);
    }
    const style = el.getAttribute("style");
    if (style && /url\(\s*['"]?http:\/\//i.test(style)) attrHttp.push(`style url(http://…) on <${el.tagName.toLowerCase()}>`);
  }
  for (const s of doc.querySelectorAll("style")) if (/url\(\s*['"]?http:\/\//i.test(s.textContent)) attrHttp.push("inline <style> url(http://…)");
  const imgs = [...doc.querySelectorAll("img")].map((img) => ({
    src: abs(img.getAttribute("src") ?? ""),
    srcset: img.getAttribute("srcset"),
    alt: img.hasAttribute("alt") ? img.getAttribute("alt") : null,
    decorativeOk: !!img.closest("[aria-hidden='true'], [role='presentation'], [role='none']"),
  }));
  const sources = [...doc.querySelectorAll("picture source[srcset]")].map((s) => s.getAttribute("srcset"));
  return {
    lang: doc.documentElement.getAttribute("lang"),
    title: doc.title,
    titleCount: doc.querySelectorAll("title").length,
    description: meta("meta[name='description']"),
    robots: meta("meta[name='robots']"),
    canonicals: [...doc.querySelectorAll("link[rel='canonical']")].map((l) => l.getAttribute("href")),
    hreflang: doc.querySelectorAll("link[hreflang]").length,
    og: Object.fromEntries(["og:title", "og:description", "og:type", "og:url", "og:image", "og:image:alt"].map((k) => [k, meta(`meta[property='${k}']`)])),
    twitterCard: meta("meta[name='twitter:card']"),
    twitterImage: meta("meta[name='twitter:image']"),
    gsc: !!doc.querySelector("meta[name='google-site-verification']"),
    ga4: /googletagmanager\.com\/(gtag\/js\?id=G-|gtm\.js)/.test(html),
    h1Count: doc.querySelectorAll("h1").length,
    h1: text(h1),
    mainHasH1First: main ? main.querySelector("h1,h2,h3,h4,h5,h6")?.tagName === "H1" : false,
    headings,
    allH2: [...doc.querySelectorAll("h2")].map(text),
    firstP: text(main?.querySelector("p")),
    firstPAfterH1: text(firstPAfterH1),
    mainText,
    mainWords: words(mainText),
    bodyText: text(doc.body),
    links: [...doc.querySelectorAll("a[href]")].map((a) => ({ href: abs(a.getAttribute("href")), raw: a.getAttribute("href"), name: name(a) })),
    imgs,
    sources,
    jsonld: [...doc.querySelectorAll("script[type='application/ld+json']")].map((s) => s.textContent),
    attrHttp,
    assets: [
      ...[...doc.querySelectorAll("script[src]")].map((s) => abs(s.getAttribute("src"))),
      ...[...doc.querySelectorAll("link[rel='stylesheet'][href], link[rel='modulepreload'][href], link[rel='preload'][href], link[rel='icon'][href], link[rel='apple-touch-icon'][href], link[rel='manifest'][href]")].map((l) => abs(l.getAttribute("href"))),
      ...[...doc.querySelectorAll("img[src]")].map((i) => abs(i.getAttribute("src"))),
    ],
    hasVideo: !!doc.querySelector("video"),
    localSignals: [...doc.querySelectorAll("a[href^='tel:']")].length,
  };
}

/** Runs in Chrome on a rendered page; returns the rendered facts. */
function extractRendered() {
  const text = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const visible = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const main = document.querySelector("main");
  const headingsDoc = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")];
  const headingsMain = main ? [...main.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) => ({ level: +h.tagName[1], text: text(h) })) : [];
  const name = (a) => {
    const label = a.getAttribute("aria-label");
    if (label) return label.trim();
    const by = a.getAttribute("aria-labelledby");
    if (by) return by.split(/\s+/).map((id) => text(document.getElementById(id))).join(" ").trim();
    const t = text(a);
    if (t) return t;
    return [...a.querySelectorAll("img[alt]")].map((i) => i.getAttribute("alt").trim()).join(" ").trim();
  };
  // Text elements: elements with a direct, non-empty text node.
  const textEls = [...document.body.querySelectorAll("*")].filter(
    (el) => !["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName) &&
      [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && visible(el),
  );
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const over = (top, bottom) => ({
    r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1,
  });
  const canvases = [...document.querySelectorAll("canvas")].filter(visible).map((c) => c.getBoundingClientRect());
  const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const small = [];
  const lowContrast = [];
  const unverifiable = [];
  for (const el of textEls) {
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize);
    const label = `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/)[0] : ""} "${text(el).slice(0, 40)}"`;
    if (size < 12) small.push(`${label} ${size}px`);
    // Background: composite translucent layers until an opaque one; a gradient or image, or none at all over a canvas, is unverifiable.
    const layers = [];
    let node = el;
    let base = null;
    let blocked = null;
    while (node && node.nodeType === 1) {
      const s = getComputedStyle(node);
      if (s.backgroundImage && s.backgroundImage !== "none") { blocked = "background image/gradient"; break; }
      const c = parse(s.backgroundColor);
      if (c && c.a > 0) {
        if (c.a >= 1) { base = c; break; }
        layers.push(c);
      }
      node = node.parentElement;
    }
    const rect = el.getBoundingClientRect();
    if (!blocked && !base) blocked = "no opaque background";
    if (!blocked && (node === document.documentElement || node === document.body) && canvases.some((c) => intersects(c, rect))) blocked = "text over the 3D canvas";
    if (blocked) { unverifiable.push(`${label} (${blocked})`); continue; }
    let bg = base;
    for (const layer of layers.reverse()) bg = over(layer, bg);
    let fg = parse(cs.color) ?? { r: 0, g: 0, b: 0, a: 1 };
    if (fg.a < 1) fg = over(fg, bg);
    const [L1, L2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
    const ratio = (L1 + 0.05) / (L2 + 0.05);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) lowContrast.push(`${label} ${ratio.toFixed(2)}:1`);
  }
  const header = document.querySelector("header, [role='banner']");
  return {
    title: document.title,
    description: document.querySelector("meta[name='description']")?.getAttribute("content") ?? null,
    h1Count: document.querySelectorAll("h1").length,
    h1: text(document.querySelector("h1")),
    headingsMain,
    mainFirstIsH1: main ? main.querySelector("h1,h2,h3,h4,h5,h6")?.tagName === "H1" : false,
    hasMain: !!main,
    visibleH2: headingsDoc.filter((h) => h.tagName === "H2" && visible(h)).map(text),
    visibleH1: headingsDoc.filter((h) => h.tagName === "H1" && visible(h)).map(text),
    imgs: [...document.querySelectorAll("img")].map((img) => ({
      src: img.currentSrc || img.src, alt: img.hasAttribute("alt") ? img.getAttribute("alt") : null,
      decorativeOk: !!img.closest("[aria-hidden='true'], [role='presentation'], [role='none']"),
    })),
    links: [...document.querySelectorAll("a[href]")].filter((a) => new URL(a.href).origin === location.origin).map((a) => ({ href: a.href, name: name(a) })),
    breadcrumb: [...document.querySelectorAll("nav[aria-label*='readcrumb' i], [aria-label*='readcrumb' i]")].filter(visible).map(text),
    headerLinks: header ? [...header.querySelectorAll("a[href], button")].filter(visible).length : null,
    nameVisible: textEls.some((el) => /Bhavye Thakkar/.test(el.textContent)),
    video: [...document.querySelectorAll("video")].length,
    small, lowContrast, unverifiable,
    positiveTabindex: [...document.querySelectorAll("[tabindex]")].filter((e) => +e.getAttribute("tabindex") > 0).map((e) => e.tagName),
    focusableInHidden: [...document.querySelectorAll("[aria-hidden='true'] :is(a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1']))")]
      .filter((e) => !e.disabled).map((e) => `${e.tagName.toLowerCase()} ${text(e).slice(0, 30)}`),
  };
}

/** Runs in Chrome: overlays covering the viewport, and dialog-like elements. */
function overlays() {
  const vw = innerWidth, vh = innerHeight;
  const out = [];
  const dialogs = [];
  for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el);
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if ((cs.position === "fixed" || cs.position === "sticky") && !el.closest("header, [role='banner']") && el.tagName !== "CANVAS") {
      const w = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
      const h = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      const share = (w * h) / (vw * vh);
      if (share >= 0.3 && !out.some((o) => o.el.contains(el))) out.push({ el, label: `${el.tagName.toLowerCase()}#${el.id}.${String(el.className).split(" ")[0]} ${(share * 100).toFixed(0)}%` });
    }
    const id = `${el.id} ${typeof el.className === "string" ? el.className : ""}`;
    if ((el.matches("[role='dialog'], [role='alertdialog'], [aria-modal='true'], dialog[open]") || /(modal|popup|pop-up|newsletter|cookie|consent|subscribe)/i.test(id)) && r.width > 1 && r.height > 1)
      dialogs.push(`${el.tagName.toLowerCase()}#${el.id}.${String(el.className).split(" ")[0]}`);
  }
  return { covering: out.map((o) => o.label), dialogs };
}

/** Runs in Chrome after a Tab press: what has focus, and does it show it. */
function focusState() {
  const el = document.activeElement;
  if (!el || el === document.body) return { ok: false, what: "body (no focus target)" };
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 1;
  const shadow = cs.boxShadow && cs.boxShadow !== "none";
  const onScreen = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  const what = `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)}"`;
  return { ok: onScreen && (outline || shadow), what, onScreen, outline, shadow };
}

// ── schema.org vocabulary ────────────────────────────────────────────────
const loadVocab = async () => {
  const cache = path.resolve("node_modules/.cache/claude-qa/schemaorg-current-https.jsonld");
  if (!fs.existsSync(cache)) {
    const r = await getBytes("https://schema.org/version/latest/schemaorg-current-https.jsonld");
    if (r.status !== 200) throw new Error(`schema.org vocabulary: HTTP ${r.status}`);
    fs.writeFileSync(cache, r.bytes);
  }
  const graph = JSON.parse(fs.readFileSync(cache, "utf8"))["@graph"];
  const strip = (id) => id.replace(/^schema:/, "");
  const types = new Map();
  const props = new Map();
  const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  for (const node of graph) {
    const kinds = arr(node["@type"]);
    if (kinds.includes("rdfs:Class")) types.set(strip(node["@id"]), arr(node["rdfs:subClassOf"]).map((s) => strip(s["@id"])));
    if (kinds.includes("rdf:Property")) props.set(strip(node["@id"]), arr(node["schema:domainIncludes"]).map((s) => strip(s["@id"])));
  }
  const ancestors = (t, seen = new Set()) => {
    if (seen.has(t)) return seen;
    seen.add(t);
    for (const s of types.get(t) ?? []) ancestors(s, seen);
    return seen;
  };
  return { types, props, ancestors };
};

// ── main ─────────────────────────────────────────────────────────────────
const main = async () => {
  const sitemapRes = await get(`${ORIGIN}/sitemap.xml`);
  const locs = [...sitemapRes.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  const lastmods = [...sitemapRes.body.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1].trim());

  const chrome = await launchChrome();
  const tab = await openTab();
  await tab.send("Page.enable");
  await tab.send("Page.navigate", { url: `${ORIGIN}/robots.txt` });
  await sleep(2500);
  // Is the sitemap well-formed XML? Chrome's XML parser decides.
  const xmlOk = await tab.evaluate(`!new DOMParser().parseFromString(${JSON.stringify(sitemapRes.body)}, "application/xml").querySelector("parsererror")`);
  const parseHtml = (html, base) => tab.evaluate(`(${extractStatic.toString()})(${JSON.stringify(html)}, ${JSON.stringify(base)})`);

  // Every sitemap page, static.
  const pages = {};
  await pool(locs, 6, async (loc) => {
    const res = await get(loc);
    pages[loc] = { status: res.status, location: res.location, xRobots: res.headers.get("x-robots-tag"), type: res.headers.get("content-type"), html: res.body };
  });
  for (const loc of locs) pages[loc].facts = pages[loc].status === 200 ? await parseHtml(pages[loc].html, loc) : null;
  const home = pages[`${ORIGIN}/`].facts;
  const pathOf = (u) => new URL(u).pathname;
  const kindOf = (p) => (p === "/" ? "home" : p === "/library" ? "library" : p.startsWith("/library/") ? "book" : p.split("/")[1]);

  // ── T3 HTTPS ──
  check("T3", "(a) every sitemap URL is https", locs.filter((u) => !u.startsWith("https://")));
  {
    const bad = [];
    for (const host of [ORIGIN, ...MIRRORS]) {
      const http = host.replace("https://", "http://");
      const r = await get(`${http}/`);
      const target = r.location ? new URL(r.location, http).href : null;
      if (![301, 308].includes(r.status) || target !== `${host}/`) bad.push(`${http}/ -> ${r.status} ${r.location ?? ""}`);
      else {
        const second = await get(target);
        if (second.status !== 200) bad.push(`${target} answered ${second.status} after the first hop`);
      }
    }
    check("T3", "(b) http:// answers one 301/308 hop to https:// (canonical + 4 copies)", bad);
  }
  {
    const hsts = (await get(`${ORIGIN}/`)).headers.get("strict-transport-security") ?? "";
    const age = Number(hsts.match(/max-age=(\d+)/)?.[1] ?? 0);
    check("T3", "(c) Strict-Transport-Security max-age >= 31536000", age >= 31536000 ? [] : [`got "${hsts}"`]);
  }
  {
    const bad = [];
    for (const loc of locs) for (const hit of pages[loc].facts?.attrHttp ?? []) bad.push(`${pathOf(loc)} ${hit}`);
    const css = [...new Set(home.assets.filter((u) => u?.endsWith(".css")))];
    for (const u of css) {
      const r = await get(u);
      if (/url\(\s*['"]?http:\/\//i.test(r.body)) bad.push(`${u} has url(http://…)`);
    }
    check("T3", "(d) no http:// subresource or link in static HTML or live CSS", bad);
  }

  // ── T4 sitemap ──
  check("T4", "(a) sitemap.xml 200 and well-formed XML", [sitemapRes.status === 200 ? null : `HTTP ${sitemapRes.status}`, xmlOk ? null : "XML parse error"].filter(Boolean));
  {
    const bad = [];
    for (const loc of locs) {
      const p = pages[loc];
      if (!loc.startsWith(ORIGIN + "/")) bad.push(`${loc} not on the canonical host`);
      if (p.status !== 200) { bad.push(`${pathOf(loc)} answered ${p.status}`); continue; }
      if (p.facts.canonicals.length !== 1 || p.facts.canonicals[0] !== loc) bad.push(`${pathOf(loc)} canonical ${JSON.stringify(p.facts.canonicals)}`);
      if (/noindex/i.test(p.facts.robots ?? "") || /noindex/i.test(p.xRobots ?? "")) bad.push(`${pathOf(loc)} is noindex`);
    }
    check("T4", "(b) every <loc>: canonical host, 200 without redirect, self-canonical, indexable", bad);
  }
  check("T4", "(c) every <lastmod> a valid date, not after the test date",
    lastmods.filter((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || d > TODAY));

  // Crawl: BFS over static links from home, HTML pages on the canonical host.
  const depth = new Map([[`${ORIGIN}/`, 0]]);
  const inbound = new Map();
  const crawled = new Map();
  {
    const queue = [`${ORIGIN}/`];
    while (queue.length) {
      const url = queue.shift();
      let facts = pages[url]?.facts;
      let status = pages[url]?.status;
      let type = pages[url]?.type;
      let robots = facts?.robots;
      if (!pages[url]) {
        const res = await get(url);
        status = res.status;
        type = res.headers.get("content-type") ?? "";
        facts = status === 200 && /text\/html/.test(type) ? await parseHtml(res.body, url) : null;
        robots = facts?.robots ?? res.headers.get("x-robots-tag");
      }
      crawled.set(url, { status, type, robots, facts });
      if (!facts) continue;
      for (const link of facts.links) {
        if (!link.href) continue;
        const u = new URL(link.href);
        if (u.origin !== ORIGIN) continue;
        u.hash = "";
        const clean = u.href;
        if (clean !== url) (inbound.get(clean) ?? inbound.set(clean, new Set()).get(clean)).add(url);
        if (!depth.has(clean)) {
          depth.set(clean, depth.get(url) + 1);
          queue.push(clean);
        }
      }
    }
  }
  {
    const missing = [];
    for (const [url, c] of crawled) {
      if (c.status === 200 && /text\/html/.test(c.type ?? "") && !/noindex/i.test(c.robots ?? "") && !locs.includes(url)) missing.push(url);
    }
    check("T4", "(d) every indexable HTML page reachable from home is in the sitemap", missing);
  }
  const robots = await get(`${ORIGIN}/robots.txt`);
  check("T4", "(e) robots.txt names the sitemap", /^Sitemap:\s*https:\/\/bhavye\.vercel\.app\/sitemap\.xml\s*$/m.test(robots.body) ? [] : ["no Sitemap line for the live sitemap"]);

  // ── T5 robots.txt ──
  {
    const bad = [];
    for (const host of [ORIGIN, ...MIRRORS]) {
      const r = host === ORIGIN ? robots : await get(`${host}/robots.txt`);
      if (r.status !== 200 || !/^text\/plain/.test(r.headers.get("content-type") ?? "")) bad.push(`${host}/robots.txt ${r.status} ${r.headers.get("content-type")}`);
    }
    check("T5", "(a) robots.txt 200 text/plain on all five hosts", bad);
  }
  {
    // RFC 9309: pick the group for the agent (exact name, else *), then the longest matching rule; Allow wins a tie.
    const groups = [];
    let current = null;
    let lastWasAgent = false;
    const unknown = [];
    for (const raw of robots.body.split(/\r?\n/)) {
      const line = raw.replace(/#.*/, "").trim();
      if (!line) continue;
      const [key, ...rest] = line.split(":");
      const k = key.trim().toLowerCase();
      const v = rest.join(":").trim();
      if (k === "user-agent") {
        if (!lastWasAgent) groups.push((current = { agents: [], rules: [] }));
        current.agents.push(v.toLowerCase());
        lastWasAgent = true;
      } else {
        lastWasAgent = false;
        if (k === "allow" || k === "disallow") current?.rules.push({ allow: k === "allow", path: v });
        else if (k !== "sitemap") unknown.push(line);
      }
    }
    const rulesFor = (agent) => {
      const exact = groups.filter((g) => g.agents.includes(agent.toLowerCase()));
      return (exact.length ? exact : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
    };
    const toRe = (p) => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    const allowed = (agent, pth) => {
      let best = null;
      for (const r of rulesFor(agent)) {
        if (r.path === "" && !r.allow) continue;
        if (!toRe(r.path).test(pth)) continue;
        if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
      }
      return !best || best.allow;
    };
    const targets = [...locs.map(pathOf), ...new Set(home.assets.filter((u) => u && u.startsWith(ORIGIN)).map(pathOf))];
    const bad = [];
    for (const agent of ["Googlebot", "Bingbot", "GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"])
      for (const t of targets) if (!allowed(agent, t)) bad.push(`${agent} blocked from ${t}`);
    check("T5", `(b) ${targets.length} sitemap URLs and home-page assets allowed for 7 crawlers`, bad);
    check("T5", "(c) only User-agent/Allow/Disallow/Sitemap lines", unknown);
  }

  // ── T6 canonical + variations ──
  {
    const a = [], b = [], c = [], d = [];
    await pool(locs, 6, async (loc) => {
      const f = pages[loc].facts;
      if (!f || f.canonicals.length !== 1 || f.canonicals[0] !== loc) a.push(`${pathOf(loc)} ${JSON.stringify(f?.canonicals)}`);
      if (pathOf(loc) !== "/") {
        for (const [variant, list] of [[`${loc}/`, b], [`${loc}.html`, c]]) {
          const r = await get(variant);
          const target = r.location ? new URL(r.location, variant).href : null;
          if (![301, 308].includes(r.status) || target !== loc) list.push(`${pathOf(variant)} -> ${r.status} ${r.location ?? ""}`);
        }
      }
      const q = await get(`${loc}?utm_source=test`);
      const qf = q.status === 200 ? await parseHtml(q.body, loc) : null;
      if (q.status !== 200 || qf.canonicals[0] !== loc) d.push(`${pathOf(loc)}?utm_source=test -> ${q.status} canonical ${qf?.canonicals}`);
    });
    check("T6", "(a) one absolute https self-canonical on every page", a);
    check("T6", "(b) trailing-slash variant: one 301/308 hop to the clean URL", b);
    check("T6", "(c) .html variant: one 301/308 hop to the clean URL", c);
    check("T6", "(d) ?utm_source variant: 200 with canonical to the clean URL", d);
    const upper = await get(`${ORIGIN}/LIBRARY`);
    const uf = upper.status === 200 ? await parseHtml(upper.body, `${ORIGIN}/LIBRARY`) : null;
    check("T6", "(e) /LIBRARY does not answer 200 with a self-canonical", upper.status === 200 && uf?.canonicals[0] === `${ORIGIN}/LIBRARY` ? ["200 self-canonical"] : []);
    const bad = [];
    for (const host of MIRRORS) for (const p of ["/", "/library/white-nights"]) {
      const r = await get(`${host}${p}`);
      const f = r.status === 200 ? await parseHtml(r.body, `${host}${p}`) : null;
      if (r.status !== 200 || f.canonicals[0] !== `${ORIGIN}${p}`) bad.push(`${host}${p} -> ${r.status} canonical ${f?.canonicals}`);
    }
    check("T6", "(f) every Netlify copy: 200 with canonical to bhavye.vercel.app", bad);
  }

  // ── T7 links ──
  {
    const internal = new Map();
    const external = new Map();
    for (const loc of locs) for (const link of pages[loc].facts?.links ?? []) {
      if (!link.href || !/^https?:/.test(link.href)) continue;
      const u = new URL(link.href);
      u.hash = "";
      const map = u.origin === ORIGIN ? internal : external;
      (map.get(u.href) ?? map.set(u.href, new Set()).get(u.href)).add(pathOf(loc));
    }
    const badInt = [];
    await pool([...internal.keys()], 6, async (u) => {
      const r = await get(u, { method: "HEAD" });
      if (r.status !== 200) badInt.push(`${u.replace(ORIGIN, "")} -> ${r.status} ${r.location ?? ""} (linked from ${[...internal.get(u)].slice(0, 3).join(", ")})`);
    });
    check("T7", `(a) ${internal.size} internal link targets answer 200 directly`, badInt);
    const badExt = [], blockedExt = [];
    await pool([...external.keys()], 4, async (u) => {
      const f = await follow(u, 4);
      const from = [...external.get(u)].slice(0, 2).join(", ");
      if (f.status === 999 || f.status === 0 || f.status === 403 || f.status === 429) blockedExt.push(`${u} -> ${f.status}${f.res?.error ? " " + f.res.error : ""} (refuses bots, unverifiable)`);
      else if (f.status < 0 || f.status >= 400) badExt.push(`${u} -> ${f.status} (from ${from})`);
      else if (f.hops.length > 1) badExt.push(`${u} -> ${f.hops.length} redirect hops to ${f.final} (from ${from})`);
    });
    check("T7", `(b) ${external.size} external links answer < 400 within one hop`, badExt, blockedExt);
    const fake = await get(`${ORIGIN}/this-page-does-not-exist-${Date.now()}`);
    const ff = fake.body ? await parseHtml(fake.body, ORIGIN) : null;
    check("T7", "(c) a made-up URL answers 404 with noindex", [fake.status === 404 ? null : `status ${fake.status}`, /noindex/.test(ff?.robots ?? "") ? null : "no noindex"].filter(Boolean));
    const vercel = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
    const bad = [];
    for (const r of vercel.redirects ?? []) {
      const f = await follow(`${ORIGIN}${r.source}`);
      if (f.hops.length !== 1 || ![301, 308].includes(f.hops[0]) || f.status !== 200) bad.push(`${r.source}: hops ${JSON.stringify(f.hops)} final ${f.status}`);
    }
    check("T7", "(d) every vercel.json redirect: one 301/308 hop to a 200", bad);
  }

  // ── T8 URLs ──
  check("T8", "every sitemap path short, lower case, hyphenated, ≤3 segments, ≤60 chars",
    locs.map(pathOf).filter((p) => p !== "/" && (!/^(\/[a-z0-9]+(-[a-z0-9]+)*)+$/.test(p) || p.split("/").filter(Boolean).some((s) => /^\d+$/.test(s)) || p.split("/").filter(Boolean).length > 3 || p.length > 60))
      .map((p) => `${p} (${p.length} chars)`));

  // ── T9 schema ──
  {
    const vocab = await loadVocab();
    const parseErr = [], badType = [], badProp = [], badRef = [], noPrimary = [], badCrumb = [], untyped = [];
    const primary = {
      home: ["Person", "ProfilePage"], experience: ["Article", "OrganizationRole", "EmployeeRole", "Role", "Occupation"], object: ["Article", "VisualArtwork", "Painting", "CreativeWork"],
      library: ["ItemList", "CollectionPage"], book: ["Book"], project: ["CreativeWork", "SoftwareApplication"],
    };
    const richTypes = ["FAQPage", "Review", "Product", "LocalBusiness"];
    const richSeen = [];
    for (const loc of locs) {
      const f = pages[loc].facts;
      if (!f) continue;
      const p = pathOf(loc);
      const nodes = [];
      const ids = new Set();
      const refs = [];
      const walk = (v, inProp) => {
        if (Array.isArray(v)) return v.forEach((x) => walk(x, inProp));
        if (!v || typeof v !== "object") return;
        const keys = Object.keys(v).filter((k) => !k.startsWith("@"));
        if (v["@id"] && keys.length === 0 && !v["@type"]) { refs.push(v["@id"]); return; }
        if (v["@id"]) ids.add(v["@id"]);
        if (v["@graph"]) return walk(v["@graph"], inProp);
        const types = [].concat(v["@type"] ?? []);
        if (!types.length) { if (keys.length) untyped.push(`${p} node under "${inProp}" has no @type`); }
        else nodes.push(v);
        for (const t of types) if (!vocab.types.has(t)) badType.push(`${p} unknown @type ${t}`);
        if (types.length) {
          const allowedTypes = new Set(types.flatMap((t) => [...vocab.ancestors(t)]));
          for (const k of keys) {
            const dom = vocab.props.get(k);
            if (!dom) badProp.push(`${p} ${types.join("/")}.${k}: not a schema.org property`);
            else if (!dom.some((d) => allowedTypes.has(d))) badProp.push(`${p} ${types.join("/")}.${k}: not defined for ${types.join("/")}`);
          }
        }
        for (const k of keys) walk(v[k], k);
      };
      for (const block of f.jsonld) {
        try { walk(JSON.parse(block), "root"); } catch (e) { parseErr.push(`${p}: ${e.message}`); }
      }
      for (const r of refs) if (!ids.has(r)) badRef.push(`${p} @id ${r} not defined on the page`);
      const typesHere = new Set(nodes.flatMap((n) => [].concat(n["@type"])));
      const want = primary[kindOf(p)] ?? [];
      if (!want.some((t) => typesHere.has(t))) noPrimary.push(`${p} (${kindOf(p)}): has ${[...typesHere].join(", ") || "nothing"}, wants one of ${want.join("/")}`);
      if (p !== "/") {
        const crumb = nodes.find((n) => [].concat(n["@type"]).includes("BreadcrumbList"));
        const items = crumb?.itemListElement ?? [];
        const last = items[items.length - 1];
        const lastUrl = typeof last?.item === "string" ? last.item : last?.item?.["@id"];
        if (!crumb || lastUrl !== loc) badCrumb.push(`${p}: ${crumb ? `last item ${lastUrl}` : "no BreadcrumbList"}`);
      }
      for (const t of richTypes) if (typesHere.has(t)) richSeen.push(`${p} uses ${t}`);
    }
    check("T9", "(a) every JSON-LD block parses", parseErr);
    check("T9", "(b) every @type exists in schema.org", badType);
    check("T9", "(c) every property defined for its type (schema.org domainIncludes)", [...badProp, ...untyped]);
    check("T9", "(d) every bare @id reference resolves on the same page", badRef);
    check("T9", "(e) a primary entity for the page's main content", noPrimary);
    check("T9", "(f) BreadcrumbList on every non-home page, last item = canonical", badCrumb);
    check("T9", "(g) FAQPage/Review/Product/LocalBusiness only with visible matching content", richSeen.map((s) => `${s} (check visible content)`));
  }

  // ── T10 hreflang ──
  {
    const locales = fs.readdirSync("src/i18n/messages/namespaces", { recursive: true }).filter((f) => f.endsWith(".json")).map((f) => path.basename(f, ".json"));
    const notEn = locs.filter((l) => pages[l].facts?.lang !== "en").map(pathOf);
    const otherLocales = [...new Set(locales)].filter((l) => l !== "en");
    const withHreflang = locs.filter((l) => pages[l].facts?.hreflang).map(pathOf);
    const reasons = [...notEn.map((p) => `${p} lang != en`), ...otherLocales.map((l) => `locale ${l} shipped`), ...withHreflang.map((p) => `${p} has hreflang`)];
    part("T10", "single language: every page lang=en, only en strings shipped, no other-language pages", reasons.length ? "FAIL" : "N/A", reasons.length ? reasons : ["English only: hreflang not needed (checklist: only if more than one language)"]);
  }

  // ── P1–P9, C2–C7 on every page (static) ──
  const norm = (s) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const keywordOf = (f, p) => (p === "/" ? "Bhavye Thakkar" : f.h1.replace(/^The\s+/i, ""));
  {
    const p1 = [], leads = new Map();
    const titles = new Map(), p2 = [];
    const descs = new Map(), p3 = [];
    const p4 = [], p5 = [];
    for (const loc of locs) {
      const f = pages[loc].facts;
      if (!f) continue;
      const p = pathOf(loc);
      const lead = f.title.split(" | ")[0];
      if (!(norm(lead).includes(norm(f.h1)) || norm(f.h1).includes(norm(lead)))) p1.push(`${p}: title lead "${lead}" vs h1 "${f.h1}"`);
      (leads.get(norm(lead)) ?? leads.set(norm(lead), []).get(norm(lead))).push(p);
      (titles.get(f.title) ?? titles.set(f.title, []).get(f.title)).push(p);
      if (f.title.length < 50 || f.title.length > 60) p2.push(`${p}: ${f.title.length} chars "${f.title}"`);
      const d = f.description ?? "";
      (descs.get(d) ?? descs.set(d, []).get(d)).push(p);
      if (d.length < 150 || d.length > 160 || /(…|\.\.\.)$/.test(d)) p3.push(`${p}: ${d.length} chars${/(…|\.\.\.)$/.test(d) ? ", cut off" : ""}`);
      if (f.h1Count !== 1) p4.push(`${p}: ${f.h1Count} h1`);
      if (!f.mainHasH1First) p4.push(`${p}: first heading in <main> is not the h1`);
      f.headings.forEach((h, i) => { if (i && h.level > f.headings[i - 1].level + 1) p4.push(`${p}: h${f.headings[i - 1].level} -> h${h.level} "${h.text.slice(0, 30)}"`); });
      const kw = keywordOf(f, p);
      const miss = [];
      if (!norm(f.title).includes(norm(kw))) miss.push("title");
      if (!norm(f.firstP).includes(norm(kw))) miss.push("first <p>");
      const kwWords = norm(kw).split(" ").length;
      const total = norm(f.mainText).split(" ").filter(Boolean).length || 1;
      const occ = (` ${norm(f.mainText)} `.split(` ${norm(kw)} `).length - 1);
      const density = (occ * kwWords) / total;
      if (density > 0.03) miss.push(`density ${(density * 100).toFixed(1)}%`);
      if (miss.length) p5.push(`${p} "${kw}": ${miss.join(", ")}`);
    }
    for (const [lead, ps] of leads) if (ps.length > 1) p1.push(`lead phrase "${lead}" shared by ${ps.join(", ")}`);
    for (const [t, ps] of titles) if (ps.length > 1) p2.push(`title "${t}" shared by ${ps.join(", ")}`);
    for (const [d, ps] of descs) if (ps.length > 1) p3.push(`description shared by ${ps.join(", ")}`);
    check("P1", "title lead phrase matches the h1; lead phrases unique", p1);
    check("P2", "every title unique and 50-60 characters (static)", p2);
    check("P3", "every description unique, 150-160 characters, not cut off (static)", p3);
    check("P4", "one h1, h1 first in <main>, no skipped heading level (static)", p4);
    check("P5", "keyword in title and first paragraph, density ≤ 3%", p5);
  }
  // P6 images (static + og). Rendered images are added later.
  const imageUrls = new Map();
  const addImage = (u, from, og = false) => {
    if (!u || u.startsWith("data:")) return;
    const e = imageUrls.get(u) ?? imageUrls.set(u, { from: new Set(), og }).get(u);
    e.from.add(from);
  };
  const srcsetUrls = (s, base) => (s ?? "").split(",").map((x) => x.trim().split(/\s+/)[0]).filter(Boolean).map((x) => new URL(x, base).href);
  for (const loc of locs) {
    const f = pages[loc].facts;
    if (!f) continue;
    for (const img of f.imgs) { addImage(img.src, pathOf(loc)); srcsetUrls(img.srcset, loc).forEach((u) => addImage(u, pathOf(loc))); }
    f.sources.forEach((s) => srcsetUrls(s, loc).forEach((u) => addImage(u, pathOf(loc))));
    addImage(f.og["og:image"], pathOf(loc), true);
    addImage(f.twitterImage, pathOf(loc), true);
  }
  // P7 alt (static), P8 anchors + inbound (static)
  const altIssues = (imgs, where) => {
    const out = [];
    const seen = new Map();
    for (const img of imgs) {
      if (img.alt === null) { out.push(`${where}: <img ${img.src?.split("/").pop()}> has no alt`); continue; }
      const alt = img.alt.trim();
      if (alt === "") { if (!img.decorativeOk) out.push(`${where}: <img ${img.src?.split("/").pop()}> alt="" without aria-hidden/role=presentation`); continue; }
      if (alt.length < 5) out.push(`${where}: alt "${alt}" shorter than 5`);
      if (/\.(jpe?g|png|webp|avif|gif|svg)$/i.test(alt)) out.push(`${where}: alt "${alt}" is a file name`);
      if (/^(image|photo|picture|logo)$/i.test(alt)) out.push(`${where}: alt "${alt}" is generic`);
      if (seen.has(alt) && seen.get(alt) !== img.src) out.push(`${where}: alt "${alt.slice(0, 40)}" shared by two different images`);
      seen.set(alt, img.src);
    }
    return out;
  };
  const anchorIssues = (links, where) =>
    links.filter((l) => l.href && new URL(l.href).origin === ORIGIN).filter((l) => l.name.length < 2 || GENERIC_ANCHORS.includes(l.name.toLowerCase().replace(/[^\p{L}\s]/gu, "").trim()))
      .map((l) => `${where}: link to ${l.href.replace(ORIGIN, "")} named "${l.name}"`);
  const p7 = [], p8 = [];
  for (const loc of locs) {
    const f = pages[loc].facts;
    if (!f) continue;
    p7.push(...altIssues(f.imgs, pathOf(loc)));
    p8.push(...anchorIssues(f.links, pathOf(loc)));
  }
  for (const loc of locs) {
    const from = [...(inbound.get(loc) ?? [])].filter((u) => u !== loc);
    if (from.length < 2) p8.push(`${pathOf(loc)} linked from ${from.length} other page(s) in static HTML`);
  }
  // P9 Open Graph
  {
    const bad = [];
    const ogImages = new Set();
    for (const loc of locs) {
      const f = pages[loc].facts;
      if (!f) continue;
      const p = pathOf(loc);
      for (const [k, v] of Object.entries(f.og)) if (!v) bad.push(`${p}: no ${k}`);
      if (!f.twitterCard) bad.push(`${p}: no twitter:card`);
      if (f.og["og:url"] !== loc) bad.push(`${p}: og:url ${f.og["og:url"]}`);
      if (p !== "/" && f.og["og:title"] === home.og["og:title"]) bad.push(`${p}: og:title is the home page's`);
      if (p !== "/" && f.og["og:description"] === home.og["og:description"]) bad.push(`${p}: og:description is the home page's`);
      if (f.og["og:image"]) ogImages.add(f.og["og:image"]);
    }
    const unmeasured = [];
    for (const u of ogImages) {
      if (!u.startsWith("https://")) { bad.push(`${u} not https`); continue; }
      let r = await getBytes(u);
      for (let t = 0; t < 3 && r.status === 0; t++) { await sleep(1500); r = await getBytes(u); }
      // A download that never completed is unmeasured, not a failed image.
      if (r.status === 0) { unmeasured.push(`${u} could not be downloaded (${r.error})`); continue; }
      if (r.status !== 200 || !/^image\//.test(r.type)) { bad.push(`${u} -> ${r.status} ${r.type}`); continue; }
      const dims = imageSize(r.bytes);
      if (!dims || dims.w < 1200 || dims.h < 630) bad.push(`${u} is ${dims ? `${dims.w}x${dims.h}` : "unreadable"}`);
      if (r.bytes.length > 300 * 1024) bad.push(`${u} is ${(r.bytes.length / 1024).toFixed(0)} KB (> 300 KB)`);
    }
    check("P9", "Open Graph complete, og:url = canonical, own title/description, og:image ≥1200x630, ≤300 KB", bad, unmeasured);
  }
  // C2 author, C3 sources, C4 thin, C5 clusters, C6 direct answer, C7 formats
  {
    const c2 = [], c3 = [], c4 = [], c5 = [], c6 = [];
    const kindsNeedingSource = ["object", "book", "experience"];
    const bookLocs = locs.filter((l) => kindOf(pathOf(l)) === "book");
    for (const loc of locs) {
      const f = pages[loc].facts;
      if (!f) continue;
      const p = pathOf(loc);
      const kind = kindOf(p);
      if (p !== "/") {
        if (!/Bhavye Thakkar/.test(f.bodyText)) c2.push(`${p}: name not in visible text`);
        if (!f.links.some((l) => l.href === `${ORIGIN}/`)) c2.push(`${p}: no link to /`);
        if (!/AI Researcher/.test(f.bodyText)) c2.push(`${p}: no bio line with "AI Researcher"`);
        for (const block of f.jsonld) {
          try {
            const flat = [];
            const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { flat.push(v); Object.values(v).forEach(walk); } };
            walk(JSON.parse(block));
            for (const n of flat) {
              const t = [].concat(n["@type"] ?? []);
              if (t.some((x) => ["Article", "CreativeWork", "BlogPosting"].includes(x)) && !n.author && !n.creator) c2.push(`${p}: ${t.join("/")} without author/creator`);
            }
          } catch {}
        }
      }
      if (kindsNeedingSource.includes(kind)) {
        const sources = f.links.filter((l) => l.href && /^https?:/.test(l.href) && new URL(l.href).origin !== ORIGIN && !OWNER_HOSTS.includes(new URL(l.href).hostname));
        if (!sources.length) c3.push(`${p}: no outbound source link`);
      }
      if (f.mainWords < 200) c4.push(`${p}: ${f.mainWords} words`);
      const fp = f.firstPAfterH1;
      const fpWords = (fp.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? []).length;
      const kw = keywordOf(f, p);
      const why = [];
      if (fpWords < 12 || fpWords > 60) why.push(`${fpWords} words`);
      if (!/[.!?]["'”’)]?$/.test(fp)) why.push("no full stop at the end");
      if (!norm(fp).includes(norm(kw))) why.push(`no "${kw}"`);
      if (why.length) c6.push(`${p}: ${why.join(", ")}${fp ? ` | "${fp.slice(0, 70)}…"` : " | (no paragraph after the h1)"}`);
    }
    // clusters
    const libLinks = new Set(pages[`${ORIGIN}/library`]?.facts?.links.map((l) => l.href?.split("#")[0]) ?? []);
    for (const b of bookLocs) {
      if (!libLinks.has(b)) c5.push(`/library does not link to ${pathOf(b)}`);
      if (!pages[b].facts?.links.some((l) => l.href === `${ORIGIN}/library`)) c5.push(`${pathOf(b)} does not link to /library`);
    }
    const homeLinks = new Set(home.links.map((l) => l.href?.split("#")[0]));
    for (const loc of locs.filter((l) => ["experience", "project", "object"].includes(kindOf(pathOf(l))))) {
      if (!homeLinks.has(loc)) c5.push(`home does not link to ${pathOf(loc)}`);
      if (!pages[loc].facts?.links.some((l) => l.href?.split("#")[0] === `${ORIGIN}/`)) c5.push(`${pathOf(loc)} does not link back to /`);
    }
    check("C2", "name, link to /, 'AI Researcher' bio on every non-home page; author on article nodes", c2);
    check("C3", "object, book and experience pages link to a source", c3);
    check("C4", "≥ 200 words of main content on every indexable page", c4);
    check("C5", "library hub <-> books, home <-> experience/project/object", c5);
    check("C6", "first paragraph after the h1: 12-60 words, a full sentence, has the keyword", c6);
    const longest = Math.max(...locs.map((l) => pages[l].facts?.mainWords ?? 0));
    const faq = locs.some((l) => /(^|\s)(faq|frequently asked|questions)/i.test((pages[l].facts?.allH2 ?? []).join(" ")));
    const comparison = locs.some((l) => / vs\.? |compar/i.test(`${pages[l].facts?.title} ${(pages[l].facts?.allH2 ?? []).join(" ")}`));
    results.__formats = { longest, faq, comparison };
  }
  // O2 GitHub, L local, K1 tracking, K4 change log (static)
  {
    const gh = await get("https://api.github.com/users/bhavye-thakkar", { ua: "seo-checklist" });
    const user = gh.status === 200 ? JSON.parse(gh.body) : {};
    const readme = await get("https://raw.githubusercontent.com/bhavye-thakkar/bhavye-thakkar/HEAD/README.md");
    const readme2 = readme.status === 200 ? readme : await get("https://raw.githubusercontent.com/bhavye-thakkar/Bhavye-Thakkar/HEAD/README.md");
    const blogOk = /bhavye\.vercel\.app/.test(user.blog ?? "");
    const readmeOk = /bhavye\.vercel\.app/.test(readme2.body ?? "");
    check("O2", "(a) GitHub profile website field and profile README link to the site",
      [blogOk ? null : `profile website field is "${user.blog ?? "?"}"`, readmeOk ? null : `profile README (HTTP ${readme2.status}) has no link to bhavye.vercel.app`].filter(Boolean));
    const ev = await get("https://api.github.com/users/bhavye-thakkar/events/public?per_page=1", { ua: "seo-checklist" });
    const last = ev.status === 200 ? JSON.parse(ev.body)[0]?.created_at : null;
    const days = last ? (Date.now() - Date.parse(last)) / 864e5 : Infinity;
    check("O2", "(b) public GitHub activity in the last 30 days", days <= 30 ? [] : [`last public event ${last ?? "none"} (HTTP ${ev.status})`]);
    const sameAs = (() => {
      for (const b of home.jsonld) {
        try {
          const g = JSON.parse(b)["@graph"] ?? [JSON.parse(b)];
          const person = g.find((n) => n["@type"] === "Person");
          if (person) return person.sameAs ?? [];
        } catch {}
      }
      return [];
    })();
    const need = ["github.com/bhavye-thakkar", "linkedin.com/in/bhavyethakkar", "x.com/bhavye_thakkar"];
    const homeHrefs = home.links.map((l) => l.href ?? "");
    check("O2", "(c) static home page and Person.sameAs link GitHub, LinkedIn, X",
      need.flatMap((n) => [homeHrefs.some((h) => h.includes(n)) ? null : `home has no link to ${n}`, sameAs.some((s) => s.includes(n)) ? null : `sameAs lacks ${n}`]).filter(Boolean));
    part("O2", "(d) LinkedIn and X link back to the site", "BLOCKED", ["needs a login to read; owner to confirm"]);

    const localTypes = [];
    for (const loc of locs) for (const b of pages[loc].facts?.jsonld ?? []) if (/"(LocalBusiness|ProfessionalService|Store|areaServed|Service)"/.test(b)) localTypes.push(`${pathOf(loc)} has local/service markup`);
    const tel = locs.filter((l) => pages[l].facts?.localSignals).map(pathOf);
    const reasons = [...localTypes, ...tel.map((p) => `${p} has a tel: link`)];
    part("L", "site offers no service to a specific area (no LocalBusiness/service markup, no business phone)", reasons.length ? "FAIL" : "N/A",
      reasons.length ? reasons : ["a personal portfolio, no local service offered: the checklist says skip local"]);

    check("K1", "(a) Search Console ownership proven on the live site", home.gsc ? [] : ["no google-site-verification"]);
    const csp = (await get(`${ORIGIN}/`)).headers.get("content-security-policy") ?? "";
    const ga = locs.filter((l) => !pages[l].facts?.ga4).map(pathOf);
    check("K1", "(b) GA4 tag on every page, allowed by the CSP",
      [ga.length ? `no GA4/GTM tag on ${ga.length} of ${locs.length} pages` : null, /googletagmanager/.test(csp) ? null : "CSP does not allow googletagmanager.com"].filter(Boolean));
    part("K1", "(c) GA4 linked to Search Console", "BLOCKED", ["owner's accounts"]);
    const logs = fs.readdirSync(".", { recursive: true }).filter((f) => !/node_modules|dist|\.git/.test(f) && /seo[^/\\]*change[^/\\]*log|changelog/i.test(f));
    const dated = logs.filter((f) => /\d{4}-\d{2}-\d{2}/.test(fs.readFileSync(f, "utf8")));
    check("K4", "a dated SEO change log in the repository", dated.length ? [] : ["no dated SEO change log file"]);
  }
  // U1 depth (static), U2 JSON-LD breadcrumb item URLs
  {
    const deep = locs.filter((l) => !depth.has(l) || depth.get(l) > 3).map((l) => `${pathOf(l)} depth ${depth.get(l) ?? "unreachable"}`);
    check("U1", "(a) every sitemap URL ≤ 3 clicks from / in static HTML", deep);
    const urls = new Set();
    for (const loc of locs) for (const b of pages[loc].facts?.jsonld ?? []) {
      try {
        const walk = (v) => {
          if (Array.isArray(v)) return v.forEach(walk);
          if (!v || typeof v !== "object") return;
          if ([].concat(v["@type"] ?? []).includes("BreadcrumbList")) for (const it of v.itemListElement ?? []) urls.add((typeof it.item === "string" ? it.item : it.item?.["@id"])?.split("#")[0]);
          Object.values(v).forEach(walk);
        };
        walk(JSON.parse(b));
      } catch {}
    }
    const bad = [];
    for (const u of urls) if (u) { const r = await get(u, { method: "HEAD" }); if (r.status !== 200) bad.push(`${u} -> ${r.status}`); }
    check("U2", `(a) BreadcrumbList item URLs answer 200 (${urls.size} URLs)`, bad);
  }

  // ── rendered sample (390x844, Android UA) ──
  const rendered = {};
  const consoleMixed = [];
  const r = await openTab();
  await r.send("Page.enable");
  await r.send("Runtime.enable");
  await r.send("Log.enable");
  r.on("Runtime.consoleAPICalled", (e) => { const t = e.args.map((a) => a.value ?? a.description ?? "").join(" "); if (/mixed content/i.test(t)) consoleMixed.push(t); });
  r.on("Log.entryAdded", (e) => { if (/mixed content/i.test(e.entry.text)) consoleMixed.push(e.entry.text); });
  await r.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await r.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await r.send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 12; Infinix X671) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36" });
  let loaded = null;
  r.on("Page.loadEventFired", () => loaded?.());
  for (const p of SAMPLE) {
    const loadedP = new Promise((res) => (loaded = res));
    await r.send("Page.navigate", { url: `${ORIGIN}${p}` });
    await Promise.race([loadedP, sleep(45_000)]);
    await sleep(2000);
    const at2 = await r.evaluate(`(${overlays.toString()})()`);
    const dialogs = new Set(at2.dialogs);
    for (let t = 0; t < 3; t++) { await sleep(1000); (await r.evaluate(`(${overlays.toString()})()`)).dialogs.forEach((d) => dialogs.add(d)); }
    await sleep(4000);
    const facts = await r.evaluate(`(${extractRendered.toString()})()`);
    rendered[p] = { ...facts, coveringAt2s: at2.covering, dialogs: [...dialogs] };
  }
  // keyboard on /
  {
    const loadedP = new Promise((res) => (loaded = res));
    await r.send("Page.navigate", { url: `${ORIGIN}/` });
    await Promise.race([loadedP, sleep(45_000)]);
    await sleep(9000);
    const steps = [];
    for (let i = 0; i < 25; i++) {
      await r.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      await r.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      await sleep(350);
      steps.push(await r.evaluate(`(${focusState.toString()})()`));
    }
    rendered.__keyboard = steps;
  }
  // desktop header count on /
  {
    await r.send("Emulation.clearDeviceMetricsOverride");
    await r.send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36" });
    await r.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    const loadedP = new Promise((res) => (loaded = res));
    await r.send("Page.navigate", { url: `${ORIGIN}/` });
    await Promise.race([loadedP, sleep(45_000)]);
    await sleep(9000);
    rendered.__desktopHeader = (await r.evaluate(`(${extractRendered.toString()})()`)).headerLinks;
  }

  // Rendered checks
  check("T3", "(e) no Mixed Content console message on the rendered sample", consoleMixed);
  {
    const bad = [];
    for (const p of SAMPLE) {
      const s = pages[`${ORIGIN}${p === "/" ? "/" : p}`]?.facts;
      const rd = rendered[p];
      if (!s) { bad.push(`${p}: no static page`); continue; }
      if (s.title !== rd.title) bad.push(`${p}: title static "${s.title}" vs rendered "${rd.title}"`);
      // As written: the static HTML contains every h1 and h2 text the rendered page shows.
      const staticText = norm(s.bodyText);
      for (const h1 of rd.visibleH1) if (!staticText.includes(norm(h1))) bad.push(`${p}: rendered h1 "${h1}" not in static HTML`);
      for (const h2 of rd.visibleH2) if (!staticText.includes(norm(h2))) bad.push(`${p}: rendered h2 "${h2}" not in static HTML`);
    }
    check("T11", "(b) static HTML has the rendered title, h1 and every visible h2 (sample)", bad);
    part("T11", "(a) Search Console URL Inspection of /, /experience/unispace, /library/white-nights", "BLOCKED", ["owner's Search Console"]);
  }
  {
    const p2 = [], p3 = [], p4 = [];
    for (const p of SAMPLE) {
      const s = pages[`${ORIGIN}${p}`]?.facts;
      const rd = rendered[p];
      if (s && rd.title !== s.title) p2.push(`${p}: rendered title "${rd.title}"`);
      if (s && rd.description !== s.description) p3.push(`${p}: rendered description differs`);
      if (rd.h1Count !== 1) p4.push(`${p}: rendered DOM has ${rd.h1Count} h1`);
      if (rd.hasMain && !rd.mainFirstIsH1) p4.push(`${p}: rendered first heading in <main> is not h1`);
      if (!rd.hasMain) p4.push(`${p}: rendered page has no <main>`);
      rd.headingsMain.forEach((h, i) => { if (i && h.level > rd.headingsMain[i - 1].level + 1) p4.push(`${p}: rendered h${rd.headingsMain[i - 1].level} -> h${h.level} "${h.text.slice(0, 30)}"`); });
    }
    check("P2", "rendered sample: document.title equals the static title", p2);
    check("P3", "rendered sample: description equals the static one", p3);
    check("P4", "rendered sample: one h1, h1 first in <main>, no skipped level", p4);
  }
  for (const p of SAMPLE) for (const img of rendered[p].imgs) addImage(img.src, `${p} (rendered)`);
  {
    const fmt = [], size = [], name = [], unfetched = [];
    await pool([...imageUrls.keys()], 6, async (u) => {
      const e = imageUrls.get(u);
      let r2 = await getBytes(u);
      for (let t = 0; t < 3 && r2.status !== 200; t++) { await sleep(1500); r2 = await getBytes(u); }
      const file = decodeURIComponent(new URL(u).pathname.split("/").pop());
      const ext = (file.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
      const type = r2.type;
      const icon = /favicon|apple-touch|icon/i.test(file);
      const where = [...e.from].slice(0, 2).join(", ");
      // Not a format failure: the image could not be measured.
      if (r2.status !== 200) { unfetched.push(`${file} -> ${r2.status} ${r2.error ?? ""} (on ${where})`); return; }
      if (!e.og && !icon && !/image\/(webp|avif|svg\+xml)/.test(type)) fmt.push(`${file} is ${type || ext} (on ${where})`);
      if (r2.bytes.length > 200 * 1024) size.push(`${file} ${(r2.bytes.length / 1024).toFixed(0)} KB (on ${where})`);
      const stem = file.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]\d{2,4}(w)?$/i, "");
      // A Vite build hash: 8 base64url characters with an upper-case letter, digit or underscore ("shoe-dog" is a name).
      if (!/[a-z]{3,}/i.test(stem) || (/^[A-Za-z0-9_-]{8}$/.test(stem) && /[A-Z0-9_]/.test(stem)) || /^(img|image|dsc|pxl|photo|screenshot)[-_ ]?\d+/i.test(stem)) name.push(`${file} (on ${where})`);
    });
    check("P6", `(a) WebP/AVIF/SVG (${imageUrls.size} images)`, fmt, unfetched);
    check("P6", "(b) each image ≤ 200 KB", size);
    check("P6", "(c) descriptive file names, not hashes or camera names", name);
  }
  for (const p of SAMPLE) { p7.push(...altIssues(rendered[p].imgs, `${p} (rendered)`)); p8.push(...anchorIssues(rendered[p].links, `${p} (rendered)`)); }
  check("P7", "every img has a describing alt; alt=\"\" only when hidden (static + rendered)", p7);
  check("P8", "internal anchors named, not generic; every page linked from ≥ 2 others", p8);
  check("C2", "rendered sample shows the name on screen", SAMPLE.filter((p) => !rendered[p].nameVisible).map((p) => `${p}: name not visible`));
  {
    const f = results.__formats;
    const video = SAMPLE.some((p) => rendered[p].video) || locs.some((l) => pages[l].facts?.hasVideo);
    const have = [f.longest >= 800 ? `article (${f.longest} words)` : null, f.faq ? "FAQ" : null, f.comparison ? "comparison" : null, video ? "video" : null].filter(Boolean);
    check("C7", "at least 3 of: ≥800-word article, visible FAQ, comparison, video", have.length >= 3 ? [] : [`has ${have.length}: ${have.join(", ") || "none"} (longest page ${f.longest} words)`]);
    delete results.__formats;
  }
  {
    const crumbless = SAMPLE.filter((p) => p.split("/").filter(Boolean).length >= 2 && !rendered[p].breadcrumb.length);
    check("U2", "(b) visible breadcrumb on deeper rendered pages", crumbless.map((p) => `${p}: no visible breadcrumb`));
    const headerBad = [];
    if (rendered["/"].headerLinks === null || rendered["/"].headerLinks > 7) headerBad.push(`mobile header: ${rendered["/"].headerLinks}`);
    if (rendered.__desktopHeader === null || rendered.__desktopHeader > 7) headerBad.push(`desktop header: ${rendered.__desktopHeader}`);
    check("U1", "(b) rendered home header ≤ 7 top-level links", headerBad);
    check("U3", "(a) no dialog/modal/cookie/newsletter visible in the 5 s after load", SAMPLE.flatMap((p) => rendered[p].dialogs.map((d) => `${p}: ${d}`)));
    check("U3", "(b) 2 s after load nothing but the header covers ≥ 30% of the viewport", SAMPLE.flatMap((p) => rendered[p].coveringAt2s.map((c) => `${p}: ${c}`)));
    check("U4", "(a) every visible text ≥ 12 px at 390 px", SAMPLE.flatMap((p) => rendered[p].small.map((s) => `${p}: ${s}`)));
    check("U4", "(b) WCAG AA contrast where the background is computable",
      SAMPLE.flatMap((p) => rendered[p].lowContrast.map((s) => `${p}: ${s}`)),
      SAMPLE.flatMap((p) => rendered[p].unverifiable.map((s) => `${p}: ${s}`)));
    const kb = rendered.__keyboard;
    const kbBad = kb.map((s, i) => (s.ok ? null : `Tab ${i + 1}: ${s.what}${s.onScreen === false ? " off screen" : ""}${s.outline === false && s.shadow === false ? " no focus style" : ""}`)).filter(Boolean);
    kbBad.push(...rendered["/"].positiveTabindex.map((t) => `positive tabindex on ${t}`), ...rendered["/"].focusableInHidden.map((t) => `focusable inside aria-hidden: ${t}`));
    check("U4", "(c) 25 Tab presses on / reach on-screen elements with a visible focus style", kbBad);
    results.__keyboardTrace = kb.map((s) => s.what);
  }

  await r.close();
  await tab.close();
  chrome.kill();

  const order = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "C1", "C2", "C3", "C4", "C5", "C6", "C7", "O1", "O2", "O3", "L", "U1", "U2", "U3", "U4", "K1", "K2", "K3", "K4"];
  const out = { label: LABEL, date: new Date().toISOString(), origin: ORIGIN, pages: locs.length, tests: {} };
  for (const id of order) if (results[id]) out.tests[id] = { result: judge(id), parts: results[id].parts };
  out.keyboardTrace = results.__keyboardTrace;
  fs.mkdirSync("seo/results", { recursive: true });
  fs.writeFileSync(`seo/results/${LABEL}.json`, JSON.stringify(out, null, 2));
  for (const [id, t] of Object.entries(out.tests)) {
    console.log(`${id.padEnd(4)} ${t.result}`);
    for (const p of t.parts) console.log(`     ${p.status.padEnd(7)} ${p.name}${p.status !== "PASS" && p.status !== "N/A" ? `\n       - ${p.detail.slice(0, 6).join("\n       - ")}${p.detail.length > 6 ? `\n       … ${p.detail.length - 6} more` : ""}` : ""}`);
  }
};

/** Width and height from a PNG, JPEG or WebP header. */
function imageSize(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + len;
    }
    return null;
  }
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const chunk = b.toString("ascii", 12, 16);
    if (chunk === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (chunk === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L") { const bits = b.readUInt32LE(21); return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 }; }
  }
  return null;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
