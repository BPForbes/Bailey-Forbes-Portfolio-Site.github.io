/**
 * Old page addresses that need a second file.
 *
 * GitHub Pages serves /timeline/ from timeline/index.html and /timeline.html from
 * a file at the root, and links to both are out there. The page is written once,
 * in timeline/index.html, and the build copies it to the root. The copy is
 * gitignored, like js/, and both deploys run the build before they publish.
 */
import { copyFileSync } from "node:fs";
import { resolve } from "node:path";

/** Source page to the old address it also answers at, relative to the site root. */
export const LEGACY_COPIES = Object.freeze({ "timeline/index.html": "timeline.html" });

/** @param {string} root  Folder holding the source pages. @param {string} [out]  Folder to write to. */
export function copyLegacyRedirects(root, out = root) {
  for (const [source, target] of Object.entries(LEGACY_COPIES)) {
    copyFileSync(resolve(root, source), resolve(out, target));
  }
}
