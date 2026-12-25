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
function projectChoice(items, topics, ticked) {
  const wanted = new Set(ticked);
  if (!topics.length && !wanted.size) return void 0;
  const matched = new Set(matchingIds(items, topics) ?? []);
  return items.filter((item) => matched.has(item.id) || wanted.has(item.id)).map((item) => item.id);
}
function restoredTicks(items, topics, subscribed, all) {
  if (all) return [];
  const matched = new Set(matchingIds(items, topics) ?? []);
  const wanted = new Set(subscribed);
  return items.filter((item) => wanted.has(item.id) && !matched.has(item.id)).map((item) => item.id);
}
export {
  canonicalTopics,
  matchingIds,
  mirrorMatches,
  mirrorOnEdit,
  mirrorOnFilter,
  mirrorReset,
  projectChoice,
  restoredTicks
};
