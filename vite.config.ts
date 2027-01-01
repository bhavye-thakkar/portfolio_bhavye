import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import glsl from "vite-plugin-glsl";
import { opening } from "./scripts/opening";
import { routePages } from "./scripts/routePages";
import { resolveOrigin } from "./scripts/siteOrigin";
import { swManifest } from "./scripts/swManifest";

import type { Connect, Plugin } from "vite";

/**
 * `/sitemap` serves public/sitemap.xml, in `vite` and `vite preview`, instead
 * of falling through to the SPA and its 404 page. Production does the same in
 * public/_redirects (Netlify) and vercel.json.
 */
const sitemapAlias = (): Plugin => {
  const rewrite: Connect.NextHandleFunction = (req, _res, next) => {
    if (/^\/sitemap\/?(\?|$)/.test(req.url ?? "")) req.url = "/sitemap.xml";
    next();
  };
  return {
    name: "sitemap-alias",
    configureServer: (server) => {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer: (server) => {
      server.middlewares.use(rewrite);
    },
  };
};

export default defineConfig({
  plugins: [
    sitemapAlias(),
    opening(),
    routePages(),
    swManifest(),
    vue(),
    glsl({
      include: ["**/*.glsl", "**/*.vert", "**/*.frag"],
      defaultExtension: "glsl",
      warnDuplicatedImports: false,
    }),
  ],
  // The canonical origin, decided by the deployment (scripts/siteOrigin.ts):
  // `site` in src/content/profile.ts reads it, and route-pages stamps it into
  // the built HTML, sitemap, robots.txt and llms.txt.
  define: {
    __SITE_ORIGIN__: JSON.stringify(resolveOrigin()),
  },
  server: {
    port: 3000,
    strictPort: true,
    // This PC only: the dev server hands out any file in the project folder to whoever can reach it.
    // To see the site on a phone, open the built one (`npm run preview`), which only has dist/.
    host: "localhost",
  },
  preview: {
    host: true,
  },
  resolve: {
    extensions: [".js", ".jsx", ".ts", ".tsx", ".json", ".ogg", ".wav", ".glsl", ".ktx2"],
  },
  assetsInclude: ["**/*.svg", "**/*.gltf", "**/*.glb", "**/*.png", "**/*.jpg", "**/*.ktx2"],
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: `@use "/src/assets/styles/mixins.scss";`,
      },
    },
  },
  build: {
    outDir: "./dist",
    sourcemap: false,
    emptyOutDir: true,
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        inlineDynamicImports: false,
        // The libraries apart from the site's own code: they change on an update, the site changes on
        // every deploy, and a returning visitor used to fetch all of three.js again for a changed word.
        manualChunks: { vendor: ["three", "gsap", "vue", "lenis", "howler"] },
        // The source name first: an image's file name is a (small) search signal.
        assetFileNames: "assets/[name]-[hash].[ext]",
        entryFileNames: "chunks/[name]-[hash].js",
        chunkFileNames: "chunks/[hash].js",
      },
    },
  },
});
