import { WebGLRenderer, Vector3 } from "three";
import gsap from "gsap";
import { scene } from "./scene";
import { renderTarget } from "./renderTarget";
import { camera } from "./camera";
import { sceneWeights } from "../../animations/scenes";
import { colors } from "../common/colors";
import { threeSizes } from "../utils/sizes";
import { webglAvailable, webglSoftware, markSceneFailed, sceneFailed, sceneLive } from "./webgl";

import type { Camera, Object3D, Scene } from "three";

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
 * The margin wakes the renderer a quarter of a screen before the canvas
 * scrolls in, so it never shows a stale frame on the way back into view.
 */
let onScreen = true;
let onScreenObserver: IntersectionObserver | null = null;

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

  if (canvas && "IntersectionObserver" in window) {
    onScreenObserver = new IntersectionObserver(
      (entries) => {
        onScreen = entries[entries.length - 1]?.isIntersecting ?? true;
      },
      { rootMargin: "25% 0px" },
    );
    onScreenObserver.observe(canvas);
  }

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

const draw = () => {
  const shouldBeVisible = !camera.instance.position.equals(emptyVector) && isActive;

  if (canvas && shouldBeVisible !== visible) {
    canvas.style.visibility = shouldBeVisible ? "visible" : "hidden";
    visible = shouldBeVisible;
  }

  if (!instance || !shouldBeVisible || !onScreen) return;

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
    sceneLive.value = true;
  }
};

const compile = async () => {
  await Promise.all([compileScene(camera.instance, scene.instance), compileScene(camera.instance, renderTarget.scene)]);
};

const setIsActive = (value: boolean) => {
  isActive = value;
};

const compileScene = async (camera: Camera, sceneToCompile: Scene) => {
  if (!instance) {
    console.error("Renderer not initialized");
    return;
  }

  const invisibleObjects: Object3D[] = [];
  const instancedWithOriginalCullState: [Object3D, boolean][] = [];

  sceneToCompile.traverse((child) => {
    if (child.visible === false) {
      invisibleObjects.push(child);
      child.visible = true;
    }

    if (child.frustumCulled === true) {
      instancedWithOriginalCullState.push([child, child.frustumCulled]);
      child.frustumCulled = false; // Ensure it's rendered
    }
  });

  /**
   * `compileAsync` gathers the scene's materials synchronously (so the
   * visibility juggling above/below stays correct) and then links the
   * programs via KHR_parallel_shader_compile where the driver offers it -
   * the main thread stays free instead of freezing for the whole link, which
   * is what used to hold the preloader up for seconds after the downloads
   * were already done.
   */
  const compiled = instance.compileAsync(sceneToCompile, camera);

  invisibleObjects.forEach((child) => (child.visible = false));
  instancedWithOriginalCullState.forEach(([child, originalState]) => {
    child.frustumCulled = originalState;
  });

  await compiled;

  renderTarget.render();
};

const destroy = () => {
  if (!instance) return;
  canvas?.removeEventListener("webglcontextlost", onContextLost);
  canvas?.removeEventListener("webglcontextrestored", onContextRestored);
  drawn = false;
  instance.dispose();
  gsap.ticker.remove(tick);
  onScreenObserver?.disconnect();
  onScreenObserver = null;
  onScreen = true;
  instance = null;
  visible = true;
};

export const renderer = { init, destroy, getInstance, compile, setIsActive };
