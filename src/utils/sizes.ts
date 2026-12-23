import EventEmitter from "./EventEmitter";

export const BREAKPOINTS = {
  sm: 480,
  md: 840,
  lg: 1024,
  xl: 1280,
} as const satisfies Record<string, number>;

const BREAKPOINT_ORDER = ["xl", "lg", "md", "sm"];

const getBreakpoint = (width: number) => {
  return BREAKPOINT_ORDER.find((key) => width >= BREAKPOINTS[key as keyof typeof BREAKPOINTS]) || "sm";
};

class Sizes extends EventEmitter<{
  resize: { width: number; height: number; pixelRatio: number };
  hide: void;
  show: void;
}> {
  width: number;
  height: number;
  pixelRatio: number;
  breakpoint: keyof typeof BREAKPOINTS;
  visible: boolean;
  aspectRatio: number;
  isLandscape: boolean;
  resizeObserver: ResizeObserver | null;

  constructor() {
    super();
    this.width = 0;
    this.height = 0;
    this.aspectRatio = 0;
    this.pixelRatio = 1;
    this.breakpoint = "md";
    this.visible = true;
    this.isLandscape = false;
    this.resizeObserver = null;

    this.init();
  }

  init() {
    // Use ResizeObserver for more accurate and performant resize detection
    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });

    // Observe the document element for size changes
    this.resizeObserver.observe(document.documentElement);

    window.addEventListener("visibilitychange", this.visibilityChange.bind(this));
    this.resize();
  }

  visibilityChange() {
    this.visible = document.visibilityState === "visible";
    if (this.visible) {
      this.emit("show");
    } else {
      this.emit("hide");
    }
  }

  matchMedia(breakpoint: keyof typeof BREAKPOINTS) {
    const breakpointOrder: (keyof typeof BREAKPOINTS)[] = ["sm", "md", "lg", "xl"];
    const currentIndex = breakpointOrder.indexOf(this.breakpoint);
    const targetIndex = breakpointOrder.indexOf(breakpoint);
    return currentIndex >= targetIndex;
  }

  setViewportUnits() {
    // Every read before the first write: a read after one makes the browser
    // work out the whole page again, and these used to alternate.
    const { innerWidth, innerHeight } = window;
    const { clientWidth, clientHeight, style } = document.documentElement;
    const units = {
      "--vh": `${0.01 * innerHeight}px`,
      "--dvh": `${0.01 * innerHeight}px`,
      "--svh": `${0.01 * clientHeight}px`,
      "--lvh": "1vh",
      "--vw": `${0.01 * innerWidth}px`,
      "--dvw": `${0.01 * innerWidth}px`,
      "--svw": `${0.01 * clientWidth}px`,
      "--lvw": "1vw",
    };
    for (const [name, value] of Object.entries(units)) style.setProperty(name, value);
  }

  resize() {
    this.width = Math.max(window.innerWidth, document.documentElement.clientWidth);
    this.height = window.innerHeight;
    this.aspectRatio = this.width / this.height;
    // Nothing reads this today; the renderer's cap lives in three/utils/sizes.ts
    // and is 1.5 on a GPU for fill-rate reasons explained there (and 1 on a
    // software rasteriser, see three/core/webgl.ts). Anything that starts
    // reading a pixel ratio should take the renderer's, not this one.
    this.pixelRatio = Math.min(window.devicePixelRatio, 1.5);
    this.setViewportUnits();

    this.breakpoint = getBreakpoint(this.width) as keyof typeof BREAKPOINTS;

    this.emit("resize", { width: this.width, height: this.height, pixelRatio: this.pixelRatio });

    this.isLandscape = window.matchMedia("(orientation: landscape)").matches;
  }

  destroy() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener("visibilitychange", this.visibilityChange.bind(this));
  }
}

export const sizes = new Sizes();
