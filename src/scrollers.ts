/**
 * Boxes that scroll sideways on a narrow screen: terminal output and the wide
 * diagrams. A keyboard can only scroll what it can reach, so each one gets a
 * tab stop and a name, but only while it has something to scroll.
 */
function nameFor(box: Element): string {
  const bar = box.closest(".transcript")?.querySelector(".transcript-bar")?.textContent;
  if (bar) {
    // Two boxes can come from the same source, so the first line says which this is.
    const [first = ""] = (box.textContent ?? "").trim().split("\n");
    return `Terminal output: ${first.replace(/^[$#] | *\\$/g, "")} (${bar.trim()})`;
  }
  const caption = box.closest("figure")?.querySelector("figcaption")?.textContent;
  return caption ? `Diagram: ${caption.trim().replace(/\s+/g, " ")}` : "Diagram";
}

export function mountScrollers(): void {
  const boxes = document.querySelectorAll<HTMLElement>(".transcript pre, .diagram-scroll");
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
