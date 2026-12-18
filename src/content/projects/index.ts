import type { Locale } from "../../i18n/types";

// Garba Circle and Monday are the written-up projects. A slug here must have a
// matching file in `en/` and a matching row in `previews/en.ts`; a slug left
// here without its preview row (or the reverse) is a broken card.
//
// The grid ends on an invitation, not on empty slots: PreviewCard.vue's "Start a
// project with me" card (2026-12-18). The reserved project-03…05 placeholders
// went in the same clean-up; vercel.json still sends the old /project/project-02
// to Monday.
export const projectIds = ["garbacircle", "monday"];

function simplifyModules(glob: Record<string, any>) {
  const result: Record<string, any> = {};
  for (const [path, mod] of Object.entries(glob)) {
    const match = path.match(/\/([a-z0-9_-]+)\.ts$/i);
    if (match) result[match[1] as string] = mod;
  }
  return result;
}

export const projectModules = {
  en: simplifyModules(import.meta.glob("./en/*.ts", { eager: true })),
} as const satisfies Record<Locale, Record<string, any>>;
