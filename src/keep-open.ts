/**
 * Back and reload find a page as it was left: which project, stop and form
 * were open is kept with the page's own place in the browser's history.
 *
 * A browser puts radio buttons back by itself, but late: the page has been on
 * the screen by then, and script has measured it. So the buttons say
 * `autocomplete="off"`, and this does it before the first paint, in time for the
 * name of a project to return to the panel it came from (src/page-motion.ts).
 */

const CHOSEN = 'input[type="radio"][aria-controls]:checked';
/** A held arrow key runs through the buttons, and a browser allows only so many writes. */
const RESTS_MS = 150;

/** Remember every choice from now on. */
export function keepOpen(): void {
  let later = 0;
  const keep = (): void => {
    window.clearTimeout(later);
    later = window.setTimeout(() => {
      const chosen = Array.from(document.querySelectorAll<HTMLInputElement>(CHOSEN));
      const open = chosen.filter((radio) => !radio.defaultChecked).map((radio) => radio.id);
      window.history.replaceState({ ...window.history.state, open }, "");
    }, RESTS_MS);
  };
  document.addEventListener("change", keep);
  // A link to a part of the page is a new place in the history, with the same page on it.
  window.addEventListener("hashchange", keep);
}

/** Open what was open. Returns false on a first visit, when there is nothing to go by. */
export function reopen(): boolean {
  const open: unknown = window.history.state?.open;
  if (!Array.isArray(open)) return false;
  for (const id of open) {
    const radio = document.getElementById(String(id));
    if (radio instanceof HTMLInputElement) radio.checked = true;
  }
  return true;
}
