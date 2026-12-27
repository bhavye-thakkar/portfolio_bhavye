// The songs (src/content/songs.ts), their files, and the motion of their discs.
// node --experimental-strip-types tests/songs.mjs
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { ROOM_SONG, songs } from "../src/content/songs.ts";
import { SLIDE, SWING, nearest, offsetOf, poseOf, restAfter, springStep, wrapIndex } from "../src/features/songs/cascade.ts";

const files = readdirSync(new URL("../src/assets/songs", import.meta.url), { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name);
const having = (endings) => files.filter((name) => endings.test(name)).map((name) => name.replace(endings, ""));
const [sounds, covers] = [having(/\.(mp3|m4a|ogg)$/), having(/\.(jpe?g|png|webp)$/)];
for (const { file, title, artist } of songs) {
  assert(title && artist, `${file}: no title or no artist`);
  assert(sounds.includes(file), `${title}: src/assets/songs/${file}.mp3 is not there`);
  assert(covers.includes(file), `${title}: src/assets/songs/${file}.jpg is not there`);
}
// Every file in the folder is built into the site, listed or not.
for (const name of new Set([...sounds, ...covers])) assert(songs.some(({ file }) => file === name), `src/assets/songs/${name}: no line in songs.ts`);
assert(songs.some(({ file }) => file === ROOM_SONG), `${ROOM_SONG}: the room's song is not in the list`);
assert(songs.length >= 5, "a row of fewer than five discs shows its ends");

// The row has no ends, and always goes the short way.
assert.equal(wrapIndex(-1, 7), 6);
assert.equal(offsetOf(6, 0, 7), -1);
assert.equal(nearest(0, 6, 7), 7);
assert.equal(nearest(6, 14, 7), 13);
assert.equal(restAfter(2.4, 100), 5);

// Both springs arrive, and a frame a second long does not throw them.
for (const spring of [SLIDE, SWING])
  for (const dt of [1 / 144, 1 / 60, 1]) {
    let [x, v] = [0, 0];
    for (let time = 0; time < 3; time += dt) [x, v] = springStep(x, v, 1, spring, dt);
    assert(Math.abs(x - 1) < 1e-3 && Math.abs(v) < 1e-2, `at ${dt} s a frame it ends on ${x}`);
  }

// A disc is not to be seen where a row jumps from one end to the other, however short.
for (const n of [5, 7, 12]) assert(poseOf(-n / 2, -n / 2, n).opacity < 0.01 && (n / 2 > 2.8 || poseOf(n / 2, n / 2, n).opacity < 0.01));

console.log(`songs: ok, ${songs.length} of them`);
