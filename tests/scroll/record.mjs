/**
 * Films a scroll through the site at the screen's own rate and says where the
 * 3D model went wrong. The cases are in test-cases.md.
 *
 *   node tests/scroll/record.mjs 5300 https://bhavye.vercel.app    the live site, with the recorder in it
 *   node tests/scroll/record.mjs report <folder>                   what a recording shows
 *   node tests/scroll/record.mjs selftest                          do the rules still catch a planted glitch?
 *
 * Open http://localhost:5300/ and scroll; add ?auto (or ?auto=3,5) and it scrolls
 * by itself, ?replay=<folder name> and it repeats a recording's scroll. Recordings land in node_modules/.cache/scroll-recordings (not in git).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../../node_modules/.cache/scroll-recordings/", import.meta.url));
const FRAME = 1000 / 144;

/** The limits of test-cases.md. */
const LIMIT = {
  freeze: 50, // ms between two frames while the page moves
  onTime: 0.9, // share of frames that arrive within one and a half frames
  jump: 9, // px his head may leave the path of its neighbours in one frame
  apart: 0.05, // scene units between him and his desk
  flicker: 250, // ms: a part that goes and comes back faster than this blinked
  empty: 2, // px of the stage in view without the canvas, or with an old picture on it
  same: 25, // px: his head at the same place on the page, at rest, on two visits
};

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;

