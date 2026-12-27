import { ref } from "vue";

/**
 * Are the songs up? The orange speaker on the desk opens them. A module ref and
 * not a route, for the reasons in `../cv/state.ts`: they are what is inside a
 * prop in the room, not a page.
 */
export const songsOpen = ref(false);
/** Faded all the way in: nothing of the room is to be seen, so the room need not be drawn. */
export const songsCover = ref(false);

/** What had the focus, to give it back to. Read here: the page goes inert with `songsOpen`, and loses it. */
let opener: Element | null = null;

export const songsPanel = {
  open: () => {
    opener = document.activeElement;
    songsOpen.value = true;
  },
  close: () => {
    songsCover.value = false;
    songsOpen.value = false;
  },
  /** Once the page is no longer inert. */
  giveFocusBack: () => {
    if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  },
};
