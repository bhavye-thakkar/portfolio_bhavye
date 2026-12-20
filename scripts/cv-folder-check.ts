/**
 * The CV folder's maths, checked without a browser:
 *   node --experimental-strip-types scripts/cv-folder-check.ts
 */
import assert from "node:assert/strict";
import { PAGE_W, layoutFor, pageWidthFor, pose, restState, stageHeight, step } from "../src/features/cv/folder.ts";

const VIEWS: [number, number, boolean][] = [
  // width, height, two pages side by side?
  [320, 568, false],
  [390, 844, false],
  [748, 842, false],
  [844, 390, false],
  [820, 1180, false],
  [1280, 720, false],
  [1366, 650, false],
  [1440, 789, true],
  [1440, 900, true],
  [1536, 730, true],
  [1920, 1080, true],
  [2560, 1300, true],
];

for (const [W, H, double] of VIEWS) {
  const at = `${W}x${H}`;
  const heights = pageWidthFor(W) === PAGE_W ? [944, 944] : [1700, 1150];
  const L = layoutFor(W, H, heights);
  assert.equal(L.double, double, `${at}: wrong view`);
  if (H >= 789 && W >= 700) assert(stageHeight(L, 0) === H || !double, `${at}: the spread does not fit the screen`);
  assert(L.s * 14 >= 10, `${at}: type too small (${(L.s * 14).toFixed(1)}px)`);

  for (const page of [0, 1]) {
    const P = pose(L, restState(true, page));
    const half = (L.pw * L.s) / 2;
    const seen = L.double ? [0, 1] : [page];
    for (const i of seen) {
      const x = P.bx + P.pages[i]!.x;
      const y = P.by + P.pages[i]!.y;
      assert(x - half >= 0 && x + half <= W, `${at}: page ${i + 1} off the side`);
      assert(y >= 0 && y + heights[i]! * L.s <= stageHeight(L, page) - 40, `${at}: page ${i + 1} ends under the buttons`);
      assert.equal(P.pages[i]!.r, 0, `${at}: page ${i + 1} not straight`);
    }
    if (L.double) assert(P.pages[1]!.x - P.pages[0]!.x >= half * 2, `${at}: pages overlap`);
    else if (page === 1) assert(P.bx + P.pages[0]!.x + half < 0, `${at}: page 1 still in the way of page 2`);
  }
}

// opens in order (clip, cover, pages) and comes to rest
const S = restState(false);
assert(step(S, false, 0, 16), "a shut folder is at rest");
let ms = 0;
while (!step(S, true, 0, 16)) {
  if (S.cover > 0.01) assert(S.clip > 0.4, "the cover moved under the clip");
  if (S.pages.some((p) => p > 0.01)) assert(S.cover > 0.5, "a page went through the cover");
  assert((ms += 16) < 5000, "opening never settles");
}
assert.deepEqual(S, restState(true));

// and turns there and back
for (const page of [1, 0]) {
  let turn = 0;
  while (!step(S, true, page, 16)) assert((turn += 16) < 3000, "turning never settles");
  assert.deepEqual(S, restState(true, page));
}

console.log(`cv folder: ok (${VIEWS.length} views, opens in ${ms} ms)`);