const analyse = ({ rows, notes }) => {
  const at = Object.fromEntries(rows.columns.map((name, i) => [name, i]));
  const list = rows.list;
  const seat = median(list.filter((r) => r[at.exp] > 0.99 && r[at.seated] > 0.99).map((r) => r[at.deskGap]));
  const get = (row, name) => row[at[name]];
  const found = [];
  const flag = (rule, row, text, size = 0) => {
    const t = get(row, "t");
    const twin = found.findLast((f) => f.rule === rule && t - f.until < 400);
    if (twin && size > (twin.size ?? 0)) (twin.text = text), (twin.size = size);
    if (twin) return (twin.until = t), (twin.times = (twin.times ?? 1) + 1);
    found.push({ rule, t, until: t, y: get(row, "y"), text, size });
  };

  // How fast the page is moving, over the last 60 ms: idle frames are judged on fewer rules.
  const speed = list.map((row, i) => {
    let k = i;
    while (k > 0 && get(row, "t") - get(list[k - 1], "t") < 60) k--;
    return Math.abs(get(row, "y") - get(list[k], "y"));
  });

  // The screen this was filmed on: 144 Hz here, 60 in a headless browser.
  const beat = Math.max(FRAME, median(list.slice(1).map((row, i) => get(row, "t") - get(list[i], "t"))));
  let onTime = 0;
  let moving = 0;
  const changed = new Map();
  const rest = new Map();
  for (let i = 1; i < list.length; i++) {
    const row = list[i];
    const prev = list[i - 1];
    const gap = get(row, "t") - get(prev, "t");
    if (speed[i] || speed[i - 1]) {
      moving++;
      if (gap <= beat * 1.5) onTime++;
      if (gap > LIMIT.freeze) flag("freeze", prev, `${Math.round(gap)} ms without a new frame`);
    }
    // The stage is on the screen and the canvas is not, or it still shows the frame before.
    if (get(prev, "bare") > LIMIT.empty) flag("empty", prev, `${get(prev, "bare")} px of the stage without the model's canvas`, get(prev, "bare"));
    else if (get(row, "view") > LIMIT.empty && get(row, "y") !== get(prev, "y") && get(row, "drawn") === get(prev, "drawn") && gap > FRAME / 2)
      flag("empty", row, `${get(row, "view")} px showed an old picture`, get(row, "view"));

    if (row.length < 12 || prev.length < 12) continue;

    const staged = get(row, "hero") + get(row, "about") + get(row, "exp") + get(row, "contact") > 0.3;
    if (get(row, "still") && get(row, "drawn") > 30) flag("picture", row, "the still picture came back over the live room");
    if (get(row, "headX") === null || get(row, "camX") === null) flag("broken", row, "a position is not a number");
    if (staged && get(row, "meshes") === 0) flag("gone", row, "every part of the model is hidden");

    // A blink: a part that changes, and changes back.
    for (const name of ["meshes", "groups"]) {
      const diff = BigInt(get(row, name)) ^ BigInt(get(prev, name));
      for (let bit = 0; diff >> BigInt(bit); bit++)
        if ((diff >> BigInt(bit)) & 1n) {
          const key = name + bit;
          const was = changed.get(key);
          const way = Math.sign(get(row, "y") - get(prev, "y"));
          // Scrolled back over the same line within that time: then it should come back.
          if (was && get(row, "t") - was.t < LIMIT.flicker && (way === was.way || !way)) flag("blink", row, `${name} ${bit} changed twice in ${Math.round(get(row, "t") - was.t)} ms`);
          changed.set(key, { t: get(row, "t"), way });
        }
    }

    // At the desk in Experience he and the desk are one group in all but name.
    if (get(row, "exp") > 0.99 && get(row, "seated") > 0.99 && Math.abs(get(row, "deskGap") - seat) > LIMIT.apart) flag("apart", row, "he and the desk came apart");
  }

  // A jump: one frame off the line its neighbours draw. Speeds, not distances, so a
  // late frame that covers more ground is a freeze and not a jump as well.
  // Between Projects and Contact the canvas is off the screen and changes scene unseen;
  // a page that moves fast enough goes from one to the other in a single frame.
  let seen = 0;
  const visit = list.map((row, i) => (get(row, "view") === 0 || (i && get(row, "contact") > 0 !== get(list[i - 1], "contact") > 0) ? ++seen : seen));
  const visitOf = new Map(list.map((row, i) => [row, visit[i]]));
  const drawnRows = list.filter((row, i) => row.length > 12 && get(row, "view") !== 0 && (i === 0 || get(row, "drawn") !== get(list[i - 1], "drawn")) && get(row, "headX") !== null);
  for (const axis of ["headX", "headY", "hipX", "hipY"]) {
    const speedOf = (name) => drawnRows.map((row, i) => (i ? (get(row, name) - get(drawnRows[i - 1], name)) / Math.max(get(row, "t") - get(drawnRows[i - 1], "t"), 1) : 0));
    const v = speedOf(axis);
    const page = speedOf("y");
    /** How far frame i is off the line of the five before and after it, and how uneven those are. */
    const stray = (list, i) => {
      const around = [...list.slice(i - 5, i), ...list.slice(i + 1, i + 6)];
      const middle = median(around);
      return [Math.abs(list[i] - middle) * FRAME, median(around.map((n) => Math.abs(n - middle))) * FRAME];
    };
    for (let i = 5; i < v.length - 5; i++) {
      const [off, uneven] = stray(v, i);
      if (visitOf.get(drawnRows[i]) !== visitOf.get(drawnRows[i - 1])) continue;
      // The page itself may leap (a menu click): then he may move with it.
      if (off > LIMIT.jump + 6 * uneven && off > stray(page, i)[0])
        flag("jump", drawnRows[i], `${axis} left its path by ${Math.round(off)} px in one frame`);
    }
  }

  // The same place on the page must show the same picture, whichever way it was reached.
  for (let i = 100; i < list.length; i++) {
    if (list[i].length < 12 || get(list[i], "view") === 0 || get(list[i], "t") - get(list[i - 100], "t") > 1500 || get(list[i], "y") !== get(list[i - 100], "y")) continue;
    if (get(list[i], "hero") > 0.99) continue; // he looks about on purpose there
    const spot = Math.round(get(list[i], "y") / 4);
    const was = rest.get(spot);
    const now = [get(list[i], "headX"), get(list[i], "headY")];
    if (was && Math.hypot(now[0] - was[0], now[1] - was[1]) > LIMIT.same)
      flag("changed", list[i], `at rest here his head was at ${was.map(Math.round)}, now at ${now.map(Math.round)}`);
    else rest.set(spot, now);
  }

  for (const n of notes) if (n.kind === "error") found.push({ rule: "error", t: n.t, until: n.t, y: "", text: n.detail });
  found.sort((a, b) => a.t - b.t);
  return { found, moving, share: moving ? onTime / moving : 1 };
};

const load = (folder) => {
  const rows = { columns: [], list: [] };
  const notes = [];
  for (const line of readFileSync(join(folder, "rows.jsonl"), "utf8").trim().split("\n")) {
    const part = JSON.parse(line);
    rows.columns = part.columns;
    rows.list.push(...part.rows);
    notes.push(...part.notes);
    rows.size = part.size;
  }
  rows.list.sort((a, b) => a[0] - b[0]);
  return { rows, notes: notes.sort((a, b) => a.t - b.t) };
};

