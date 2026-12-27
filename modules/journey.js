function projectAt(url) {
  return /^\/projects\/([a-z0-9-]+)\/(?:index\.html)?$/.exec(new URL(url).pathname)?.[1];
}
function projectBetween({ from, to, steps }) {
  return steps < 0 ? projectAt(from) ?? projectAt(to) : projectAt(to) ?? projectAt(from);
}
function isPlace(url) {
  return /^\/(?:home|projects(?:\/[a-z0-9-]+)?)\/(?:index\.html)?$/.test(new URL(url).pathname);
}
const depth = (url) => new URL(url).pathname.replace(/index\.html$/, "").split("/").filter(Boolean).length;
function wentBack({ from, to, steps, nextIsWhereYouWere }) {
  if (steps !== 0) return steps < 0;
  return nextIsWhereYouWere || depth(to) < depth(from);
}
export {
  isPlace,
  projectAt,
  projectBetween,
  wentBack
};
