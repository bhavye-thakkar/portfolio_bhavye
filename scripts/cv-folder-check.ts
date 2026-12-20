/**
 * The CV folder's maths, checked without a browser:
 *   node --experimental-strip-types scripts/cv-folder-check.ts
 */
import assert from "node:assert/strict";
import { layoutFor, pose, restState, step } from "../src/features/cv/folder.ts";

const PAGES = 4;

// every page of the open spread stays on the stage and off its neighbours
for (const [W, H] of [[320, 568], [375, 667], [390, 844], [844, 390], [768, 1024], [1366, 650], [1440, 900], [2560, 1300]]) {
  const L = layoutFor(W, H, PAGES);
  const at = `${W}x${H}`;
  const { prints } = pose(L, restState(PAGES, true), 0);
  for (const [i, a] of prints.entries()) {
    assert(a.x - L.pw / 2 >= 0 && a.x + L.pw / 2 <= W, `${at}: page ${i} off the side`);
    assert(a.y - L.ph / 2 >= 0 && a.y + L.ph / 2 <= H, `${at}: page ${i} off the top or bottom`);
    for (const b of prints.slice(i + 1)) assert(Math.abs(a.x - b.x) >= L.pw || Math.abs(a.y - b.y) >= L.ph, `${at}: pages overlap`);
  }
}

// opens in order (clip, cover, pages), comes to rest, and closes back to exactly where it started
const S = restState(PAGES, false);
const run = (open: boolean, each?: () => void) => {
  let ms = 0;
  while (!step(S, open, 16)) {
    each?.();
    assert((ms += 16) < 8000, `${open ? "opening" : "closing"} never settles`);
  }
  return ms;
};
const opened = run(true, () => {
  if (S.cover > 0.01) assert(S.clip > 0.4, "the cover moved under the clip");
  if (S.prints.some((p) => p > 0.01)) assert(S.cover > 0.5, "a page went through the cover");
});
assert.deepEqual(S, restState(PAGES, true));
const shut = run(false, () => {
  if (S.cover < 0.9) assert(S.prints.every((p) => p < 0.1), "the cover shut on a page");
});
assert.deepEqual(S, restState(PAGES, false));

// closed halfway through opening, it still gets home
for (let ms = 0; ms < 700; ms += 16) step(S, true, 16);
run(false);
assert.deepEqual(S, restState(PAGES, false));

console.log(`cv folder: ok (opens in ${opened} ms, closes in ${shut} ms)`);