/** Twelve frames of the film around a moment, side by side. */
const strip = (folder, filmStart, t, name) => {
  const file = join(folder, "film.webm");
  if (!existsSync(file) || filmStart === undefined) return "";
  const out = join(folder, `${name}.jpg`);
  const from = Math.max(0, (t - filmStart) / 1000 - 0.35);
  try {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", from.toFixed(3), "-i", file, "-vf", "fps=20,scale=460:-2,tile=4x3", "-frames:v", "1", out]);
  } catch (error) {
    return `(no pictures: ${String(error.message).split("\n")[0].slice(0, 80)})`;
  }
  return out;
};

const report = (folder, pictures = true) => {
  const data = load(folder);
  const { found, moving, share } = analyse(data);
  const list = data.rows.list;
  const seconds = (list.at(-1)[0] - list[0][0]) / 1000;
  const film = data.notes.find((n) => n.kind === "film")?.t;
  const caseAt = (t) => data.notes.findLast((n) => n.kind === "case" && n.t <= t)?.detail;
  const out = [`${folder}`, `${seconds.toFixed(0)} s, ${list.length} frames (${(list.length / seconds).toFixed(0)} a second), window ${data.rows.size.join("x")}`];
  out.push(`${share >= LIMIT.onTime ? "ok  " : "FAIL"} on time: ${(share * 100).toFixed(1)}% of ${moving} frames while scrolling`);
  const marks = data.notes.filter((n) => n.kind === "mark");
  marks.forEach((m, i) => {
    const near = found.filter((f) => f.t > m.t - 2500 && f.t < m.t + 300);
    out.push(`MARK ${i + 1} at ${(m.t / 1000).toFixed(1)} s, ${m.detail}  ${pictures ? strip(folder, film, m.t - 500, `mark-${i + 1}`) : ""}`);
    out.push(...(near.length ? near.map((f) => `     ${f.rule}, ${((m.t - f.t) / 1000).toFixed(1)} s before: ${f.text}`) : ["     none of the rules saw it, look at the pictures"]));
  });
  for (const rule of ["freeze", "empty", "jump", "blink", "apart", "gone", "changed", "picture", "broken", "error"]) {
    const hits = found.filter((f) => f.rule === rule);
    out.push(`${hits.length ? "FAIL" : "ok  "} ${rule}: ${hits.length}`);
    for (const f of hits.slice(0, 14)) {
      const long = data.notes.filter((n) => n.kind === "long-animation-frame" && Math.abs(n.t - f.t) < 120).map((n) => n.detail)[0];
      const c = caseAt(f.t);
      out.push(`     ${(f.t / 1000).toFixed(2)} s  y=${f.y}${c ? `  case ${c}` : ""}  ${f.text}${f.times ? ` (x${f.times})` : ""}${rule === "freeze" && long ? `  [${long}]` : ""}`);
    }
  }
  writeFileSync(join(folder, "report.txt"), out.join("\n") + "\n");
  return out.join("\n");
};

const selftest = () => {
  const columns = ["t", "y", "drawn", "still", "view", "bare", "hero", "about", "exp", "contact", "headX", "headY", "hipX", "hipY", "camX", "seated", "deskGap", "meshes", "groups"];
  const film = (edit = () => {}) => {
    const list = Array.from({ length: 600 }, (_, i) => [i * FRAME, i * 3, i, 0, 700, 0, 0, 1, 0, 0, Math.sin(i / 40) * 80, i * 0.5, 0, i * 0.4, 1, 0, 2, 63, 255]);
    edit(list);
    return analyse({ rows: { columns, list }, notes: [] }).found.map((f) => f.rule);
  };
  assert.deepEqual(film(), [], "a smooth scroll has nothing to report");
  assert.deepEqual(film((l) => (l[300][10] += 30)), ["jump"], "his head 30 px off for one frame");
  assert.deepEqual(film((l) => l.slice(300).forEach((r) => (r[10] += 40))), ["jump"], "his head jumps and stays");
  assert.deepEqual(film((l) => l.slice(300).forEach((r) => (r[0] += 120))), ["freeze"], "120 ms without a frame is a freeze, not a jump");
  assert.deepEqual(film((l) => l.slice(300, 310).forEach((r) => (r[17] = 62))), ["blink"], "a part gone for ten frames");
  assert.deepEqual(film((l) => (l[300][10] = null)), ["broken"]);
  assert.deepEqual(film((l) => l.forEach((r, i) => ((r[7] = 0), (r[8] = 1), (r[15] = 1), i === 300 && (r[16] = 2.2)))), ["apart"], "the desk slides away from him");
  assert.ok(film((l) => l.slice(300).forEach((r) => (r[17] = 0))).includes("gone"));
  assert.deepEqual(film((l) => l.slice(300, 304).forEach((r) => (r[5] = 120))), ["empty"], "the canvas is four frames late");
  assert.deepEqual(film((l) => l.slice(300, 303).forEach((r) => (r[2] = 299))), ["empty"], "three frames with an old picture");
  assert.deepEqual(film((l) => l.slice(300).forEach((r, i) => ((r[10] += 40), i < 3 && (r[4] = 0)))), [], "a change of scene off the screen");
  console.log("scroll rules: ok (11 checks)");
};

