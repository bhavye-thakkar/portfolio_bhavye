import { markReplace } from "./useFirstRoute";
import { lenis } from "./useScroll";

export const useRouter = () => {
  const push = (path: string) => {
    if (typeof window === "undefined") return;
    const [page, section] = path.split("#");
    // A link to the page it is on would only add a dead step to Back. To a section of it
    // ("/#projects" on home) it scrolls; from another page useScroll.ts does, once home is up.
    if (page === window.location.pathname) {
      if (section) lenis.value?.scrollTo(`#${section}`);
    } else {
      // The intercepted pushState in useRoute.ts will automatically trigger path updates
      window.history.pushState(null, "", path);
    }
  };

  const replace = (path: string) => {
    if (typeof window !== "undefined") {
      // Not a navigation as far as the first-route state is concerned, see useFirstRoute.ts.
      if (path !== window.location.pathname) markReplace();
      // The intercepted replaceState in useRoute.ts will automatically trigger path updates
      window.history.replaceState(null, "", path);
    }
  };

  const back = () => {
    if (typeof window !== "undefined") {
      window.history?.back?.();
    }
  };

  return {
    push,
    replace,
    back,
  };
};
