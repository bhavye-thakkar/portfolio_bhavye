import garbacircleArtwork from "../../../assets/thumbnails/garbacircle.webp";
import mondayArtwork from "../../../assets/thumbnails/monday.webp";

import type { ProjectPreview } from "../../types";

/**
 * The Projects grid, in order: two written-up projects, each with its own key
 * art and case study, then PreviewCard.vue's "Start a project with me" card.
 * A new project is a file in `../en/`, a row here and its slug in `../index.ts`.
 */
export default [
  {
    title: "Garba Circle",
    slug: "garbacircle",
    thumbnail: garbacircleArtwork,
    description: "Navratri & Garba app",
    // Every claim is on the case study page: the APK, the product copy, and
    // the three tags.
    summary:
      "Garba Circle, an Android app for Navratri: discover garba grounds, build your team and compete. Built with Flutter, Node.js and PostgreSQL by Bhavye Thakkar.",
  },
  {
    title: "Monday",
    slug: "monday",
    thumbnail: mondayArtwork,
    description: "AI assistant for Windows PCs",
    share: "/meta/monday.jpg",
    // The case study's first paragraph and its tags, nothing beyond them.
    summary:
      "Monday, a local-first AI assistant for Windows that works the PC from a notch at the top of the screen. Built with Python, Qt, FastAPI and SQLite. MIT-licensed.",
  },
] satisfies ProjectPreview[];
