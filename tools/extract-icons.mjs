// Pulls the icons this site uses out of the Font Awesome Free package into
// tools/icons.json. Run after adding a name to WANTED.
import { readFileSync, writeFileSync } from 'node:fs';

const WANTED = {
  // The menu, the Display control, closing a sheet.
  bars: 'solid', sliders: 'solid', sun: 'solid', moon: 'solid', xmark: 'solid',
  // The arrows of a deck, and of the timeline.
  'chevron-left': 'solid', 'chevron-right': 'solid', 'arrow-left': 'solid', 'arrow-right': 'solid',
  // The timeline, the release list and the lab window.
  expand: 'solid', compress: 'solid', tag: 'solid', 'code-branch': 'solid', 'arrow-up-right-from-square': 'solid',
  play: 'solid', pause: 'solid', 'rotate-right': 'solid', github: 'brands',
  'circle-check': 'solid', 'circle-exclamation': 'solid', 'circle-notch': 'solid',
};

const out = {};
for (const [name, kind] of Object.entries(WANTED)) {
  const svg = readFileSync(
    `node_modules/@fortawesome/fontawesome-free/svgs/${kind}/${name}.svg`, 'utf8');
  out[name] = {
    viewBox: svg.match(/viewBox="([^"]+)"/)[1],
    d: [...svg.matchAll(/<path[^>]*\bd="([^"]+)"/g)].map((m) => m[1]),
  };
}
writeFileSync('tools/icons.json', JSON.stringify(out));
console.log(`wrote ${Object.keys(out).length} icons`);
