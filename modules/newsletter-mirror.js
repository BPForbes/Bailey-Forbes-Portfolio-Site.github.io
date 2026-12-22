import { TOPICS, matchesSelection } from "./topics.js";
function canonicalTopics(ids) {
  const wanted = new Set(ids);
  return TOPICS.filter((topic) => wanted.has(topic.id)).map((topic) => topic.id);
}
function mirrorReset(filter) {
  return { selected: canonicalTopics(filter), edited: false };
}
function mirrorOnFilter(m, filter) {
  return m.edited ? m : mirrorReset(filter);
}
function mirrorOnEdit(m, id, on) {
  const next = new Set(m.selected);
  if (on) next.add(id);
  else next.delete(id);
  return { selected: canonicalTopics(next), edited: true };
}
function mirrorMatches(m, filter) {
  const wanted = canonicalTopics(filter);
  return wanted.length === m.selected.length && wanted.every((id, index) => m.selected[index] === id);
}
function matchingIds(items, selected) {
  if (selected.length === 0) return void 0;
  const chosen = new Set(selected);
  return items.filter((item) => matchesSelection(item.topics, chosen)).map((item) => item.id);
}
export {
  canonicalTopics,
  matchingIds,
  mirrorMatches,
  mirrorOnEdit,
  mirrorOnFilter,
  mirrorReset
};
