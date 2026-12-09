/**
 * The ids a newsletter request may name besides projects: site topics and experience
 * roles, with the words the emails use for them. The Worker has no build step, so
 * TOPIC_LABELS is a copy of src/topics.ts; tests/topics-parity.test.mjs keeps it equal.
 * Project names are not repeated here: PROJECTS lives in email/update.mjs.
 */
export { PROJECTS } from './email/update.mjs';

/** Topic id to label, in the site's display order. */
export const TOPIC_LABELS = {
  c: 'C',
  assembly: 'Assembly',
  rust: 'Rust',
  typescript: 'TypeScript',
  csharp: 'C#',
  kotlin: 'Kotlin',
  java: 'Java',
  react: 'React',
  postgresql: 'PostgreSQL',
  sqlite: 'SQLite',
  firebase: 'Firebase',
  docker: 'Docker',
  webassembly: 'WebAssembly',
  cloudflare: 'Cloudflare',
  systems: 'Systems programming',
  networking: 'Networking',
  security: 'Security',
  sysadmin: 'System administration',
  'ci-cd': 'CI/CD',
  'machine-learning': 'Machine learning',
  compilers: 'Compilers',
  quantum: 'Quantum computing',
};

/** Role id (the experience article's id on the home page) to that article's h3 heading, word for word. */
export const ROLE_LABELS = {
  'role-homework-central-migration': 'Developer and project lead',
  'role-baker-hill-intern': 'Software engineer intern',
  'role-emr-client-project': 'Software engineer, client-sponsored project',
  'role-iu-homework-central-tutor': 'STEM tutor',
};

const knows = (map, id) => (map instanceof Map ? map.has(id) : Object.hasOwn(map, id));
const idsOf = (map) => (map instanceof Map ? [...map.keys()] : Object.keys(map));

/**
 * The ids a request names, checked against `map` (an object or a Map): every one must be
 * a string the map has as its own key, and the list is no longer than the map. The result is without repeats and in the map's
 * order. Anything else, an empty list included, is `null`.
 */
export function chosenIds(value, map) {
  if (!Array.isArray(value) || value.length === 0 || value.length > idsOf(map).length) return null;
  if (value.some((id) => typeof id !== 'string' || !knows(map, id))) return null;
  const wanted = new Set(value);
  return idsOf(map).filter((id) => wanted.has(id));
}
