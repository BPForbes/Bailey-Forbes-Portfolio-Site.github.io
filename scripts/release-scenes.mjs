/**
 * What the release job photographs for each project after a release is live.
 *
 * A scene opens one public page of the project, runs a few steps and saves one
 * picture of it (scripts/lib/release-capture.mjs). The picture from the previous
 * release of the same scene is the "before", so each release only adds its
 * "after". Scenes live here, in the portfolio, so no project repository has to
 * change; the selectors below are the projects' own (checked against their
 * public pages), and a scene whose step fails simply yields no picture.
 *
 * Fields
 * ------
 * url       The page to open. Only the projects' public GitHub Pages builds.
 * alt       What the picture shows, in general terms. It describes the scene,
 *           never a result, so it stays true for every release.
 * viewport  Browser size. Pictures are taken at this size and shown at 560 px in
 *           an email, so 1200 wide is roughly 2x.
 * steps     Run in order. `wait` (a selector, enabled unless `state` says
 *           otherwise), `fill`, `click`, `press` (a key), `pause` (ms), and
 *           `frames` (count and intervalMs: frames for an animated GIF).
 * target    Optional selector to crop the picture to. Default: the viewport.
 * timeoutMs The whole scene's time limit.
 *
 * Homework Central has no public build to open, and EMR has no repository, so
 * neither has a scene: their release articles carry text and links only.
 */

/** @typedef {import("./lib/release-capture.mjs").Scene} Scene */

/** @type {Readonly<Record<string, Scene>>} */
export const RELEASE_SCENES = Object.freeze({
  flinstone: {
    url: "https://bpforbes.github.io/Bailey-Forbes-Flinstone/",
    alt: "The Flinstone Kernel lab terminal after the shell's version command runs.",
    viewport: { width: 1200, height: 800 },
    steps: [
      // The lab enables its command box once the guest has booted.
      { action: "wait", selector: "#guest-cmd", timeoutMs: 120000 },
      { action: "fill", selector: "#guest-cmd", value: "version" },
      { action: "click", selector: "#guest-cmd-run" },
      { action: "frames", count: 12, intervalMs: 250 },
      { action: "pause", ms: 1500 },
    ],
    target: "#screen",
    timeoutMs: 180000,
  },
  keyquorum: {
    url: "https://bpforbes.github.io/KeyQuorum/",
    alt: "The KeyQuorum Lab as it opens in the browser.",
    viewport: { width: 1200, height: 800 },
    steps: [{ action: "pause", ms: 6000 }],
    timeoutMs: 90000,
  },
  qpu: {
    url: "https://bpforbes.github.io/BPForbes.QPU.github.io/?embed=1",
    alt: "The QPU workbench as it opens in the browser.",
    viewport: { width: 1200, height: 800 },
    steps: [{ action: "pause", ms: 6000 }],
    timeoutMs: 90000,
  },
});
