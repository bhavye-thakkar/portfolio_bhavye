import { avatar } from "./avatar";
import { avatarHologram } from "./avatar/hologram";
import { contact } from "./contact";
import { darkPlane } from "./dark-plane";
import { gridFloor } from "./grid-floor";
import { lab } from "./lab";
import { room } from "./room";
import { sleepingSprite } from "./contact/sleeping-sprite";
import { workstation } from "./workstation";
import { renderer } from "../core/renderer";
import { resources } from "../../utils/resources";
import { sources, type Source } from "../../sources";

/**
 * ─── STAGED INIT ──────────────────────────────────────────────────────────
 *
 * Building every object and compiling every shader used to happen in ONE
 * synchronous block inside the resources "ready" handler. Downloads finished
 * in under a second and the preloader then sat on a frozen main thread for
 * the whole of that block, the entire "loading takes too long" complaint
 * was this, not the network.
 *
 * `initHero` is only what the first visible frame needs: the room and the
 * avatar sitting in it. Everything else exists as module-scope groups the
 * timelines can already tween, and assembles one group per frame, ordered by
 * how soon scrolling can reach it (About's stage first, Contact's last). The
 * full shader compile runs at the end, async, so a first scroll is warm
 * without ever blocking boot.
 *
 * Nothing here may gate the opening: a shader link blocks the main thread, and
 * the fill of an older loader stopped animating entirely while it waited on a
 * hero compile. It runs behind the opening's door, whose move and his walk are
 * compositor animations the long tasks cannot stall, and the page never waits
 * for it (usePreloader). The hero's materials compile on the first render, the
 * way they always did; the win is that only the hero is in the scene at that
 * point instead of all nine object groups.
 */
const initHero = () => {
  // The hologram must exist before the avatar: avatar's animations module
  // builds clip actions against the hologram mesh in the same init.
  avatarHologram.init();
  avatar.init();
  room.init();
  // A cold link to a story page opens on him at his desk, so the desk is part of its first frame.
  if (avatar.seated.value) workstation.init();
};

let deferId = 0;

/**
 * Every file texture still on its way to the GPU. Contact's 1024px atlas decoded
 * and uploaded on the frame Contact first scrolled in, the longest stall of a
 * first scroll (172 ms on an 8x-slowed phone profile, gone on the second). After
 * the groups: their inits set flipY and colour space, which an upload bakes in.
 * One a frame: all of them in one was the longest task of the build after the hero.
 */
const uploads = (later: boolean) =>
  sources
    .filter((source: Source) => source.type === "texture" && !!source.later === later)
    .map(({ name }) => () => {
      if (resources.items[name]) renderer.getInstance().initTexture(resources.items[name]);
    });

const initDeferred = async () => {
  const runId = ++deferId;
  /** One stage a frame; false once the scene was torn down. */
  const run = async (stages: (() => unknown)[]) => {
    for (const stage of stages) {
      await new Promise(requestAnimationFrame);
      if (runId !== deferId) return false;
      stage();
    }
    return true;
  };

  const built = await run([
    () => {
      gridFloor.init();
      darkPlane.init();
    },
    () => lab.init(),
    () => workstation.init(),
    ...uploads(false),
    () => renderer.compile().catch(() => {}),
  ]);

  // The bottom of the page: its files are the last to arrive (sources.ts).
  await resources.complete;
  if (!built || resources.failed.size) return;
  await run([
    () => {
      contact.init();
      sleepingSprite.init();
    },
    ...uploads(true),
    () => renderer.compile().catch(() => {}),
  ]);
};

const destroy = () => {
  deferId++;
  avatarHologram.destroy();
  avatar.destroy();
  contact.destroy();
  darkPlane.destroy();
  gridFloor.destroy();
  lab.destroy();
  room.destroy();
  sleepingSprite.destroy();
  workstation.destroy();
};

export const objects = { initHero, initDeferred, destroy };
