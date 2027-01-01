import fs from "node:fs";
import { transformWithEsbuild } from "vite";

import type { Plugin } from "vite";

const file = (name: string) => new URL(`../src/opening/${name}`, import.meta.url);

/**
 * ─── THE OPENING TRAVELS WITH THE PAGE ────────────────────────────────────
 *
 * The drawing (src/opening/worker.js) and its two sets of strokes go into
 * index.html itself, where `<!-- opening -->` stands. As files of their own they
 * would queue behind the fonts and the app's code, which is what kept the old
 * opening dark for 3 s on a slow line; together they are a tenth of its picture.
 * The other pages have no opening: scripts/routePages.ts takes this out of them.
 *
 * And the app's stylesheet moves from the head to `<!-- app-styles -->`, below the
 * opening: a browser neither paints nor runs a script past a stylesheet it is still
 * waiting for. Nothing above that line uses it, the opening's rules are in the head.
 */
export const opening = (): Plugin => ({
  name: "opening",
  configureServer: (server) => {
    server.watcher.on("change", (changed) => {
      if (/[\\/]src[\\/]opening[\\/]/.test(changed)) server.ws.send({ type: "full-reload" });
    });
  },
  transformIndexHtml: {
    order: "post",
    async handler(html) {
      const { code } = await transformWithEsbuild(fs.readFileSync(file("worker.js"), "utf8"), "worker.js", { minify: true });
      const data = (id: string, text: string) => `<script type="text/plain" id="opening-${id}">${text}</script>`;
      const strokes = ["landscape", "portrait"].map((name) => data(name, fs.readFileSync(file(`${name}.bin`), "base64")));
      const styles = html.match(/[ \t]*<link rel="stylesheet"[^>]*>\r?\n?/g) ?? [];
      for (const mark of ["<!-- opening -->", "<!-- app-styles -->"]) if (!html.includes(mark)) throw new Error(`[opening] no ${mark} in index.html`);
      return styles
        .reduce((rest, tag) => rest.replace(tag, ""), html)
        .replace("<!-- opening -->", () => [data("worker", code.trim()), ...strokes].join("\n      "))
        .replace("<!-- app-styles -->", () => styles.join("").trim());
    },
  },
});