const serve = (port, origin) => {
  const recorder = new URL("./recorder.js", import.meta.url);
  const kept = new Map(); // hashed files never change
  const folderOf = (id) => {
    const folder = join(OUT, `${id.replace(/\D/g, "")}-${port}`);
    mkdirSync(folder, { recursive: true });
    return folder;
  };
  createServer(async (request, response) => {
    const url = new URL(request.url, `http://localhost:${port}`);
    const reply = (status, headers = {}, body = "") => response.writeHead(status, headers).end(body);
    try {
      if (url.pathname === "/__rec/recorder.js") return reply(200, { "content-type": "text/javascript", "cache-control": "no-store" }, readFileSync(recorder));
      if (url.pathname === "/__rec/track") {
        const { list } = load(join(OUT, basename(url.searchParams.get("of")))).rows;
        const from = Math.max(0, list.findIndex((r) => r[1] !== list[0][1]) - 20);
        const to = list.findLastIndex((r, i) => r[1] !== list[i - 1]?.[1]) + 20;
        return reply(200, { "content-type": "application/json" }, JSON.stringify(list.slice(from, to).map((r) => [r[0] - list[from][0], r[1]])));
      }
      if (url.pathname.startsWith("/__rec/")) {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const body = Buffer.concat(chunks);
        const folder = folderOf(url.searchParams.get("id") ?? "0");
        if (url.pathname.endsWith("/rows")) {
          appendFileSync(join(folder, "rows.jsonl"), body.toString() + "\n");
          for (const n of JSON.parse(body).notes) if (n.kind === "mark") console.log(`marked ${n.detail}`);
        }
        if (url.pathname.endsWith("/film")) appendFileSync(join(folder, "film.webm"), body);
        if (url.pathname.endsWith("/done")) console.log(`DONE ${folder}`);
        return reply(204);
      }
      if (url.pathname === "/sw.js") return reply(404); // a kept copy would be a page without the recorder
      const page = request.headers.accept?.includes("text/html");
      if (page && !url.searchParams.has("qa")) {
        url.search = `?qa=1${url.search ? `&${url.search.slice(1)}` : ""}`;
        return reply(302, { location: url.pathname + url.search });
      }
      let file = kept.get(url.pathname);
      if (!file) {
        const answer = await fetch(origin + url.pathname, { headers: request.headers.range ? { range: request.headers.range } : {} });
        const headers = Object.fromEntries([...answer.headers].filter(([k]) => /^(content-type|content-range|accept-ranges|cache-control|content-security-policy)$/.test(k)));
        file = { status: answer.status, headers, body: Buffer.from(await answer.arrayBuffer()) };
        if (headers["content-type"]?.includes("text/html")) {
          // The site's test switch (?qa=1, which shows us the scene) also replaces the
          // screen's own clock with a 16 ms timer: 60 frames a second at best.
          const html = file.body.toString();
          const real = html.replace(/window\.(request|cancel)AnimationFrame = [^\n]*\n/g, "").replace(/Object\.defineProperty\(document, "(visibilityState|hidden)"[^\n]*\n/g, "");
          file.body = Buffer.from(real.replace(/<head[^>]*>/, (head) => `${head}<script src="/__rec/recorder.js"></script>`));
          headers["cache-control"] = "no-store";
        } else if (file.status === 200 && /immutable/.test(headers["cache-control"] ?? "")) kept.set(url.pathname, file);
      }
      reply(file.status, file.headers, file.body);
    } catch (error) {
      console.log("could not fetch", url.pathname, error.cause?.code ?? error.message);
      if (!response.headersSent) reply(502);
    }
  }).listen(+port, "localhost", () => console.log(`recording ${origin} at http://localhost:${port}/`));
};

const [first, second] = process.argv.slice(2);
if (first === "selftest") selftest();
else if (first === "report") console.log(report(second));
else if (+first && second) serve(first, second.replace(/\/$/, ""));
else console.log("see the top of this file");
