/**
 * ─── ONE DOWNLOAD AT A TIME, IN PAGE ORDER ────────────────────────────────
 *
 * On a slow line every picture and clip starting at once share it, so the one
 * on screen arrives as late as the last one (slow 4G, 2026-12-12: the library's
 * two visible covers took 5 s behind 28 others; Garba Circle's second clip sat
 * on screen 7.5 s while the 3D room downloaded beside it). Here the page asks
 * in order, top to bottom (components mount in that order), and each item gets
 * the line to itself until it is usable. What scrolls into view early still
 * loads at once: the browser's own lazy loading and Media.vue's warm-up do
 * that outside the queue. Home.vue waits for `mediaIdle` before the room.
 */
let tail: Promise<unknown> = Promise.resolve();

/** Waits for the first of `events` on `el`. */
export const once = (el: EventTarget, events: string[]) =>
  new Promise<void>((resolve) => events.forEach((event) => el.addEventListener(event, () => resolve(), { once: true })));

/**
 * Queues `start`, which begins one item's download and resolves when it is
 * usable. `max` ms caps a stalled item. Returns the function that drops it
 * (call it when its component unmounts, or the page after it waits).
 */
export const queueMedia = (start: () => Promise<unknown> | void, max = 15000) => {
  let gone = false;
  let drop = () => {};
  const dropped = new Promise<void>((resolve) => (drop = resolve));
  tail = tail
    .then(() => (gone ? undefined : Promise.race([start(), dropped, new Promise((resolve) => setTimeout(resolve, max))])))
    .catch(() => {});
  return () => {
    gone = true;
    drop();
  };
};

/** Resolves once everything queued, including what is queued meanwhile, is done. */
export const mediaIdle = async () => {
  for (let seen: Promise<unknown> | null = null; seen !== tail; ) await (seen = tail);
};
