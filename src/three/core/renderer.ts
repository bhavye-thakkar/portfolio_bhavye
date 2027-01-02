import { WebGLRenderer, Vector3 } from "three";
import gsap from "gsap";
import { scene } from "./scene";
import { renderTarget } from "./renderTarget";
import { camera } from "./camera";
import { sceneWeights, stageHold } from "../../animations/scenes";
import { colors } from "../common/colors";
import { threeSizes } from "../utils/sizes";
import { webglAvailable, webglSoftware, markSceneFailed, sceneDrawn, sceneFailed, sceneLive } from "./webgl";

// The probe lives in `./webgl` (sizes.ts needs it too, and imports here would
// be a cycle); re-exported so the existing importers keep their path.
export { webglAvailable, webglSoftware };

let instance: WebGLRenderer | null = null;
let canvas: HTMLCanvasElement | null = null;
let visible = true;
let isActive = false;

/**
 * ── NO FRAMES FOR A CANVAS NOBODY CAN SEE ──────────────────────────────────
 *
 * Between the Experience ride-out and the Contact section the canvas is parked
 * below the Projects grid, entirely off-screen, and it used to render the full
 * scene every frame anyway. That is the whole GPU budget spent while the
 * visitor reads a DOM section, and it is also what the project page transition
 * competed with: the card grid is exactly where that click happens.
 *
 * No section has any weight there, and the weights are this frame's: the first
 * frame that shows the canvas again is drawn (see `contactOnStage`, scenes.ts).
 * While a page holds the stage they are frozen, and it is always in view.
 */
const onScreen = () =>
  stageHold.value || sceneWeights.hero + sceneWeights.about + sceneWeights.experience + sceneWeights.contact > 0;

/** Set once, the first time this renderer draws; see `sceneLive` in ./webgl. */
let drawn = false;
// A lost context clears the canvas and three stops drawing until the browser
// hands it back, which on a phone under memory pressure it may never do. The
// still in Home.vue covers the gap either way.
const onContextLost = () => markSceneFailed("the WebGL context was lost");
const onContextRestored = () => {
  sceneFailed.value = false;
};

const emptyVector = new Vector3();

const init = (_canvas: HTMLCanvasElement | null) => {
  if (instance) return;
  canvas = _canvas;
  instance = new WebGLRenderer({
    canvas: canvas!,
    // No MSAA on a software rasteriser: four samples a pixel and the resolve
    // are CPU time there, and the edges it smooths are not worth a frame rate
    // in the teens. See the CPU-mode note in `./webgl`.
    antialias: !webglSoftware,
    alpha: false,
  });
  // Error checking reads each program's link status and info logs right after
  // linking, which blocks the main thread until the driver has finished, the
  // opposite of what compileAsync is for. Profiled at 84ms of getShaderInfoLog
  // on the way back from a project page. Kept in dev, where the logs are wanted.
  instance.debug.checkShaderErrors = import.meta.env.DEV;

  canvas?.addEventListener("webglcontextlost", onContextLost);
  canvas?.addEventListener("webglcontextrestored", onContextRestored);

  gsap.ticker.add(tick);
  threeSizes.on("resize", resize);
  resize();
};

const getInstance = () => {
  if (!instance) throw new Error("Renderer not initialized");
  return instance;
};

const resize = () => {
  if (!instance) return;
  instance.setSize(threeSizes.width, threeSizes.height, false);
  instance.setPixelRatio(threeSizes.pixelRatio);
};

/**
 * ── THE FRAME IS DRAWN LAST ───────────────────────────────────────────────
 *
 * This tick is added at boot, before the avatar's, the hologram's, the lab's
 * and the workstation's, so it used to draw the scene BEFORE they updated: the
 * frame showed his pose and position from the previous scroll position while
 * the room, the pod and the desk (tweened straight onto their groups by the
 * scroll timelines) were already at the new one. On a slow scroll that is a
 * pixel; on a fast one it is a frame's worth of travel, and he and the desk
 * visibly came apart and snapped back together (owner, 2026-12-18: "if I
 * scroll fast or very slow the model glitches").
 *
 * So the draw is queued to the END of this frame's ticker run: GSAP's loop
 * re-reads its listener count, so a callback added during the run still runs
 * in it, after every update that was already in the list.
 */
const tick = () => {
  gsap.ticker.add(draw, true);
};

/**
 * The room is live when the GPU has FINISHED its first frame, not when it was
 * asked for it: the shaders compile in between, and with the still gone by then
 * the hero stood empty for 0.14 s on the live site (2027-01-01).
 */
const announce = (gl: WebGL2RenderingContext) => {
  sceneDrawn.value = true;
  const frame = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  const check = () => {
    const waiting = frame && instance && !gl.isContextLost() && gl.getSyncParameter(frame, gl.SYNC_STATUS) !== gl.SIGNALED;
    // one frame more, for the page to have shown it
    requestAnimationFrame(waiting ? check : () => (sceneLive.value = true));
  };
  requestAnimationFrame(check);
};

const draw = () => {
  const shouldBeVisible = !camera.instance.position.equals(emptyVector) && isActive;

  if (canvas && shouldBeVisible !== visible) {
    canvas.style.visibility = shouldBeVisible ? "visible" : "hidden";
    visible = shouldBeVisible;
  }

  if (!instance || !shouldBeVisible || !onScreen()) return;

  // The Experience scene keeps the same grid-floor backdrop, so it needs the
  // render target refreshed too, its camera moves through three beats.
  if (sceneWeights.about > 0.001 || sceneWeights.experience > 0.001) {
    renderTarget.render();
  }

  const color = sceneWeights.contact > 0.001 ? colors.beigeDark : colors.beigeLight;
  instance.setClearColor(color);
  instance.render(scene.instance, camera.instance);
  if (!drawn) {
    drawn = true;
    announce(instance.getContext() as WebGL2RenderingContext);
  }
};

/**
 * `compileAsync` prepares its materials synchronously and then links the
 * programs via KHR_parallel_shader_compile where the driver offers it, so the
 * link leaves the main thread free. The preparing does not: for the whole scene
 * at once it was one task of about a second on a slow phone, so it goes one
 * group a frame. (three counts lights in the group AND in its scene, so a group
 * with lights of its own would compile the wrong programs here. The only lights
 * are the orchid's, at the scene's root for that reason.)
 */
const compile = async () => {
  const linking: Promise<unknown>[] = [];
  for (const target of [scene.instance, renderTarget.scene]) {
    for (const group of [...target.children]) {
      if (!instance) return;
      linking.push(instance.compileAsync(group, camera.instance, target));
      await new Promise(requestAnimationFrame);
    }
  }
  await Promise.all(linking);
  if (instance) renderTarget.render();
};

const setIsActive = (value: boolean) => {
  isActive = value;
};

const destroy = () => {
  if (!instance) return;
  canvas?.removeEventListener("webglcontextlost", onContextLost);
  canvas?.removeEventListener("webglcontextrestored", onContextRestored);
  drawn = false;
  instance.dispose();
  gsap.ticker.remove(tick);
  instance = null;
  visible = true;
};

export const renderer = { init, destroy, getInstance, compile, setIsActive };
