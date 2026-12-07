/**
 * Take a release's pictures: run one scene (scripts/release-scenes.mjs) in a
 * browser and save a PNG, plus an animated GIF when the scene asks for frames
 * and ffmpeg is there to assemble them.
 *
 * The browser comes in as an argument (Playwright's `chromium.launch()`), so this
 * module imports nothing that needs a browser and its tests use a stand-in.
 * Nothing here throws for a scene that misbehaves: a failed step, a timeout or a
 * missing element returns `{ ok: false, reason }`, and the release article goes
 * out without pictures.
 */

import { execFile } from "node:child_process";
import { readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * @typedef {object} Step
 * @property {"wait"|"fill"|"click"|"press"|"pause"|"frames"} action
 * @property {string} [selector]
 * @property {"enabled"|"visible"} [state]
 * @property {string} [value]
 * @property {string} [key]
 * @property {number} [ms]
 * @property {number} [count]
 * @property {number} [intervalMs]
 * @property {number} [timeoutMs]
 *
 * @typedef {object} Scene
 * @property {string} url
 * @property {string} alt
 * @property {{ width: number, height: number }} [viewport]
 * @property {Step[]} [steps]
 * @property {string} [target]
 * @property {number} [timeoutMs]
 *
 * @typedef {object} Picture
 * @property {string} file     File name inside the release folder.
 * @property {number} width
 * @property {number} height
 * @property {number} bytes
 *
 * @typedef {{ ok: true, still: Picture, gif?: Picture } | { ok: false, reason: string }} Capture
 */

/** Hosts a scene may open: the projects' own public builds. */
export const SCENE_ORIGINS = Object.freeze(["https://bpforbes.github.io/"]);

/** Largest GIF kept: Litmus advises keeping email GIFs under 1 MB. */
export const MAX_GIF_BYTES = 1024 * 1024;

const DEFAULT_VIEWPORT = Object.freeze({ width: 1200, height: 800 });
const DEFAULT_TIMEOUT_MS = 90000;
const STEP_TIMEOUT_MS = 30000;
const MAX_FRAMES = 40;

/** Width and height from a PNG's header, or undefined if it is not a PNG. @param {Uint8Array} bytes */
export function pngSize(bytes) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || signature.some((value, index) => bytes[index] !== value)) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Width and height from a GIF's header. @param {Uint8Array} bytes */
export function gifSize(bytes) {
  const head = String.fromCharCode(...bytes.subarray(0, 6));
  if (bytes.length < 10 || (head !== "GIF87a" && head !== "GIF89a")) return undefined;
  return { width: bytes[6] | (bytes[7] << 8), height: bytes[8] | (bytes[9] << 8) };
}

/** A scene's shape, checked before a browser opens. @param {any} scene */
export function validScene(scene) {
  if (!scene || typeof scene !== "object") return false;
  if (typeof scene.url !== "string" || !SCENE_ORIGINS.some((origin) => scene.url.startsWith(origin))) return false;
  if (typeof scene.alt !== "string" || !scene.alt.trim() || scene.alt.length > 200) return false;
  const steps = scene.steps ?? [];
  if (!Array.isArray(steps)) return false;
  return steps.every((step) => {
    switch (step?.action) {
      case "wait":
      case "click":
        return typeof step.selector === "string" && step.selector.length > 0;
      case "fill":
        return typeof step.selector === "string" && typeof step.value === "string";
      case "press":
        return typeof step.key === "string" && step.key.length > 0;
      case "pause":
        return Number.isInteger(step.ms) && step.ms >= 0 && step.ms <= 60000;
      case "frames":
        return Number.isInteger(step.count) && step.count > 1 && step.count <= MAX_FRAMES
          && Number.isInteger(step.intervalMs) && step.intervalMs >= 50 && step.intervalMs <= 2000;
      default:
        return false;
    }
  });
}

/** Run one command; resolves with whether it exited 0. @type {(file: string, args: string[]) => Promise<boolean>} */
export const runCommand = (file, args) =>
  new Promise((resolve) => {
    execFile(file, args, { timeout: 60000 }, (error) => resolve(!error));
  });

/**
 * Assemble numbered PNG frames into a looping GIF at about email width, with
 * ffmpeg's palette filters. Returns false when ffmpeg is missing or fails.
 *
 * @param {string} pattern  e.g. "/tmp/x/frame-%02d.png"
 * @param {number} intervalMs
 * @param {string} out
 * @param {(file: string, args: string[]) => Promise<boolean>} [run]
 */
