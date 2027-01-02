/**
 * The materials the objects are made of: gradients, grain and screws that more
 * than one drawing uses. They go into the page once, because an SVG in a closed
 * panel cannot lend its gradients to one that is open.
 *
 * Light comes from the upper left on every object. These are the colours of
 * things, not of the page, so they are the same in the light and the dark.
 */
const DEFS = `
<linearGradient id="o-steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3f6fa"/><stop offset=".35" stop-color="#cdd5e1"/><stop offset=".7" stop-color="#9ca9bc"/><stop offset="1" stop-color="#6f7c93"/></linearGradient>
<linearGradient id="o-dark" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#56627a"/><stop offset=".5" stop-color="#333f56"/><stop offset="1" stop-color="#182236"/></linearGradient>
<linearGradient id="o-navy" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b62b4"/><stop offset=".3" stop-color="#1d4189"/><stop offset=".75" stop-color="#102b62"/><stop offset="1" stop-color="#081a40"/></linearGradient>
<linearGradient id="o-tube" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6f7c93"/><stop offset=".22" stop-color="#fbfcfe"/><stop offset=".5" stop-color="#c3ccda"/><stop offset=".8" stop-color="#7b88a0"/><stop offset="1" stop-color="#4d5a72"/></linearGradient>
<linearGradient id="o-edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".45" stop-color="#fff" stop-opacity=".1"/><stop offset=".6" stop-color="#0a1530" stop-opacity=".1"/><stop offset="1" stop-color="#0a1530" stop-opacity=".6"/></linearGradient>
<linearGradient id="o-round" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset=".14" stop-color="#fff" stop-opacity=".5"/><stop offset=".34" stop-color="#fff" stop-opacity=".06"/><stop offset=".7" stop-color="#000" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient>
<radialGradient id="o-dome" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fbfcfe"/><stop offset=".45" stop-color="#b7c2d2"/><stop offset="1" stop-color="#56637b"/></radialGradient>
<filter id="o-cast" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4" result="n"/><feColorMatrix in="n" values="0 0 0 0 .04  0 0 0 0 .08  0 0 0 0 .18  .55 0 0 0 -.17" result="g"/><feComposite in="g" in2="SourceAlpha" operator="in" result="gg"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gg"/></feMerge></filter>
<filter id="o-hollow" x="-.05" y="-.05" width="1.1" height="1.1"><feComponentTransfer in="SourceAlpha" result="inv"><feFuncA type="table" tableValues="1 0"/></feComponentTransfer><feGaussianBlur in="inv" stdDeviation="9"/><feOffset dx="7" dy="9"/><feComposite in2="SourceAlpha" operator="in" result="s"/><feColorMatrix in="s" values="0 0 0 0 .01  0 0 0 0 .03  0 0 0 0 .09  0 0 0 .85 0" result="c"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="c"/></feMerge></filter>
<symbol id="o-screw" viewBox="-12 -12 24 24"><circle r="11" fill="#1b2539" opacity=".55" cx=".8" cy="1.2"/><circle r="10.4" fill="url(#o-dome)"/><circle r="10.4" fill="none" stroke="#46536b" stroke-width=".7"/><path d="M0-5.4 1.7-2.9 4.7-2.7 3.4 0 4.7 2.7 1.7 2.9 0 5.4-1.7 2.9-4.7 2.7-3.4 0-4.7-2.7-1.7-2.9Z" fill="#182236"/></symbol>
<path id="o-arm" fill-rule="evenodd" d="M0-27C-24-27-42-21-64-18L-168-7.5-246-3Q-252-3-252 0T-246 3L-168 7.5-64 18C-42 21-24 27 0 27A27 27 0 0 0 0-27ZM-58-8.5-132-3Q-135 0-132 3L-58 8.5Q-50 0-58-8.5Z"/>`;

export function layMaterials(): void {
  if (document.getElementById("object-materials")) return;
  document.body.insertAdjacentHTML(
    "beforeend",
    `<svg id="object-materials" class="object-materials" aria-hidden="true" focusable="false"><defs>${DEFS}</defs></svg>`,
  );
}
