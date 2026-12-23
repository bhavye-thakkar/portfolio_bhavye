# Scroll test cases for the 3D model

Filmed at the screen's own rate (144 frames a second on a 144 Hz screen).
While you scroll: press **G** the moment something looks wrong, **F** when you are finished.

## What you do

| # | Test | How to do it | What must happen |
|---|------|--------------|------------------|
| 1 | Slow scroll down | Top of the page to Projects, slowly | He stands up, turns and dissolves in one smooth move |
| 2 | Slow scroll up | Projects back to the top, slowly | The same moves backwards, ending in his chair |
| 3 | Fast scroll | Top to bottom as fast as you can, then back up | No jump, no missing part, no empty screen |
| 4 | Stop and look | Stop in the middle of every change, wait a second | He stays where he is and stays whole |
| 5 | Back and forth | Small quick scrolls where one section turns into the next | No blink, no snap from one pose to another |
| 6 | Menu | Click About, Experience, Projects, Contact in the header | A quick ride there, the model right on arrival |
| 7 | Project and back | Open a project, then go back | Home comes back with the model in its place |
| 8 | CV | Open the CV on the desk, close it, scroll on | The CV opens at once, the model carries on |
| 9 | Wait, then scroll | Leave the page alone for 10 seconds, then scroll | A look to the side does not twist him while he stands up |

By hand only, a script cannot do these: change the window's size in the middle of a
section, and go to another tab and come back.

## When a test fails

| Rule | It fails when |
|------|---------------|
| on time | fewer than 90% of the frames arrive on time while scrolling |
| freeze | no new frame for more than 50 ms while scrolling |
| jump | his head or hips leave their path by more than 9 px in one frame |
| empty | part of the 3D stage is on screen without the 3D picture, or with an old one |
| blink | a part of the scene goes and comes back within a quarter of a second, without the page being scrolled back |
| apart | he and his desk in Experience move apart |
| gone | every part of him is hidden while he should be on stage |
| changed | at the same place on the page, at rest, his head is more than 25 px from where it was |
| picture | the still picture comes back over the live room |
| broken | a position is not a number |
| error | the page reports an error, or the 3D context is lost |

The limits are in `LIMIT` in [record.mjs](record.mjs).

## Running it

```
node tests/scroll/record.mjs 5300 https://bhavye.vercel.app
```

Then open `http://localhost:5300/` and scroll. It is the live site with the recorder
in it. `http://localhost:5300/?auto` scrolls all nine tests by itself, `?auto=3,5` only
those two, and `?replay=<folder name>` repeats the scroll of an earlier recording, which is
how to compare a fix with the version before it. The recording's folder is printed at the end; `record.mjs report <folder>`
says what failed and cuts pictures from the film for every G.
