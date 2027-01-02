const CHOSEN = 'input[type="radio"][aria-controls]:checked';
const RESTS_MS = 150;
function keepOpen() {
  let later = 0;
  const keep = () => {
    window.clearTimeout(later);
    later = window.setTimeout(() => {
      const chosen = Array.from(document.querySelectorAll(CHOSEN));
      const open = chosen.filter((radio) => !radio.defaultChecked).map((radio) => radio.id);
      window.history.replaceState({ ...window.history.state, open }, "");
    }, RESTS_MS);
  };
  document.addEventListener("change", keep);
  window.addEventListener("hashchange", keep);
}
function reopen() {
  const open = window.history.state?.open;
  if (!Array.isArray(open)) return false;
  for (const id of open) {
    const radio = document.getElementById(String(id));
    if (radio instanceof HTMLInputElement) radio.checked = true;
  }
  return true;
}
export {
  keepOpen,
  reopen
};
