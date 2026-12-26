import tourVideo from "../../../assets/projects/monday/tour.mp4";
import tourPoster from "../../../assets/projects/monday/tour.webp";
import tourVertical from "../../../assets/projects/monday/tour-vertical.mp4";
import tourVerticalPoster from "../../../assets/projects/monday/tour-vertical.webp";
import dropVideo from "../../../assets/projects/monday/drop.mp4";
import dropPoster from "../../../assets/projects/monday/drop.webp";
import dropVertical from "../../../assets/projects/monday/drop-vertical.mp4";
import dropVerticalPoster from "../../../assets/projects/monday/drop-vertical.webp";
import architecture from "../../../assets/projects/monday/architecture.webp";
import limitsAgent from "../../../assets/projects/monday/limits-agent.webp";
import workspace from "../../../assets/projects/monday/workspace.webp";
import looks from "../../../assets/projects/monday/looks.webp";

import type { ProjectContent } from "../../types";

/**
 * ─── MONDAY, THE CASE STUDY ───────────────────────────────────────────────
 *
 * The full write-up, in plain words (owner, 2026-11-01: "I want the things in
 * detail, like before", after a Garba-length cut): no code names, but the
 * measured details stay. "Partly there" and "Not built yet" stay out ("he
 * hasn't done that... remove that whole section"), and nothing partial may
 * read as finished: the wake word is "on test voices", the phone app (emulator
 * only) is not mentioned. Every claim was checked against Monday's own records
 * and code (E:\monday\app, 2026-10-29/30). Re-check before adding one.
 *
 * Every picture is a real off-screen render of Monday's Qt code. THE TWO CLIPS
 * (2026-12-18, owner: "all the videos should explain the things", landscape on
 * desktop, the vertical cut on phones only, both loop) are one composition,
 * E:\monday\brag-output-2026-12-18-221736\composition\monday.html
 * (?cut=tour|drop & f=landscape|vertical, rendered by work/render.mjs, shipped
 * re-encoded at CRF 27): Monday's real Qt notch recorded off screen
 * (E:\monday\brag-output\work\anim) and the stills below, with a caption on
 * every beat. The tour explains the whole app and never shows the old
 * eyes-only pill; from frame 260 the real notch toolbar shows an eye-with-slash
 * button, which the composition covers with the same slot's chat button from
 * frame 250 (owner: "remove that eye one"). Each clip's last frame dissolves
 * into its first, so the page's `loop` has no seam. The drop section's wording
 * is checked against app/core/notch.py (ACTIONS, KIND_ACTIONS, RUNS). The card
 * art and share image are composition/cover.html. Left out on purpose: the
 * chat screens (the owner's own messages) and the "*_high" AI-limits renders.
 *
 * THE DOWNLOAD is Monday 0.4.1 (2026-12-24), on the GitHub Releases page of
 * bhavye-thakkar/monday: at 117 MB it is over GitHub's 100 MB for a file in
 * a repository. On a new version change `msi`, `note` and the text below. Phones never see the
 * button (ProjectHero.vue). THE PHONE APP (2026-11-30) is the companion's
 * release-signed APK, byte for byte E:\monday\releases\phone's
 * monday-companion-0.4.0+6030.apk, since 2026-12-23 (no hash, fingerprint or key of any kind
 * on the page: owner, 2026-12-12). It pairs with Monday 0.4.0 and newer, not with the 0.3.5 package:
 * the "Download for Android" button, on phones too. Only the desktop app is MIT-licensed
 * (app/LICENSE.md), so the copy never calls the whole repository open source.
 */
