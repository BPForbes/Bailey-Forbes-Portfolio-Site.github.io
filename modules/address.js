function partInAddress() {
  try {
    return document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
  } catch {
    return null;
  }
}
function goTo(part, behavior) {
  let top = -(parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
  top -= parseFloat(getComputedStyle(part).scrollMarginTop) || 0;
  for (let el = part; el instanceof HTMLElement; el = el.offsetParent) {
    top += el.offsetTop + (el === part ? 0 : el.clientTop);
  }
  window.scrollTo({ top, behavior });
}
function holdPart() {
  const part = partInAddress();
  const at = part?.getBoundingClientRect().top ?? -1;
  if (!part || part.checkVisibility?.() === false || at < 0 || at > window.innerHeight) return () => {
  };
  return () => window.scrollBy({ top: part.getBoundingClientRect().top - at, behavior: "instant" });
}
export {
  goTo,
  holdPart,
  partInAddress
};
