import { SRGBColorSpace, TextureLoader } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import EventEmitter from "./EventEmitter";
import { sources } from "../sources";

import type { Texture } from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Source } from "../sources";

type ResourceType = Texture | GLTF;

class Resources extends EventEmitter<{
  ready: void;
}> {
  /** Everything the first view is made of is in. */
  isReady = false;
  private allIn = () => {};
  /** Resolves when the rest is in too. */
  complete = new Promise<void>((resolve) => (this.allIn = resolve));
  items: Record<string, any> = {};
  /** Names of sources whose download failed: absent from `items`. */
  failed = new Set<string>();

  loaders: {
    gltfLoader: GLTFLoader;
    textureLoader: TextureLoader;
  };

  constructor() {
    super();

    this.loaders = {
      gltfLoader: new GLTFLoader(),
      textureLoader: new TextureLoader(),
    };
  }

  private started = false;

  /**
   * Starts the room's downloads once; Home.vue decides when (see there).
   * The first view's files at once, and only then the contact scene's: until the
   * room can be built the page shows a still of it, and on a slow line (90 KB/s)
   * 120 KB for the bottom of the page kept that still up more than a second longer.
   */
  startLoading() {
    if (this.started || this.isReady) return;
    this.started = true;
    const load = (later: boolean) =>
      Promise.all(sources.filter((source: Source) => !!source.later === later).map((source) => this.loadSource(source)));
    void load(false)
      .then(() => {
        this.isReady = true;
        this.emit("ready");
        return load(true);
      })
      .then(() => this.allIn());
  }

  private async loadSource(source: Source) {
    // A request that fails (a 404 after a bad deploy, a dropped connection, a
    // blocked host) used to be silent: "ready" never fired, and the loader sat
    // over the page for good. Now it is done without an item; the scene boot
    // reads the gap and reports a failed scene instead of a stuck one (three/index.ts).
    try {
      const item: ResourceType =
        source.type === "gltfModel"
          ? await this.loaders.gltfLoader.loadAsync(source.path)
          : await this.loaders.textureLoader.loadAsync(source.path);
      if (source.type === "texture") (item as Texture).colorSpace = SRGBColorSpace;
      this.items[source.name] = item;
    } catch (error) {
      this.failed.add(source.name);
      console.warn(`[Resources] ${source.name} failed to load from ${source.path}`, error);
    }
  }
}

export const resources = new Resources();
