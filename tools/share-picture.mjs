// images/share.jpg: the picture that goes with a link to this site in a message or a
// feed (tools/page-shell.mjs names it). It is the opening of the home page without its
// header and buttons, so make it again when the name, the line or the photo changes.
//   node tools/share-picture.mjs [http://localhost:4173]     needs a server
// CHROMIUM=/path/to/chromium uses a browser other than Playwright's own.
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { SHARE_PICTURE } from "./page-shell.mjs";

const { width, height, src } = SHARE_PICTURE;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const page = await browser.newPage({ viewport: { width, height }, colorScheme: "light", reducedMotion: "reduce" });
await page.goto(new URL("/home/", process.argv[2] ?? "http://localhost:4173").href);
// Larger than on the page: most people see this no wider than a phone.
await page.addStyleTag({ content: `
  .site-header, .opening-role, .opening .hero-actions, .opening ~ * { display: none !important; }
  .opening-grid, .opening-portrait, .opening-portrait img { block-size: ${height}px !important; min-block-size: 0 !important; max-block-size: none !important; }
  .opening h1 { font-size: 92px !important; }
  .opening-line { font-size: 42px !important; }` });
await page.evaluate(() => Promise.all([document.fonts.ready, document.querySelector(".opening img")?.decode()]));
const path = fileURLToPath(new URL(`..${src}`, import.meta.url));
await page.screenshot({ path, type: "jpeg", quality: 84 });
await browser.close();
console.log(`${src}: ${width} × ${height}`);
