function nameFor(box) {
  const bar = box.closest(".transcript")?.querySelector(".transcript-bar")?.textContent;
  if (bar) {
    const [first = ""] = (box.textContent ?? "").trim().split("\n");
    return `Terminal output: ${first.replace(/^[$#] | *\\$/g, "")} (${bar.trim()})`;
  }
  const caption = box.closest("figure")?.querySelector("figcaption")?.textContent;
  return caption ? `Diagram: ${caption.trim().replace(/\s+/g, " ")}` : "Diagram";
}
function mountScrollers() {
  const boxes = document.querySelectorAll(".transcript pre, .diagram-scroll");
  if (boxes.length === 0 || !("ResizeObserver" in window)) return;
  const watch = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (target.scrollWidth > target.clientWidth + 1) {
        target.setAttribute("tabindex", "0");
        target.setAttribute("role", "region");
        target.setAttribute("aria-label", nameFor(target));
      } else {
        for (const name of ["tabindex", "role", "aria-label"]) target.removeAttribute(name);
      }
    }
  });
  boxes.forEach((box) => watch.observe(box));
}
export {
  mountScrollers
};
