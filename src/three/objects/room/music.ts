import { Box3, Mesh } from "three";
import { raycast } from "../../utils/raycast";
import { room } from ".";
import { sceneWeights } from "../../../animations/scenes";
import { songsPanel } from "../../../features/songs/state";
import { notes } from "./notes";
import { playSound } from "../../../features/sounds/utils/sounds";

import type { ClickableBox3 } from "../../types";

let mesh: Mesh | null = null;
let box3: ClickableBox3 | null = null;

/** The speaker opens the songs. (It was a second sound switch; that one is in the header.) */
const handleClick = () => {
  songsPanel.open();
  playSound("click");
};

const init = (_mesh: Mesh) => {
  mesh = _mesh;
  room.group.add(mesh);

  box3 = new Box3() as ClickableBox3;
  box3.onClick = handleClick;
  box3.hoverSound = "hover";
  raycast.boxesToCheck.push(box3);

  // Initialize notes positioned relative to music box
  notes.init({
    x: mesh.position.x,
    y: mesh.position.y,
    z: mesh.position.z,
  });
};

const tick = () => {
  if (!mesh || !box3) return;

  // Empty, a ray never meets it: not once the room has scrolled away (as in hotspots.ts).
  if (sceneWeights.hero < 0.5) {
    box3.makeEmpty();
    return;
  }
  box3.setFromObject(mesh);
  box3.expandByScalar(0.15);
};

const destroy = () => {
  if (box3) {
    raycast.boxesToCheck.splice(raycast.boxesToCheck.indexOf(box3), 1);
  }
  box3 = null;
  notes.destroy();
};

export const music = {
  init,
  tick,
  destroy,
};
