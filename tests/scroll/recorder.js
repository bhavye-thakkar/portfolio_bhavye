/**
 * Runs inside the page (record.mjs puts it there, the site itself never ships it).
 *
 * Every screen frame it writes one row: when it was, where the page was scrolled
 * to, and what the 3D renderer had really drawn (read inside the draw call, so a
 * row is the picture on screen and not a value on its way to the next one). The
 * canvas is filmed at the same rate next to it. Press G at a glitch, F when done.
 *
 * With ?auto in the address it scrolls the cases of test-cases.md by itself, with
 * ?replay=<folder> it repeats the scroll of an earlier recording to the pixel.
 */
(() => {
  const RATE = 144;
  const id = new Date().toISOString().replace(/\D/g, "").slice(2, 14);
  const auto = new URLSearchParams(location.search).get("auto");
  const send = (what, body, type = "application/json") =>
    fetch(`/__rec/${what}?id=${id}`, { method: "POST", body, headers: { "content-type": type } }).catch(() => {});

  let rows = [];
  let notes = [];
  const note = (kind, detail = "") => notes.push({ t: Math.round(performance.now()), kind, detail: String(detail).slice(0, 300) });
  addEventListener("error", (e) => note("error", e.message));
  addEventListener("unhandledrejection", (e) => note("error", e.reason?.message ?? e.reason));
  for (const type of ["longtask", "long-animation-frame"])
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          if (e.duration > 40)
            notes.push({
              t: Math.round(e.startTime),
              kind: type,
              detail: `${Math.round(e.duration)} ms ${(e.scripts ?? []).map((s) => `${s.invoker} ${s.sourceFunctionName} ${Math.round(s.duration)}`).join(", ")}`.slice(0, 300),
            });
      }).observe({ type, buffered: true });
    } catch {}

  const COLUMNS = [
    "t", "y", "drawn", "still", "view", "bare", "hero", "about", "exp", "contact", "headX", "headY", "hipX", "hipY", "deskGap",
    "camX", "camY", "camZ", "posX", "posY", "posZ", "rotY", "seated", "materialise", "progress", "reveal", "meshes", "groups",
  ];

  let seen = null; // the last drawn frame
  // Where the canvas is on the screen: how many pixels of its height show, and how
  // many the stage and Contact have in view without the canvas behind them.
  let place = [0, 0];
  const measure = (canvas) => {
    if (location.pathname !== "/") return (place = [0, 0]);
    const at = canvas.getBoundingClientRect();
    const part = (top, bottom) => Math.max(0, Math.min(innerHeight, bottom) - Math.max(0, top));
    let bare = 0;
    for (const q of [".intro-wrapper", ".home-contact"]) {
      const box = document.querySelector(q)?.getBoundingClientRect();
      if (box) bare += part(box.top, box.bottom) - part(Math.max(box.top, at.top), Math.min(box.bottom, at.bottom));
    }
    place = [Math.round(part(at.top, at.bottom)), Math.round(bare)];
  };
  let drawn = 0;
  const watch = (qa) => {
    const gl = qa.renderer.getInstance();
    const mesh = qa.avatar.getMesh();
    const head = mesh.getObjectByName("headBone");
    const hips = mesh.getObjectByName("hipsBone");
    const parts = [];
    mesh.traverse((o) => o.isMesh && parts.push(o));
    const point = head.position.clone();
    const canvas = gl.domElement;
    const spot = (object) => {
      point.setFromMatrixPosition(object.matrixWorld).project(qa.camera.instance);
      return [(point.x * canvas.clientWidth) / 2, (-point.y * canvas.clientHeight) / 2];
    };
    const shown = (o) => {
      for (; o; o = o.parent) if (!o.visible) return false;
      return true;
    };
    const bits = (list, test) => list.reduce((sum, o, i) => sum + (test(o) ? 2 ** i : 0), 0);
    const render = gl.render;
    gl.render = function (scene, camera) {
      render.call(this, scene, camera);
      if (scene !== qa.scene.instance || camera !== qa.camera.instance) return;
      drawn++;
      const w = qa.sceneWeights;
      const a = qa.avatar;
      const at = a.transform.position;
      seen = [
        w.hero, w.about, w.experience, w.contact, ...spot(head), ...spot(hips), at.distanceTo(qa.workstation.group.position),
        ...camera.position.toArray(), at.x, at.y, at.z, a.transform.rotation.y,
        a.seated.value, a.materialise.value, a.uniforms.uProgress.value, qa.workstation.reveal?.value ?? -1,
        bits(parts, shown), bits(scene.children, (o) => o.visible),
      ].map((n) => (Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null));
    };
    note("groups", scene_names(qa.scene.instance) + " | " + parts.map((p) => p.name).join(" "));
    // After Vue has written this frame's changes and before it is painted.
    window.__gsap.ticker.add(() => Promise.resolve().then().then().then(() => measure(canvas)));
    canvas.addEventListener("webglcontextlost", () => note("error", "the WebGL context was lost"));
    film(canvas);
  };
  const scene_names = (scene) => scene.children.map((o, i) => `${i}:${o.name || o.type}`).join(" ");

  let camera = null;
  const film = (canvas) => {
    if (new URLSearchParams(location.search).has("nofilm")) return;
    const type = ["video/webm;codecs=h264", "video/webm;codecs=vp8"].find((t) => MediaRecorder.isTypeSupported(t));
    camera = new MediaRecorder(canvas.captureStream(RATE), { mimeType: type, videoBitsPerSecond: 14e6 });
    camera.onstart = () => note("film", type);
    let queue = Promise.resolve(); // in order: a chunk out of place breaks the file
    camera.ondataavailable = (e) => e.data.size && (queue = queue.then(() => send("film", e.data, "video/webm")));
    camera.start(1000);
  };

  // ── the badge ──
  const badge = document.createElement("div");
  badge.style.cssText =
    "position:fixed;left:12px;bottom:12px;z-index:2147483647;padding:8px 12px;border-radius:8px;background:#111;color:#fff;font:600 13px/1.4 system-ui;pointer-events:none;white-space:pre";
  const say = (text, colour = "#111") => ((badge.textContent = text), (badge.style.background = colour));
  let marks = 0;
  let done = false;
  const mark = () => {
    marks++;
    note("mark", `#${marks} y=${Math.round(scrollY)}`);
    say(`Marked glitch ${marks}`, "#c2410c");
    setTimeout(() => say(label()), 900);
  };
  const finish = () => {
    if (done) return;
    done = true;
    if (camera?.state === "recording") camera.stop();
    note("done", `${marks} marks`);
    setTimeout(async () => (await flush(), await send("done", "{}"), say("Recording saved. Thank you!", "#166534")), 600);
  };
  addEventListener("keydown", (e) => {
    if (e.target.closest?.("input, textarea") || e.ctrlKey || e.metaKey) return;
    if (e.code === "KeyG" && !e.repeat) mark();
    if (e.code === "KeyF" && !e.repeat) finish();
  }, true);

  // ── one row a frame ──
  let fps = 0;
  let last = 0;
  let moved = 0;
  let scrolledFor = 0;
  const label = () => `● REC ${fps} fps   G = it glitched now   F = finished`;
  const flush = () => {
    if (!rows.length && !notes.length) return;
    const body = JSON.stringify({ columns: COLUMNS, size: [innerWidth, innerHeight, devicePixelRatio], path: location.pathname, rows, notes });
    rows = [];
    notes = [];
    return send("rows", body);
  };
  let before = 0;
  const frame = (t) => {
    if (done) return;
    requestAnimationFrame(frame);
    const y = Math.round(scrollY * 10) / 10;
    rows.push([Math.round(t * 100) / 100, y, drawn, document.querySelector(".three-poster") ? 1 : 0, ...place, ...(seen ?? [])]);
    if (y !== last) (scrolledFor += Math.min(t - moved, 100)), (moved = t);
    last = y;
    fps++;
    if (t - before >= 1000) {
      const now = Math.round((fps * 1000) / (t - before));
      before = t;
      fps = now;
      if (!badge.textContent.startsWith("Marked")) say(label());
      fps = 0;
      void flush();
      // Forgotten to press F: a minute without scrolling ends it, once there was a real scroll.
      if (!auto && scrolledFor > 5000 && t - moved > 60000) finish();
    }
  };
  addEventListener("pagehide", () => {
    if (rows.length) navigator.sendBeacon(`/__rec/rows?id=${id}`, new Blob([JSON.stringify({ columns: COLUMNS, size: [innerWidth, innerHeight, devicePixelRatio], path: location.pathname, rows, notes })], { type: "application/json" }));
  });

  // ── the cases, scrolled by themselves ──
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const wheel = (dy) => document.documentElement.dispatchEvent(new WheelEvent("wheel", { deltaY: dy, bubbles: true, cancelable: true }));
  /** Turns the wheel until the page is at `to`, `step` px every `every` ms, then lets it settle. */
  const roll = async (to, step, every) => {
    const way = Math.sign(to - scrollY);
    for (let k = 0; k < 4000 && (to - scrollY) * way > step / 2; k++) wheel(step * way), await wait(every);
    await wait(700);
  };
  const topOf = (q) => document.querySelector(q).getBoundingClientRect().top + scrollY;
  const press = (q) => document.querySelector(q)?.click();
  const until = async (test, ms = 8000) => { for (const t = performance.now(); performance.now() - t < ms && !test(); ) await wait(50); };
  const seams = () => [topOf("#about"), topOf("#about") * 0.55 + topOf("#experience") * 0.45, topOf("#experience"), (topOf("#experience") + topOf("#projects")) / 2, topOf("#projects") - innerHeight, topOf("#contact")];
  const CASES = {
    1: async () => { scrollTo(0, 0); await wait(600); await roll(topOf("#projects"), 60, 40); },
    2: async () => roll(0, 60, 40),
    3: async () => { await roll(1e6 && document.documentElement.scrollHeight - innerHeight, 700, 16); await roll(0, 700, 16); },
    4: async () => { for (let y = 0; y < topOf("#projects"); y += 850) await roll(y, 110, 30); },
    5: async () => { for (const y of seams()) { await roll(y - 300, 400, 20); for (let k = 0; k < 3; k++) await roll(y + 350, 180, 16), await roll(y - 350, 180, 16); } },
    6: async () => { for (const i of [0, 1, 2, 3, 0, 3]) { document.querySelectorAll(".header-home-link")[i]?.click(); await wait(2200); } scrollTo(0, 0); await wait(800); },
    7: async () => { await roll(topOf("#projects"), 700, 16); press('a[href="/project/monday"]'); await until(() => location.pathname !== "/"); await wait(1500); history.back(); await until(() => location.pathname === "/"); await wait(1200); await roll(topOf("#projects") - innerHeight * 3, 200, 16); },
    8: async () => { await roll(0, 700, 16); press(".hero-objects button"); await wait(4200); dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true })); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true })); await wait(1200); await roll(topOf("#about") + 600, 200, 16); },
    9: async () => { await roll(0, 700, 16); await wait(9000); await roll(topOf("#about") + 500, 90, 20); await roll(0, 90, 20); },
  };
  const replay = async (folder) => {
    const track = await (await fetch(`/__rec/track?of=${folder}`)).json();
    note("case", "replay");
    const start = performance.now();
    let k = 0;
    await new Promise((done) => {
      const step = () => {
        const t = performance.now() - start;
        while (track[k + 1]?.[0] <= t) k++;
        const [a, b] = [track[k], track[k + 1]];
        if (!b) return window.__gsap.ticker.remove(step), done();
        window.__lenis.scrollTo(a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]), { immediate: true, force: true });
      };
      window.__gsap.ticker.add(step, false, true); // first in the frame, where Lenis itself runs
    });
    await wait(800);
    finish();
  };
  const play = async () => {
    for (const n of auto && /\d/.test(auto) ? auto.split(",") : Object.keys(CASES)) {
      note("case", n);
      await CASES[n]();
    }
    note("case", "end");
    finish();
  };

  addEventListener("DOMContentLoaded", async () => {
    document.body.append(badge);
    say("Recorder is getting ready...");
    requestAnimationFrame(frame);
    while (!window.__qa) await wait(30);
    watch(window.__qa);
    const again = new URLSearchParams(location.search).get("replay");
    if (!auto && !again) return;
    while (document.querySelector(".preloader")) await wait(50);
    await wait(1500);
    void (again ? replay(again) : play());
  });
})();