export function framesToGif(pattern, intervalMs, out, run = runCommand) {
  // An exact rational rate, so each frame keeps its interval (2000 ms is 1000/2000 fps,
  // not a rounded 1 fps).
  return run("ffmpeg", [
    "-y", "-loglevel", "error",
    "-framerate", `1000/${intervalMs}`,
    "-i", pattern,
    "-vf", "scale=600:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer",
    "-loop", "0",
    out,
  ]);
}

/**
 * Run `scene` and save `after.png` (and `after.gif`) into `dir`.
 *
 * @param {object} options
 * @param {{ newContext: (options: object) => Promise<any> }} options.browser
 * @param {Scene} options.scene
 * @param {string} options.dir        The release folder; it must exist.
 * @param {string} [options.scratch]  Where GIF frames go; defaults to `dir`.
 * @param {(file: string, args: string[]) => Promise<boolean>} [options.run]
 * @returns {Promise<Capture>}
 */
export async function captureScene({ browser, scene, dir, scratch = dir, run = runCommand }) {
  if (!validScene(scene)) return { ok: false, reason: "invalid scene" };
  const viewport = scene.viewport ?? DEFAULT_VIEWPORT;
  const limit = scene.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  /** @type {string[]} */
  const frames = [];
  let frameInterval = 0;
  let context;
  // Set once the capture has ended (finished, failed or timed out). Work still running
  // after that closes what it opens and writes no more frames.
  let abandoned = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  const shoot = async (page) => {
    if (!scene.target) return page.screenshot({ type: "png" });
    const element = await page.waitForSelector(scene.target, { state: "visible", timeout: STEP_TIMEOUT_MS });
    return element.screenshot({ type: "png" });
  };

  const work = async () => {
    const created = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: "no-preference" });
    if (abandoned) {
      await created.close().catch(() => {});
      throw new Error("timed out");
    }
    context = created;
    const page = await context.newPage();
    await page.goto(scene.url, { waitUntil: "load", timeout: limit });
    for (const step of scene.steps ?? []) {
      const timeout = step.timeoutMs ?? STEP_TIMEOUT_MS;
      if (step.action === "wait") {
        await page.waitForSelector(step.state === "visible" ? step.selector : `${step.selector}:enabled`, { state: "visible", timeout });
      } else if (step.action === "fill") {
        await page.fill(step.selector, step.value, { timeout });
      } else if (step.action === "click") {
        await page.click(step.selector, { timeout });
      } else if (step.action === "press") {
        await page.keyboard.press(step.key);
      } else if (step.action === "pause") {
        await page.waitForTimeout(step.ms);
      } else if (step.action === "frames") {
        frameInterval = step.intervalMs;
        for (let index = 0; index < step.count; index += 1) {
          const path = join(scratch, `frame-${String(frames.length).padStart(2, "0")}.png`);
          const shot = await shoot(page);
          if (abandoned) throw new Error("timed out");
          writeFileSync(path, shot);
          frames.push(path);
          await page.waitForTimeout(step.intervalMs);
        }
      }
    }
    return shoot(page);
  };

  try {
    const pending = work();
    // After a timeout the work may still reject; that is expected, not unhandled.
    pending.catch(() => {});
    const bytes = await Promise.race([
      pending,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timed out")), limit); }),
    ]);
    const png = new Uint8Array(bytes);
    const size = pngSize(png);
    if (!size) return { ok: false, reason: "not a PNG" };
    writeFileSync(join(dir, "after.png"), png);
    /** @type {Capture} */
    const result = { ok: true, still: { file: "after.png", ...size, bytes: png.length } };
    if (frames.length > 1) {
      const out = join(dir, "after.gif");
      if (await framesToGif(join(scratch, "frame-%02d.png"), frameInterval, out, run)) {
        try {
          const gif = new Uint8Array(readFileSync(out));
          const gifDims = gifSize(gif);
          if (gifDims && statSync(out).size <= MAX_GIF_BYTES) {
            result.gif = { file: "after.gif", ...gifDims, bytes: gif.length };
          } else {
            rmSync(out, { force: true });
          }
        } catch {
          rmSync(out, { force: true });
        }
      }
    }
    return result;
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message.split("\n")[0].slice(0, 200) : "failed" };
  } finally {
    abandoned = true;
    clearTimeout(timer);
    for (const path of frames) rmSync(path, { force: true });
    await context?.close().catch(() => {});
  }
}
