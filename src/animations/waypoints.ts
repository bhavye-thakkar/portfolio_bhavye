import gsap from "gsap";
import { sizes } from "../utils/sizes";
import { damp, smoothstep } from "../utils/math";
import { sceneWeights, sceneWeightsInOut, stageHold, STAGE_FOLLOW } from "./scenes";
import { points } from "./waypoints-data";
import { Vector3 } from "three";

import type { SceneKey } from "./types";

const position = new Vector3();
const focus = new Vector3();
const nextPosition = new Vector3();
const nextFocus = new Vector3();

/**
 * ── A PUSH ALONG THE SOLVED SIGHT LINE ────────────────────────────────────
 *
 * Fraction of the distance from the solved camera toward its own focus, 0 =
 * off. Experience's X-ray sequence drives it, and it exists so a transition can
 * add a slow move to a framing without needing a waypoint of its own.
 *
 * The reason it is a lerp toward `focus` and not an arbitrary offset is that a
 * lerp cannot change the sight LINE, only where the camera sits along it. So
 * whatever the framing already cleared, it still clears: the Experience
 * cameras all thread a gap between the two monitors (see the clearance rule in
 * `animations/story.ts`), and a new waypoint would have had to re-derive that
 * for landscape and portrait both. This provably cannot break it.
 *
 * Keep it small. It is a dolly, not a zoom, past ~0.2 the composition starts
 * to change rather than tighten.
 */
export const dolly = { value: 0 };

const init = () => {
  updateReferences();
  gsap.ticker.add(tick);
};

function weightedAverage<T extends { x: number; y: number; z: number }>(points: T[], weights: number[]): T {
  let total = 0,
    x = 0,
    y = 0,
    z = 0;

  for (let i = 0; i < points.length; i++) {
    const w = weights[i] ?? 0;
    total += w;
    x += points[i]!.x * w;
    y += points[i]!.y * w;
    z += points[i]!.z * w;
  }

  if (total === 0) total = 1;

  return { x: x / total, y: y / total, z: z / total } as T;
}

// cache
let positions: { x: number; y: number; z: number }[] = [];
let focuses: { x: number; y: number; z: number }[] = [];
let weights: number[] = [];
let resolvedPoints: typeof points.landscape | typeof points.portrait = points.landscape;

// called when viewport or scene set changes
function updateReferences() {
  const isLandscape = sizes.isLandscape;
  resolvedPoints = isLandscape ? points.landscape : points.portrait;

  const active = Object.entries(sceneWeights).filter(([key, weight]) => weight > 0 && key in resolvedPoints) as [
    SceneKey,
    number,
  ][];

  positions = active.map(([key]) => resolvedPoints[key as keyof typeof resolvedPoints]!.position);
  focuses = active.map(([key]) => resolvedPoints[key as keyof typeof resolvedPoints]!.focus);
  /**
   * ── EASED FOR THE CAMERA ONLY ───────────────────────────────────────────
   *
   * Most scene weights ramp linearly with scroll, which is right for the fades
   * and thresholds that also read them, and wrong for a camera: a linear blend
   * travels at constant speed and stops dead where the ramp ends. Measured on
   * the whole page (1440×900, 12px steps): hero → About ran at a flat 0.38
   * units per 100px of scroll and fell to 0 in a single step, and About →
   * Experience accelerated to 1.57 and then dropped to 0.16 at the hand-over.
   *
   * Smoothstep has zero slope at both ends, so every move now eases out of one
   * framing and into the next, whichever ramp drives it. Only the camera sees
   * the eased value; `sceneWeights` itself is untouched. The Experience swings
   * are linear ramps for the same reason, easing them twice whipped the middle.
   */
  weights = active.map(([, w]) => smoothstep(w));
}

const tick = () => {
  // While the story page holds the stage it tweens `position` / `focus`
  // directly, one pose per chapter, there is no scroll for a waypoint blend
  // to read from.
  if (stageHold.value) return;

  updateReferences();

  const finalPos = weightedAverage(positions, weights);
  const finalFocus = weightedAverage(focuses, weights);

  nextPosition.set(finalPos.x, finalPos.y, finalPos.z);
  nextFocus.set(finalFocus.x, finalFocus.y, finalFocus.z);

  if (dolly.value !== 0) nextPosition.lerp(nextFocus, dolly.value);

  // Only from Experience on, where he and the desk stand still: on the way from
  // the hero to About the room and he move with the scroll, and a camera behind
  // it would frame them wrong. It fades in over About's hand-over.
  const step = damp(0, 1, STAGE_FOLLOW, gsap.ticker.deltaRatio());
  const loose = smoothstep(sceneWeightsInOut.experience.in * 2);
  position.lerp(nextPosition, 1 - loose * (1 - step));
  focus.lerp(nextFocus, 1 - loose * (1 - step));
};

const destroy = () => {
  gsap.ticker.remove(tick);
  dolly.value = 0;
};

export const waypoints = { init, points, updateReferences, position, focus, dolly, destroy };
