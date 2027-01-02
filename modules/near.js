function whenNear(place, margin, start) {
  if (!("IntersectionObserver" in globalThis)) {
    start();
    return;
  }
  const watch = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watch.disconnect();
      start();
    },
    { rootMargin: margin }
  );
  watch.observe(place);
}
export {
  whenNear
};