export default {
  title: "Monday",
  theme: "dark",
  tags: ["python", "qt", "fastapi", "sqlite"],
  videoBorder: false,
  live: "https://themonday.vercel.app/",
  msi: "https://github.com/bhavye-thakkar/monday/releases/download/v0.4.1/Monday-0.4.1.msi",
  apk: "/downloads/monday-companion-0.4.0.apk",
  source: "https://github.com/bhavye-thakkar/monday",
  note: "Version 0.4.1, 117 MB, for 64-bit Windows (built and tested on Windows 11). Nothing else has to be installed first. The installer is not code-signed yet, so Windows SmartScreen warns before it runs.",
  description:
    "Monday is a local-first AI assistant for Windows that works the computer it runs on.<br/><br/>Monday opens apps, drives its own browser, runs commands and watches the coding agents on the PC, all from a notch at the top of the screen. Plain code decides what may run, risky steps wait for your Approve, and the screen only ever shows what really happened.",
  components: [
    {
      type: "media",
      props: {
        type: "video",
        src: tourVideo,
        poster: tourPoster,
        mobileSrc: tourVertical,
        mobilePoster: tourVerticalPoster,
        captioned: true,
        alt: "A captioned tour of Monday: its notch at the top of a Windows desktop says Good morning; a PDF dragged up to it is copied in and summarized inside the notch; then its Home window with tasks marked Verified, talking to it from any app with Ctrl+Space, a Claude Code session it watches, the rule that sorts every step into SAFE, ASK or BLOCK, and its AI limits page with N/A where there is no number",
        caption: "A tour of Monday",
      },
    },
    {
      type: "text",
      props: {
        title: "Why I am building it",
        text: "Most assistants answer in a chat window and leave the work to me. I wanted one that does the work on my own computer, in the applications I already use, and then shows me what actually happened.<br/><br/>Monday runs entirely on the PC it controls. It only takes requests from that machine, keeps every record in one database on it, and tries free models through Ollama first, so an ordinary request does not depend on a paid cloud service. When something fails, it says Failed; when a number is unknown, it says N/A instead of guessing.",
      },
    },
    {
      type: "media",
      props: {
        type: "image",
        src: architecture,
        alt: "Monday's architecture: the desktop app talks to Monday Core on the same PC; a request passes a guard, Jev and Monday's rules, a plan, a SAFE, ASK or BLOCK ruling for each step, the work itself, a check and a receipt, then an event stream back to the window; the work is done by computer control, Monday's own Chrome, a terminal, Office, Hermes Agent, coding agents and Ollama; records live in one database and an Obsidian vault",
        caption: "How a request moves: rules, plan, ruling, work, proof",
        focus: 50,
      },
    },
    {
      type: "text",
      props: {
        title: "Architecture",
        text: "Monday is two programs. The desktop app owns the tray icon, the window and the notch, and keeps the second program, Monday Core, running: if Core crashes, the app starts it again. Core is a small server that only answers its own computer. It refuses other devices and web pages.<br/><br/>A request goes first to Jev, a model that turns it into a clear decision, and to Monday's own rules. Each step of the resulting plan then gets a ruling from plain code, never from a model: SAFE runs, ASK waits for you, BLOCK never runs, and high-risk steps always ask. A step that may run is done by Monday itself or handed to a helper, checked, written down as a receipt and announced on one live stream, which the window follows and catches up on if it was disconnected.",
      },
    },
    {
      type: "list",
      props: {
        title: "What works today",
        size: "lg",
        columns: 2,
        items: [
          "<strong>Computer control</strong>Opens, types into and closes the programs on the PC through Windows' own accessibility tools, keystrokes and text recognition, checking each step. In testing, text typed into Notepad was saved exactly, and a request to play a YouTube video started playback in 7.3 seconds.",
          "<strong>Its own browser</strong>Monday drives its own copy of Chrome, which you can take over, hand back or stop at any time. Web research comes back with dated sources: seven of them in 12.8 seconds in the recorded run.",
          "<strong>Free models first</strong>Free cloud models through Ollama are tried first, then models on the PC itself. In a test with the network cut, a small local model still answered in 0.9 seconds.",
          "<strong>Approvals and receipts</strong>Every step gets a SAFE, ASK or BLOCK ruling from code, never from a model. Anything with a real effect writes a receipt, and success is reported only when a receipt or a program's own result proves it.",
          "<strong>Coding agents, supervised</strong>The notch follows Claude Code and Codex while they work, with their plan, their changes and their tests, and answers Claude Code's permission questions with Allow or Deny. A coding task handed to Codex was checked end to end, including Monday catching a change Codex did not report.",
          "<strong>Office documents</strong>Builds Word, PowerPoint and Excel files and reads them back to check them. An eight-page report with four credited photos took 36 seconds.",
        ],
      },
    },
    {
      type: "text",
      props: {
        title: "Drop a file on the notch",
        text: "Drag a file from the desktop up to the notch and it opens into a drop zone, which turns green under the file. Monday copies the file in, with its pet riding the progress bar, then offers what it can do with that kind of file. A PDF, a text file or an Office document gets Summarize, Ask about it, Pull out the facts, Send by email, Open and Continue in chat; code gets Review the code and Explain it; a picture gets What's in it?. The answer comes back inside the notch, so no other window opens.<br/><br/>A dropped file is only ever read. Open hands it to its usual Windows app, and is never offered for a program or a script.",
      },
    },
    {
      type: "media",
      props: {
        type: "video",
        src: dropVideo,
        poster: dropPoster,
        mobileSrc: dropVertical,
        mobilePoster: dropVerticalPoster,
        captioned: true,
        alt: "A captioned clip: Monday's notch at the top of a Windows desktop; a file called project-brief.pdf is dragged up into its drop zone, which turns green, is copied in with the pet riding the progress bar, and Summarize is picked from six actions; the summary streams into the notch",
        caption: "Drop a file, get a summary",
      },
    },
    {
      type: "media",
      props: {
        type: "image",
        src: workspace,
        alt: "Monday's window on its Home page: push-to-talk settings and a history of Notepad tasks marked Verified",
        caption: "Home: each task marked Verified once checked",
        focus: 30,
      },
    },
    {
      type: "media",
      props: {
        type: "image",
        src: limitsAgent,
        alt: "Left, the AI limits page with live readings for Codex, OpenRouter and Ollama and No usage source where there is no number; right, a Claude Code session followed from the notch, with its live changes",
        caption: "Live AI limits, and a coding agent watched step by step",
        focus: 10,
      },
    },
    {
      type: "list",
      props: {
        title: "Engineering notes",
        size: "lg",
        columns: 2,
        items: [
          "<strong>Speed by measurement</strong>Three hundred traced requests showed that Monday's own code takes about 30 milliseconds; the waiting happens while models think. Fixed, known paths now run before any model, so playing a YouTube video takes 7.3 seconds instead of about 175.",
          "<strong>Agents cannot approve themselves</strong>The open-ended agent could once click Monday's own Approve button. It is now refused any action aimed at Monday's windows, or at anything it cannot identify.",
          "<strong>No false success</strong>A shutdown the agent had refused was once reported as done. Power actions now go through fixed Windows calls that always ask, and an agent that could not finish is recorded as Failed.",
          "<strong>A wake word without a keyword engine</strong>At first, saying the bare name woke 0 of 3,844 listening sessions. A second listening pass tuned to the name, with no deaf gap after each phrase, brought wake-up to between 0.6 and 1.7 seconds on test voices.",
          "<strong>An honest start</strong>Core used to come up 50 to 90 seconds after the window. It now starts in about 2 seconds, requests wait for it instead of failing, and the pet keeps its eyes shut until Core says it is ready.",
        ],
      },
    },
    {
      type: "media",
      props: {
        type: "image",
        src: looks,
        alt: "The notch's three looks: Classic and Floating island open, the closed bars of all three, and an update notice in the notch",
        caption: "The notch in its three looks, open and closed",
        focus: 20,
      },
    },
    {
      type: "text",
      props: {
        title: "Stack",
        text: "Python 3.14 throughout. The core is built on FastAPI with a SQLite database; the window and the notch on PySide6 (Qt 6); Office, text recognition and media control on Windows' own interfaces; and Jev on TypeSafe. Ollama, Hermes Agent and the coding agents run as separate programs. The installer is built with WiX. Instead of a test framework, more than fifty built-in self-checks and about a hundred live checks run against a running core.",
      },
    },
    {
      type: "text",
      props: {
        title: "Download and run",
        text: "The download is Monday 0.4.1, a 117 MB installer for Windows, from its GitHub releases page. It adds Start menu and desktop shortcuts, upgrades an older version in place and refuses to downgrade. It brings its own Python, so nothing else has to be installed first. Voice typing, meeting notes, a natural voice and the camera are larger parts that Monday fetches when you ask for them.<br/><br/>The package carries no history or personal data, and the AI features need at least one AI provider set up on the PC, such as Ollama. Hermes Agent, the driver that lets an AI work through any screen, and the coding agents are installed separately. The installer is not code-signed yet, so SmartScreen warns about an unknown publisher: choose More info, then Run anyway. For this version I checked the package's contents and ran it with nothing but Windows' own files and its own; it has not yet been installed on a second PC.<br/><br/>The source code is public on GitHub: the desktop app under the MIT licence, and the phone companion.<br/><br/>The phone app is Monday Companion 0.4.0 for Android 10 or newer, an 18 MB APK (monday-companion-0.4.0.apk). It is a remote for Monday on your PC, not an assistant of its own, and it needs Monday 0.4.0 or newer on the PC. Install the app (Android asks you to allow installs from your browser), then pair it in Monday's Settings → Phone, by scanning the picture there or typing its 12-digit code. From the phone you can send Monday tasks, watch and use the PC's screen, write on it with the phone's keyboard, and download the PC's files. Its later versions come from your own PC: Settings → Files and updates → Check the PC.",
      },
    },
  ],
} satisfies ProjectContent;
