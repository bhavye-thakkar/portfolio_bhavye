declare module "*.glb" {
  const src: string;
  export default src;
}

declare module "*.glsl" {
  const value: string;
  export default value;
}

declare module "*.ktx2" {
  const src: string;
  export default src;
}

// page-flip ships no typings: just what BookFlip.vue uses.
declare module "page-flip" {
  // pinned at 2.0.7 in package.json: BookFlip.vue drives its internals
  export class PageFlip {
    constructor(root: HTMLElement, settings: Record<string, unknown>);
    loadFromHTML(pages: HTMLElement[]): void;
    getRender(): unknown;
    getFlipController(): unknown;
    getState(): string;
    getCurrentPageIndex(): number;
    on(event: "flip" | "changeState", callback: (e: { data: unknown }) => void): void;
    flipNext(): void;
    destroy(): void;
  }
}
