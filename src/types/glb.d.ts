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
  export class PageFlip {
    constructor(root: HTMLElement, settings: Record<string, unknown>);
    loadFromHTML(pages: HTMLElement[]): void;
    getRender(): unknown;
    getCurrentPageIndex(): number;
    flipNext(): void;
    destroy(): void;
  }
}
