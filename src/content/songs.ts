/**
 * The songs behind the orange speaker on the desk (features/songs).
 *
 * To add one, put its sound and its cover in src/assets/songs under one name
 * (`late-night.mp3` and `late-night.jpg`) and give that name a line below.
 * `node --experimental-strip-types tests/songs.mjs` says what is missing.
 */
export const LICENCES = {
  "CC0": "https://creativecommons.org/publicdomain/zero/1.0/",
  "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0/",
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
};

export type Song = {
  /** The name both files share, without the ending. */
  file: string;
  title: string;
  artist: string;
  album?: string;
  year?: string;
  /** Where it begins, in seconds, to leave out a long opening. Its bar still goes back to 0:00. */
  start?: number;
  /** One line under the row: your own on why it is here, or a credit its cover asks for. */
  note?: string;
  /** What lets this site play it, and the page that says so. CC BY asks for both to be shown. */
  licence?: keyof typeof LICENCES;
  source?: string;
};

/** The song that plays in the room when someone comes in: the name of its files. */
export const ROOM_SONG = "barque-sur-le-lac";

// In the order they stand in the row, so that warm and cool covers take turns.
export const songs: Song[] = [
  {
    file: "good-day",
    title: "It's Going To Be A Good Day",
    artist: "Purrple Cat",
    album: "Now or Never",
    year: "2019",
    licence: "CC BY 4.0",
    source: "https://archive.org/details/purrplecat-now-or-never",
  },
  {
    file: "bookworm",
    title: "Bookworm",
    artist: "Purrple Cat",
    album: "A Good Book",
    year: "2019",
    licence: "CC BY 4.0",
    source: "https://archive.org/details/purrplecat-a-good-book",
  },
  {
    file: "barque-sur-le-lac",
    title: "Barque sur le lac",
    start: 18,
    artist: "Komiku",
    album: "It's time for adventure !",
    year: "2016",
    licence: "CC0",
    source: "https://archive.org/details/Komikuitstimeforadventure",
  },
  {
    file: "someone-elses-memories",
    title: "Someone Else's Memories",
    artist: "Revolution Void",
    album: "The Politics of Desire",
    year: "2008",
    note: "Cover art after ex novo, CC BY.",
    licence: "CC BY 3.0",
    source: "https://archive.org/details/RevolutionVoid-ThePoliticsOfDesire",
  },
  {
    file: "alley-cat",
    title: "Alley Cat",
    artist: "Purrple Cat",
    album: "City Nights",
    year: "2021",
    licence: "CC BY 4.0",
    source: "https://archive.org/details/purrplecat-city-nights",
  },
  {
    file: "beautiful-day",
    title: "Beautiful Day",
    artist: "Purrple Cat",
    album: "Oasis",
    year: "2021",
    licence: "CC BY 4.0",
    source: "https://archive.org/details/purrplecat-oasis",
  },
  {
    file: "childhood-scene",
    title: "Childhood scene",
    artist: "Komiku",
    album: "It's time for adventure ! vol 3",
    year: "2017",
    licence: "CC0",
    source: "https://archive.org/details/Komiku01ChildhoodScene",
  },
  {
    file: "quick-nap",
    title: "Fight the apocalypse, but before a quick nap",
    artist: "Komiku",
    album: "It's time for adventure ! vol 4",
    year: "2017",
    licence: "CC0",
    source: "https://archive.org/details/Komiku-Its_Time_For_Adventure_Vol4",
  },
];
