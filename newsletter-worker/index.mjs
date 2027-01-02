/**
 * portfolio-newsletter: confirmed opt-in project updates for bailey-forbes.com,
 * with Resend holding the subscriber list.
 *
 *   POST /api/newsletter/subscribe    site form: email + Turnstile token
 *   GET  /newsletter/confirm?t=...    page with a button that confirms
 *   POST /newsletter/confirm          confirms (the button)
 *   POST /api/newsletter/preferences  read, change or delete a subscription (signed link)
 *   POST /api/newsletter/send         the metadata sync's migration events (bearer token)
 *   POST /api/newsletter/experience   changes to the Experience section, one broadcast (bearer token)
 *   POST /api/newsletter/email        one templated email to one address (bearer token)
 *   POST /api/newsletter/resend-events Resend's contact webhook (Svix signature)
 *
 * Subscribers are Resend contacts in one segment (NEWSLETTER_SEGMENT_ID). An
 * address is added only when its owner presses the button on the confirmation
 * page, so an unconfirmed address is stored nowhere, and then gets one short
 * welcome email. The confirmation link carries an HMAC-signed token
 * (NEWSLETTER_CONFIRM_KEY); a plain GET never changes anything, because mail
 * scanners follow links.
 *
 * Each portfolio project with releases has a Resend topic (NEWSLETTER_TOPICS), on by
 * default, so a subscriber gets every project unless they narrowed it with the site's
 * newsletter topics when they signed up or later on the preferences page. A release goes out
 * as one broadcast per project, scoped to that project's topic.
 *
 * Updates go out as Resend broadcasts to that segment. Resend replaces
 * {{{RESEND_UNSUBSCRIBE_URL}}} with each reader's own link and runs the
 * unsubscribe page. When a contact becomes unsubscribed, Resend calls the
 * webhook route (signed with RESEND_WEBHOOK_SECRET) and the Worker deletes that
 * contact, so an unsubscribed address is not kept. Signing up again goes through
 * the confirmation email like a new address. Each broadcast is
 * named after the events it announces, and the send route reads the existing
 * broadcasts first, so no event is announced twice.
 *
 * Email content lives in templates.mjs. With NEWSLETTER_RESEND_TEMPLATES set to
 * "on", single emails are sent with the copies published to Resend (by alias),
 * so they can be edited in Resend's dashboard; a template Resend does not have
 * falls back to the local copy. Broadcasts always use the local copy.
 *
 * The public route only ever sends the confirmation template to the address
 * typed in the form. Sending another template to an arbitrary address needs the
 * bearer token, so the Worker cannot be used to mail strangers.
 */

import { escapeHtml } from './email/escape.mjs';
import { experienceBody } from './email/experience.mjs';
import { fileBody, validFile } from './email/file.mjs';
import { ROLE_LABELS, TOPIC_LABELS, chosenIds } from './topics.mjs';
import { ALL_PROJECTS_UPDATES, CHOICE_RAW_HTML, PROJECTS, TEMPLATES, choiceLists, choiceRows, choiceVariables, UPDATE_RAW_HTML, projectInfo, projectList, render, requiredKeys, updateVariables } from './templates.mjs';

const origins = new Set(['https://bailey-forbes.com', 'https://www.bailey-forbes.com']);
const hostnames = new Set(['bailey-forbes.com', 'www.bailey-forbes.com']);
/**
 * The page renders one Turnstile widget for both email forms (src/turnstile.ts), with
 * the contact form's action, so the contact Worker needs no change. Tokens are still
 * single-use: each sign-up spends its own.
 */
const TURNSTILE_ACTION = 'contact';
const linkPrefixes = ['https://github.com/BPForbes/', 'https://bailey-forbes.com/'];
const eventId = /^[A-Za-z0-9:._#/-]{1,200}$/;
const tokenShape = /^[A-Za-z0-9_-]{10,2048}\.[A-Za-z0-9_-]{20,128}$/;
const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const segmentShape = /^[A-Za-z0-9-]{1,100}$/;
const RESEND = 'https://api.resend.com';
const CONFIRM_TTL_SECONDS = 48 * 3600;
/** Sign-ups for one address within this window send one confirmation email (Resend idempotency). */
const RESEND_COOLDOWN_SECONDS = 10 * 60;
const MAX_EVENTS = 20;
/** A send request holds at most one newsletter file (its HTML and its text), JSON-escaped. */
const SEND_MAX_BYTES = 524288;
/** Kinds the sync sends (scripts/lib/newsletter.mjs); anything else shows no label. */
const EVENT_KINDS = new Set(['promotion', 'major', 'marked']);
const versionText = /^[0-9A-Za-z.+-]{1,40}$/;
/** An event's `source` is its project's repository, from scripts/project-sources.mjs. */
const SOURCE_PREFIX = 'https://github.com/BPForbes/';
// A release article and its pictures, written by scripts/release-pages.mjs on the site itself.
const articleUrl = /^https:\/\/bailey-forbes\.com\/projects\/[a-z0-9-]{1,40}\/releases\/[A-Za-z0-9][A-Za-z0-9.-]{0,63}\/$/;
const pictureUrl = /^https:\/\/bailey-forbes\.com\/projects\/[a-z0-9-]{1,40}\/releases\/[A-Za-z0-9][A-Za-z0-9.-]{0,63}\/after\.(png|gif)$/;
const pictureSide = (value) => Number.isInteger(value) && value >= 1 && value <= 4000;

/** An event's picture, checked: undefined when absent, null when present but wrong. */
function validImage(raw) {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object') return null;
  const alt = plain(raw.alt, 200);
  const still = raw.still === undefined ? undefined : raw.still;
  if (typeof raw.src !== 'string' || !pictureUrl.test(raw.src) || !alt || !pictureSide(raw.width) || !pictureSide(raw.height)) return null;
  if (still !== undefined && (typeof still !== 'string' || !pictureUrl.test(still) || !still.endsWith('.png'))) return null;
  return { src: raw.src, ...(still ? { still } : {}), alt, width: raw.width, height: raw.height };
}
/** Broadcast names start with this, then one short hash per announced event. */
export const BROADCAST_PREFIX = 'Project update';
/** Experience broadcasts are named with this, then one short hash per event. */
export const EXPERIENCE_PREFIX = 'Experience update';
/** An experience event links into the home page only: the section it reports on. */
const EXPERIENCE_LINK = 'https://bailey-forbes.com/home/';
const EXPERIENCE_KINDS = new Set(['role-added', 'role-updated', 'figures']);
const roleIdShape = /^role-[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_EXPERIENCE_EVENTS = 50;
const MAX_BULLETS = 12;
const MAX_FIGURES = 30;
const EXPERIENCE_NOTE_MAX = 300;
/** Pages of 100 broadcasts read before sending; the newest come first. */
const MAX_BROADCAST_PAGES = 5;
/** Webhook deliveries older or newer than this are refused (replay window). */
const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;
const contactIdShape = /^[A-Za-z0-9-]{1,100}$/;
const topicIdShape = /^[A-Za-z0-9-]{1,100}$/;
/** Where the site's newsletter form lives; the welcome email's preferences link opens it. */
const SITE_FORM = 'https://bailey-forbes.com/home/#newsletter-form';
/** A preferences link (welcome email) works this long. */
const MANAGE_TTL_SECONDS = 30 * 24 * 3600;
const DAY_SECONDS = 24 * 3600;

/**
 * Key to Resend topic id for the `keys` that NEWSLETTER_TOPICS (an object in
 * wrangler.jsonc, or the same as JSON text) lists with a well-formed id, in the order
 * of `keys`. The one place that file is read.
 */
export function topicsFor(env, keys) {
  let raw = env.NEWSLETTER_TOPICS;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { raw = undefined; }
  }
  const map = new Map();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return map;
  for (const key of keys) {
    const id = Object.hasOwn(raw, key) ? raw[key] : undefined;
    if (typeof id === 'string' && topicIdShape.test(id)) map.set(key, id);
  }
  return map;
}

/**
 * Project id to Resend topic id: only projects templates.mjs knows, in its order. Empty
 * when unset: the Worker then answers 503 to sign-ups and sends.
 */
export const topicMap = (env) => topicsFor(env, Object.keys(PROJECTS));

/**
 * Projects added after people had subscribed. Their Resend topics are Opt-out, so a
 * contact who never set one does not get it, and the preferences page reads it as off.
 */
const OFF_UNTIL_CHOSEN = new Set(['devops-team']);

/** Whether a contact's setting for a project topic (undefined when never set) sends them its releases. */
const projectIsOn = (project, setting) => (OFF_UNTIL_CHOSEN.has(project) ? setting === 'opt_in' : setting !== 'opt_out');

/** Role id to Resend topic id, for the roles ROLE_LABELS knows. A role without one is never emailed. */
export const roleTopicMap = (env) => topicsFor(env, Object.keys(ROLE_LABELS));

/**
 * The Resend topic id for experience updates: key `experience` of NEWSLETTER_TOPICS, with
 * the same id shape as a project's. Undefined when unset, which switches the whole feature
 * off. It is not a project (PROJECTS), so topicMap never lists it.
 */
export const experienceTopic = (env) => topicsFor(env, ['experience']).get('experience');

/**
 * The projects a request asks for. `undefined` (absent) means every project. Otherwise
 * a list of known project ids with a topic, in the map's order, without repeats; an
 * empty or unknown choice is `null` (refused).
 */
const chosenProjects = (value, map) => (value === undefined ? undefined : chosenIds(value, map));

const KIND_NAMES = ['projects', 'experience'];
const NO_KIND = 'Choose at least one kind of update.';
const NO_PROJECTS = 'None of the projects that send updates match that choice. Clear the topics to get every project.';
const NO_EXPERIENCE = 'Experience updates are not available yet.';
/** Token `k`: which kinds a confirmation covers. Absent means projects only. */
const KIND_CODES = { p: { projects: true, experience: false }, e: { projects: false, experience: true }, pe: { projects: true, experience: true } };

/**
 * The kinds a request asks for: `undefined` when absent, `null` when not a non-empty list of
 * "projects" and "experience" without repeats, else `{ projects, experience }`.
 */
function requestedKinds(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length === 0 || value.length > KIND_NAMES.length) return null;
  if (value.some((kind) => !KIND_NAMES.includes(kind)) || new Set(value).size !== value.length) return null;
  return { projects: value.includes('projects'), experience: value.includes('experience') };
}

/** The `k` code for a token; omitted for projects only, so those tokens look as they always did. */
const kindCode = ({ projects, experience }) => (experience ? (projects ? 'pe' : 'e') : undefined);

/** The kinds a signed payload covers: absent `k` is projects only; an unknown `k` is `null` (invalid link). */
export function kindsOf(payload) {
  if (payload?.k === undefined) return KIND_CODES.p;
  return typeof payload.k === 'string' && Object.hasOwn(KIND_CODES, payload.k) ? KIND_CODES[payload.k] : null;
}

/**
 * One explicit setting per entry (`{ kind, key, id }`): opted in when its key is in
 * `chosen`, opted out otherwise, so a topic's own default never decides.
 */
const topicSettings = (entries, chosen) => entries.map(({ id, key }) => ({ id, subscription: chosen.has(key) ? 'opt_in' : 'opt_out' }));

const entriesOf = (kind, map) => [...map].map(([key, id]) => ({ kind, key, id }));

/**
 * The settings a choice writes: every project topic (all on when `projects` is undefined),
 * and, once the choice says whether experience is on, the experience topic and every role
 * topic. Roles follow experience: off with it, and all on when `roles` is undefined.
 * A choice that says nothing about experience (`experience` undefined) leaves both alone.
 */
function settingsFor(env, { projects, experience, roles }) {
  const projectMap = topicMap(env);
  const entries = entriesOf('project', projectMap);
  const chosen = new Set(projects ?? projectMap.keys());
  if (experience !== undefined) {
    entries.push(...entriesOf('experience', topicsFor(env, ['experience'])), ...entriesOf('role', roleTopicMap(env)));
    if (experience) {
      chosen.add('experience');
      for (const role of roles ?? Object.keys(ROLE_LABELS)) chosen.add(role);
    }
  }
  return topicSettings(entries, chosen);
}

/** "KeyQuorum and QPU" for the chosen projects, or undefined for every project (the template's own words). */
const chosenNames = (projects) => (projects ? projectList(projects) : undefined);

/** Variables for the confirm and welcome emails. PROJECTS stays for already-published templates; UPDATES is the wording the templates use now. */
const EXPERIENCE_ALONE = 'changes to Bailey\'s experience';
const EXPERIENCE_WITH_RELEASES = 'changes to his experience';

/** What a choice sends, as a phrase: "releases of X and Y", "changes to Bailey's experience", or both. */
function updatesPhrase(projects, experience) {
  const names = chosenNames(projects);
  const releases = names === '' ? undefined : names ? `releases of ${names}` : ALL_PROJECTS_UPDATES;
  if (!releases) return EXPERIENCE_ALONE;
  return experience ? `${releases}, and ${EXPERIENCE_WITH_RELEASES}` : releases;
}

/**
 * The confirm and welcome variables for a choice: PROJECTS and UPDATES as before, and the
 * "Your choice" block (CHOICE_HTML, CHOICE_TEXT) built from the allowlisted ids alone.
 */
const chosenVariables = ({ projects, experience = false, roles, topics }) => {
  const names = chosenNames(projects);
  return {
    ...(names?.length ? { PROJECTS: names } : {}),
    UPDATES: updatesPhrase(projects, experience),
    ...choiceVariables({ kinds: { projects: projects?.length !== 0, experience: Boolean(experience) }, projects, roles, topics }),
  };
};

/**
 * The "Your choice" rows as data for the preferences answer: the lists (`choiceLists`) and
 * the rows the emails show. `experience` undefined (a save that left it alone) leaves the
 * experience entry out, since the Worker did not read it.
 */
function choiceData({ projects, experience, roles, topics }) {
  const choice = { kinds: { projects: projects?.length !== 0, experience: Boolean(experience) }, projects, roles, topics };
  const { experience: experienceList, ...lists } = choiceLists(choice);
  const rows = choiceRows(choice);
  if (experience === undefined) return { ...lists, rows: rows.filter(([label]) => label !== 'Experience') };
  return { ...lists, experience: experienceList, rows };
}

const NO_ROLES = 'None of the roles match that choice. Clear the roles to get every role.';
const NO_TOPICS = 'Some of those topics are not known.';

/** The topics a request names: none when absent or empty; `null` when any is unknown. */
const requestedTopics = (value) => (value === undefined || (Array.isArray(value) && value.length === 0) ? [] : chosenIds(value, TOPIC_LABELS));

/**
 * What a request chose. `projects` is undefined for every project, a list, or [] when only
 * experience was asked for. `roles` is undefined for every role, else a list of role ids.
 * `topics` is the site topics the reader filtered by ([] for none); the Worker only
 * echoes them in emails and the manage link. `experience` is false when the request did
 * not say, except that a preferences save (`keepExperience`) then gets undefined: leave it
 * untouched. A refusal is `[status, message]`.
 */
function requestedChoice(data, env, keepExperience = false) {
  const kinds = requestedKinds(data.kinds);
  if (kinds === null) return { refusal: [400, NO_KIND] };
  if (kinds?.experience && !experienceTopic(env)) return { refusal: [503, NO_EXPERIENCE] };
  const roles = data.roles === undefined ? undefined : chosenIds(data.roles, ROLE_LABELS);
  if (roles === null) return { refusal: [400, NO_ROLES] };
  const topics = requestedTopics(data.topics);
  if (topics === null) return { refusal: [400, NO_TOPICS] };
  const experience = kinds ? kinds.experience : (keepExperience ? undefined : false);
  if (kinds && !kinds.projects) return { projects: [], experience, roles, topics };
  const projects = chosenProjects(data.projects, topicMap(env));
  if (projects === null) return { refusal: [400, NO_PROJECTS] };
  return { projects, experience, roles, topics };
}

/**
 * The signed token's claims for a choice: `t` (projects), `r` (roles) and `g` (topics) as
 * lists, `k` (kinds); each only when it differs from the default, so older tokens still
 * mean what they meant (absent `r` is every role, absent `g` is no topic).
 */
function choiceClaims({ projects, experience, roles, topics }) {
  const code = kindCode({ projects: projects?.length !== 0, experience });
  return {
    ...(projects?.length ? { t: projects } : {}),
    ...(experience && roles ? { r: roles } : {}),
    ...(topics?.length ? { g: topics } : {}),
    ...(code ? { k: code } : {}),
  };
}

/**
 * Idempotency-key part for a choice. A choice without roles or topics keeps the 4-byte key
 * it always had; role and topic subsets are many, so they get 8 bytes against collisions.
 */
const choiceKey = ({ projects, experience, roles, topics }) => {
  const subset = Boolean(experience && roles) || Boolean(topics?.length);
  return hex(
    `${(projects ?? ['*']).join(',')}${experience ? '+experience' : ''}${experience && roles ? `+roles:${roles.join(',')}` : ''}${topics?.length ? `+topics:${topics.join(',')}` : ''}`, subset ? 8 : 4);
};

const encoder = new TextEncoder();

function b64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(text) {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmacKey(env) {
  return crypto.subtle.importKey('raw', encoder.encode(env.NEWSLETTER_CONFIRM_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** Sign {p, e, x}: purpose, email, expiry (unix seconds). */
export async function signToken(env, payload) {
  const body = b64url(encoder.encode(JSON.stringify(payload)));
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), encoder.encode(body)));
  return `${body}.${b64url(signature)}`;
}

/** The payload, or undefined when the token is malformed, forged, for another purpose or expired. */
export async function verifyToken(env, token, purpose, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== 'string' || !tokenShape.test(token)) return undefined;
  const [body, signature] = token.split('.');
  try {
    const valid = await crypto.subtle.verify('HMAC', await hmacKey(env), fromB64url(signature), encoder.encode(body));
    if (!valid) return undefined;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    if (payload?.p !== purpose || typeof payload.e !== 'string' || !emailShape.test(payload.e)) return undefined;
    if (typeof payload.x !== 'number' || payload.x < nowSeconds) return undefined;
    return payload;
  } catch {
    return undefined;
  }
}

/** Compare two secrets without leaking where they differ. */
async function sameSecret(a, b) {
  const [left, right] = await Promise.all([a, b].map(async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)))));
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) diff |= left[index] ^ right[index];
  return diff === 0;
}

async function readBounded(request, maxBytes) {
  if (Number(request.headers.get('Content-Length')) > maxBytes) return { tooLarge: true };
  const reader = request.body?.getReader();
  if (!reader) return { text: '' };
  const chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); return { tooLarge: true }; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return { text: new TextDecoder().decode(bytes) };
}

const plain = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function page(status, title, body, form) {
  const action = form
    ? `<form method="post"><input type="hidden" name="t" value="${escapeHtml(form.token)}"><button type="submit">${escapeHtml(form.label)}</button></form>`
    : '<p><a href="https://bailey-forbes.com/home/">Back to bailey-forbes.com</a></p>';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark}body{font:1.0625rem/1.6 system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem}button{font:inherit;min-height:2.75rem;padding:.5rem 1.25rem;border-radius:.5rem;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer}button:focus-visible,a:focus-visible{outline:3px solid #2563eb;outline-offset:2px}</style></head>
<body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(body)}</p>${action}</main></body></html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function resend(env, method, path, body, extraHeaders = {}) {
  return fetch(`${RESEND}${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
}

async function hex(text, bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
  return Array.from(digest.slice(0, bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Templates the bearer-token route may send. Confirmation needs a signed link and goes only through sign-up. */
const DIRECT_TEMPLATES = new Set(['message', 'welcome']);
/** Variables only the Worker fills: the direct route refuses them. */
const BUILT_KEYS = new Set(['CHOICE_HTML', 'CHOICE_TEXT']);

/**
 * Send one template to one address. Uses the template published to Resend when
 * NEWSLETTER_RESEND_TEMPLATES is "on", and the local copy otherwise or when
 * Resend refuses the template (not published, renamed). Returns the Response.
 */
async function sendTemplate(env, name, to, variables, { idempotencyKey, subject } = {}) {
  const template = TEMPLATES[name];
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  if (env.NEWSLETTER_RESEND_TEMPLATES === 'on' && template.resend) {
    const viaResend = await resend(env, 'POST', '/emails', {
      from: env.NEWSLETTER_FROM,
      to: [to],
      ...(subject ? { subject } : {}),
      template: { id: template.alias, variables },
    }, headers);
    // 409: already sent with this key. 429 and 5xx: retrying elsewhere would not help.
    if (viaResend.ok || viaResend.status === 409 || viaResend.status === 429 || viaResend.status >= 500) return viaResend;
    if (idempotencyKey) headers['Idempotency-Key'] = `${idempotencyKey}/local`;
  }
  const rendered = render(template, variables, { rawHtml: CHOICE_RAW_HTML });
  return resend(env, 'POST', '/emails', {
    from: env.NEWSLETTER_FROM,
    to: [to],
    subject: subject || rendered.subject,
    html: rendered.html,
    text: rendered.text,
  }, headers);
}

const configured = (env, ...names) => names.every((name) => Boolean(env[name])) && segmentShape.test(env.NEWSLETTER_SEGMENT_ID ?? '');
/** Configured, with at least one project topic: needed by everything that sends or chooses projects. */
const ready = (env, ...names) => configured(env, ...names) && topicMap(env).size > 0;

/**
 * The site's JSON routes: allowed origins only, CORS for them, POST with JSON. Returns
 * `{ early }` with the response to give (refusal or preflight), or `{ reply, headers }`.
 */
function siteRoute(request) {
  const origin = request.headers.get('Origin');
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' };
  const reply = (status, message, extra = {}) => new Response(JSON.stringify({ message, ...extra }), { status, headers });
  if (!origins.has(origin)) return { early: reply(403, 'Origin not allowed.') };
  headers['Access-Control-Allow-Origin'] = origin;
  if (request.method === 'OPTIONS') {
    headers['Access-Control-Allow-Methods'] = 'POST';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    return { early: new Response(null, { status: 204, headers }) };
  }
  if (request.method !== 'POST') return { early: reply(405, 'Use POST.') };
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim() !== 'application/json') return { early: reply(415, 'Send JSON.') };
  return { reply };
}

async function subscribe(request, env, base) {
  const { early, reply } = siteRoute(request);
  if (early) return early;
  if (!env.NEWSLETTER_RATE_LIMITER || !ready(env, 'TURNSTILE_SECRET', 'RESEND_API_KEY', 'NEWSLETTER_FROM', 'NEWSLETTER_CONFIRM_KEY')) {
    return reply(503, 'The newsletter is not available yet.');
  }
  const client = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const { success } = await env.NEWSLETTER_RATE_LIMITER.limit({ key: `subscribe:${client}` });
  if (!success) return reply(429, 'Too many sign-ups from here. Please try again in a minute.');

  const { text, tooLarge } = await readBounded(request, 4096);
  if (tooLarge) return reply(413, 'Request too large.');
  let data;
  try { data = JSON.parse(text); } catch { return reply(400, 'Invalid request.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(400, 'Invalid request.');
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const token = data.token;
  if (!email || email.length > 254 || !emailShape.test(email) || typeof token !== 'string' || !token || token.length > 2048) {
    return reply(400, 'Check your email address and verification.');
  }
  const choice = requestedChoice(data, env);
  if (choice.refusal) return reply(choice.refusal[0], choice.refusal[1]);
  const { projects, experience } = choice;

  try {
    const verify = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: client === 'unknown' ? undefined : client }),
      signal: AbortSignal.timeout(10000),
    });
    if (!verify.ok) return reply(503, 'Verification unavailable. Please try again.');
    const result = await verify.json();
    if (result.success !== true || !hostnames.has(result.hostname) || result.action !== TURNSTILE_ACTION) {
      return reply(400, 'Verification expired or failed. Please try again.');
    }

    // Every sign-up gets a confirmation email and the same answer, so the form
    // cannot be used to learn who is subscribed. Within one cooldown window the
    // email is identical and carries the same idempotency key, so Resend sends
    // it once however often the form is submitted.
    const slot = Math.floor(Date.now() / 1000 / RESEND_COOLDOWN_SECONDS) * RESEND_COOLDOWN_SECONDS;
    const confirmToken = await signToken(env, { p: 'c', e: email, x: slot + RESEND_COOLDOWN_SECONDS + CONFIRM_TTL_SECONDS, ...choiceClaims(choice) });
    // The choice is part of the key, so a sign-up with a different choice gets its own email.
    const response = await sendTemplate(env, 'confirm', email, { CONFIRM_URL: `${base}/newsletter/confirm?t=${confirmToken}`, ...chosenVariables(choice) }, {
      idempotencyKey: `newsletter-confirm/${await hex(email, 16)}/${await choiceKey(choice)}/${slot}`,
    });
    // A 409 confirms nothing. concurrent_idempotent_requests: an identical request is
    // still being sent, and it may yet fail, so the visitor is told to try again if no
    // email comes. Any other 409 (the key reused with a different body) is a failure.
    if (response.status === 409) {
      const refusal = await response.json().catch(() => ({}));
      if (refusal?.name === 'concurrent_idempotent_requests') {
        return reply(202, 'A confirmation email is already being sent. If it has not arrived in a few minutes, look in your spam folder, then try again.');
      }
    }
    if (!response.ok) return reply(502, 'Could not send the confirmation email. Please try again later.');
    return reply(200, 'Check your inbox for a link to confirm your subscription. If it is not there, look in your spam folder.');
  } catch {
    return reply(503, 'Sign-up is unavailable right now. Please try again later.');
  }
}

async function tokenFrom(request, url) {
  const fromQuery = url.searchParams.get('t');
  if (request.method !== 'POST') return fromQuery;
  const type = request.headers.get('Content-Type')?.split(';')[0]?.trim();
  if (type !== 'application/x-www-form-urlencoded') return fromQuery;
  const { text, tooLarge } = await readBounded(request, 4096);
  if (tooLarge) return undefined;
  return new URLSearchParams(text).get('t') ?? fromQuery;
}

/**
 * Make the address a subscribed contact in the segment, with its projects' topics set
 * to the choice it confirmed (every project when `projects` is undefined). A new address
 * is created there; an existing contact (one who unsubscribed before, or is changing
 * its choice by signing up again) is resubscribed, added and given exactly this choice.
 */
async function addSubscriber(env, email, choice) {
  const path = `/contacts/${encodeURIComponent(email)}`;
  const topics = settingsFor(env, choice);
  const existing = await resend(env, 'GET', path);
  if (existing.status === 404) {
    const created = await resend(env, 'POST', '/contacts', { email, unsubscribed: false, segments: [{ id: env.NEWSLETTER_SEGMENT_ID }], topics });
    return created.ok;
  }
  if (!existing.ok) return false;
  // The choice is saved before the contact is made active, so a failure part way never
  // leaves an active contact on its old or default topics. It is added to the segment
  // last: until then no broadcast reaches it.
  const chosen = await resend(env, 'PATCH', `${path}/topics`, topics);
  if (!chosen.ok) return false;
  const updated = await resend(env, 'PATCH', path, { unsubscribed: false });
  if (!updated.ok) return false;
  const added = await resend(env, 'POST', `${path}/segments/${encodeURIComponent(env.NEWSLETTER_SEGMENT_ID)}`);
  if (added.ok) return true;
  // Resend documents neither code as "already a member": 409 is resource_locked and
  // 422 a rejected parameter. Count the contact as added only if it is in the segment.
  if (added.status !== 409 && added.status !== 422) return false;
  return (await segmentMember(env, path)) === true;
}

/** Whether the contact at `path` is in NEWSLETTER_SEGMENT_ID: false if it is not or is gone, undefined if Resend could not be read. */
async function segmentMember(env, path) {
  const response = await resend(env, 'GET', `${path}/segments`);
  if (response.status === 404) return false;
  if (!response.ok) return undefined;
  const list = await response.json().catch(() => undefined);
  if (!Array.isArray(list?.data)) return undefined;
  return list.data.some((segment) => segment?.id === env.NEWSLETTER_SEGMENT_ID);
}

/** A link to the site's form in preferences mode for this address. The token sits in the fragment, so no server or referrer sees it. */
async function manageToken(env, email, topics = []) {
  const day = Math.floor(Date.now() / 1000 / DAY_SECONDS) * DAY_SECONDS;
  return signToken(env, { p: 'm', e: email, x: day + DAY_SECONDS + MANAGE_TTL_SECONDS, ...(topics.length ? { g: topics } : {}) });
}

/** The site link the welcome email carries: the form in preferences mode with a fresh manage token. */
async function preferencesUrl(env, email, topics = []) {
  return `${SITE_FORM.split('#')[0]}#newsletter-manage=${await manageToken(env, email, topics)}`;
}

/**
 * One short welcome email after a confirmation. It is a courtesy: a failure is
 * ignored, and pressing the button twice in a day sends it once (idempotency key).
 */
async function sendWelcome(env, email, choice) {
  if (!env.NEWSLETTER_FROM) return;
  try {
    const variables = { PREFERENCES_URL: await preferencesUrl(env, email, choice.topics), ...chosenVariables(choice) };
    await sendTemplate(env, 'welcome', email, variables, { idempotencyKey: `newsletter-welcome/${await hex(email, 16)}/${await choiceKey(choice)}` });
  } catch {
    // The subscription is saved; the welcome is optional.
  }
}

async function confirm(request, env, url) {
  if (!ready(env, 'RESEND_API_KEY', 'NEWSLETTER_CONFIRM_KEY')) return page(503, 'Not available', 'The newsletter is not available yet.');
  if (request.method !== 'GET' && request.method !== 'POST') return page(405, 'Not allowed', 'Use the link in your email.');
  const token = await tokenFrom(request, url);
  const payload = await verifyToken(env, token, 'c');
  const kinds = kindsOf(payload);
  const projects = payload && kinds ? (kinds.projects ? chosenProjects(payload.t, topicMap(env)) : []) : null;
  const claimed = payload && kinds ? claimedLists(payload) : null;
  if (!payload || projects === null || !claimed) return page(400, 'Link expired', 'This confirmation link is invalid or has expired. Please sign up again on bailey-forbes.com.');
  const choice = { projects, experience: kinds.experience, ...claimed };
  if (choice.experience && !experienceTopic(env)) return page(503, 'Not available', NO_EXPERIENCE);
  const which = updatesPhrase(projects, choice.experience);
  if (request.method === 'GET') {
    return page(200, 'Confirm your subscription', `Press the button to get emails from bailey-forbes.com about ${which}.`, { token, label: 'Confirm subscription' });
  }
  try {
    if (await addSubscriber(env, payload.e, choice)) {
      await sendWelcome(env, payload.e, choice);
      return page(200, 'You are subscribed', `You will get an email about ${which}. The welcome email has a link to change that, and every update has an unsubscribe link.`);
    }
  } catch {
    // Fall through to the same answer as a refusal.
  }
  return page(502, 'Try again later', 'Your subscription could not be saved just now. Please press the link in your email again later.');
}

/**
 * The role and topic lists a signed payload carries. Absent `r` is every role (undefined)
 * and absent `g` is no topic; a present one must be a valid, non-empty list. `null` when
 * either is malformed, which makes the link invalid.
 */
function claimedLists(payload) {
  const roles = payload.r === undefined ? undefined : chosenIds(payload.r, ROLE_LABELS);
  const topics = payload.g === undefined ? [] : chosenIds(payload.g, TOPIC_LABELS);
  return roles === null || topics === null ? null : { roles, topics };
}

/**
 * The site's preferences mode (the welcome email's link): read, change or delete one
 * subscription. The signed token (purpose "m") is the only authority; it names the
 * address and expires. Saving sets exactly the chosen projects' topics (every project
 * when `projects` is absent). Deleting removes the contact, as the webhook does after
 * an unsubscribe.
 */
async function preferences(request, env) {
  const { early, reply } = siteRoute(request);
  if (early) return early;
  if (!env.NEWSLETTER_RATE_LIMITER || !ready(env, 'RESEND_API_KEY', 'NEWSLETTER_CONFIRM_KEY')) return reply(503, 'The newsletter is not available yet.');
  const client = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const { success } = await env.NEWSLETTER_RATE_LIMITER.limit({ key: `preferences:${client}` });
  if (!success) return reply(429, 'Too many changes from here. Please try again in a minute.');

  const { text, tooLarge } = await readBounded(request, 4096);
  if (tooLarge) return reply(413, 'Request too large.');
  let data;
  try { data = JSON.parse(text); } catch { return reply(400, 'Invalid request.'); }
  const payload = await verifyToken(env, data?.t, 'm');
  if (!payload) return reply(400, 'This link has expired. Sign up again with the form to change what you get.');
  const map = topicMap(env);
  const roleMap = roleTopicMap(env);
  const path = `/contacts/${encodeURIComponent(payload.e)}`;
  const gone = () => reply(404, 'This address is not subscribed. Sign up again with the form.');

  try {
    if (data.action === 'read') {
      const contact = await resend(env, 'GET', path);
      if (contact.status === 404) return gone();
      const listed = contact.ok ? await resend(env, 'GET', `${path}/topics`) : contact;
      if (!listed.ok) return reply(502, 'Could not read your choice just now. Please try again later.');
      const settings = (await listed.json())?.data;
      const subscription = new Map((Array.isArray(settings) ? settings : []).map((item) => [item?.id, item?.subscription]));
      // A topic the contact never set follows its default (projectIsOn).
      const projects = [...map].filter(([project, id]) => projectIsOn(project, subscription.get(id))).map(([project]) => project);
      // Unlike a project, an experience topic nobody set is off.
      const experienceId = experienceTopic(env);
      const experience = Boolean(experienceId) && subscription.get(experienceId) === 'opt_in';
      // Role topics are like experience: one nobody set is off.
      const roles = [...roleMap].filter(([, id]) => subscription.get(id) === 'opt_in').map(([role]) => role);
      const claimed = claimedLists(payload);
      const all = projects.length === map.size;
      // Every role on (or no role topics configured) reads as "All", like a choice without a roles list.
      const someRoles = roleMap.size > 0 && roles.length < roleMap.size ? roles : undefined;
      const choice = choiceData({ projects: all ? undefined : projects, experience, roles: someRoles, topics: claimed?.topics ?? [] });
      return reply(200, 'Loaded.', { email: payload.e, projects, all, experience, roles, topics: claimed?.topics ?? [], choice });
    }
    if (data.action === 'save') {
      const choice = requestedChoice(data, env, true);
      if (choice.refusal) return reply(choice.refusal[0], choice.refusal[1]);
      const { projects, experience } = choice;
      const saved = await resend(env, 'PATCH', `${path}/topics`, settingsFor(env, choice));
      if (saved.status === 404) return gone();
      if (!saved.ok) return reply(502, 'Could not save your choice just now. Please try again later.');
      const chosen = projects ?? [...map.keys()];
      const savedRoles = experience ? (choice.roles ?? [...roleMap.keys()]).filter((role) => roleMap.has(role)) : [];
      // The manage token is the only place the topics live, so a save answers with a fresh
      // one carrying the saved topics; the page uses it from then on and offers it as a link.
      const manage = await manageToken(env, payload.e, choice.topics ?? []);
      return reply(200, `Saved. You will get emails about ${updatesPhrase(projects, experience)}.`, { projects: chosen, all: !projects, topics: choice.topics, ...(experience === undefined ? {} : { experience, roles: savedRoles }), choice: choiceData(choice), manage });
    }
    if (data.action === 'delete') {
      const deleted = await resend(env, 'DELETE', path);
      if (!deleted.ok && deleted.status !== 404) return reply(502, 'Could not remove your address just now. Please try again later.');
      return reply(200, 'Unsubscribed. Your address has been removed from the list.');
    }
    return reply(400, 'Invalid request.');
  } catch {
    return reply(503, 'The newsletter is unavailable right now. Please try again later.');
  }
}

function validEvents(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_EVENTS) return undefined;
  const events = [];
  const seen = new Set();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') return undefined;
    const id = typeof raw.id === 'string' ? raw.id : '';
    const href = typeof raw.href === 'string' ? raw.href : '';
    const title = plain(raw.title, 200);
    const project = plain(raw.project, 60);
    const kind = EVENT_KINDS.has(raw.kind) ? raw.kind : undefined;
    const version = typeof raw.version === 'string' && versionText.test(raw.version) ? raw.version : undefined;
    const summary = raw.summary === undefined ? undefined : plain(raw.summary, 300);
    const source = typeof raw.source === 'string' && raw.source.startsWith(SOURCE_PREFIX) && !/\s/.test(raw.source) && raw.source.length <= 200 ? raw.source : undefined;
    const article = typeof raw.article === 'string' && articleUrl.test(raw.article) ? raw.article : undefined;
    const image = validImage(raw.image);
    const file = validFile(raw.file);
    if (raw.version !== undefined && !version) return undefined;
    if (raw.source !== undefined && !source) return undefined;
    if (raw.article !== undefined && !article) return undefined;
    if (image === null || file === null) return undefined;
    if (!eventId.test(id) || seen.has(id) || !title || !linkPrefixes.some((prefix) => href.startsWith(prefix)) || /\s/.test(href) || href.length > 500) return undefined;
    seen.add(id);
    events.push({ id, href, title, project, ...(kind ? { kind } : {}), ...(version ? { version } : {}), ...(summary ? { summary } : {}), ...(source ? { source } : {}), ...(article ? { article } : {}), ...(image ? { image } : {}), ...(file ? { file } : {}) });
  }
  return events;
}

/** The broadcast name for these events: the prefix, then each event's short hash. */
export async function broadcastName(events, prefix = BROADCAST_PREFIX) {
  const keys = await Promise.all(events.map((event) => hex(event.id, 6)));
  return `${prefix} ${keys.join(' ')}`;
}

/** Our broadcasts as {id, status, keys}, newest first, or undefined if Resend could not be read. */
async function ourBroadcasts(env, prefix = BROADCAST_PREFIX) {
  const found = [];
  let after = '';
  for (let pageIndex = 0; pageIndex < MAX_BROADCAST_PAGES; pageIndex += 1) {
    const response = await resend(env, 'GET', `/broadcasts?limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`);
    if (!response.ok) return undefined;
    const list = await response.json();
    const items = Array.isArray(list?.data) ? list.data : [];
    for (const item of items) {
      const name = typeof item?.name === 'string' ? item.name : '';
      if (!name.startsWith(`${prefix} `)) continue;
      found.push({ id: String(item.id), status: String(item.status ?? ''), keys: name.slice(prefix.length + 1).split(' ').filter(Boolean) });
    }
    if (!list?.has_more || items.length === 0) break;
    after = String(items[items.length - 1].id);
  }
  return found;
}

/**
 * The update email for these events: one story per project, in the order the projects
 * first appear. The subject names the project and its change when there is one project,
 * and the projects when there are several. `note` (a few sentences from Bailey) and
 * `address` (the sender's postal address, from NEWSLETTER_POSTAL_ADDRESS) are optional
 * plain text; each is left out of the email when empty.
 */
export function updateBody(events, { note, address, date } = {}) {
  const groups = new Map();
  for (const event of events) {
    if (!groups.has(event.project)) groups.set(event.project, []);
    groups.get(event.project).push(event);
  }
  const names = [...groups.keys()].map((id) => projectInfo(id).name);
  const subject = groups.size === 1
    ? `${names[0]}: ${events.length === 1 ? events[0].title : `${events.length} updates`}`
    : `Project updates: ${names.join(', ')}`;
  return render(TEMPLATES.update, updateVariables([...groups], { subject: plain(subject, 200), note, address, date }), { rawHtml: UPDATE_RAW_HTML });
}

async function authorized(request, env) {
  const presented = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  return Boolean(presented) && sameSecret(presented, env.NEWSLETTER_SEND_TOKEN);
}

const apiHeaders = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const apiReply = (status, body) => new Response(JSON.stringify(body), { status, headers: apiHeaders });

/**
 * What every bearer-token route starts with: POST only, configured, authorized, a body
 * under `max` bytes that parses as JSON. Returns `{ early }` (the response to send) or
 * `{ data }`. `isReady` is whether the Worker has what the route needs.
 */
async function bearerJson(request, env, { isReady, max }) {
  if (request.method !== 'POST') return { early: apiReply(405, { message: 'Use POST.' }) };
  if (!isReady) return { early: apiReply(503, { message: 'Newsletter not configured.' }) };
  if (!(await authorized(request, env))) return { early: apiReply(401, { message: 'Unauthorized.' }) };
  const { text, tooLarge } = await readBounded(request, max);
  if (tooLarge) return { early: apiReply(413, { message: 'Too large.' }) };
  try { return { data: JSON.parse(text) }; } catch { return { early: apiReply(400, { message: 'Invalid JSON.' }) }; }
}

/**
 * Which of `events` no earlier broadcast with this prefix announced, as {event, key}
 * pairs, and `draftFor(keys)`: the drafts for exactly those keys, left by a run that
 * stopped before sending. Undefined when Resend's broadcasts could not be read.
 */
async function freshAndDraft(env, events, prefix = BROADCAST_PREFIX) {
  const existing = await ourBroadcasts(env, prefix);
  if (!existing) return undefined;
  const keyed = await Promise.all(events.map(async (event) => ({ event, key: await hex(event.id, 6) })));
  const announced = new Set(existing.filter((item) => item.status !== 'draft').flatMap((item) => item.keys));
  const draftFor = (keys) => existing.filter((item) => item.status === 'draft' && item.keys.length === keys.length && item.keys.every((key) => keys.includes(key)));
  return { fresh: keyed.filter(({ key }) => !announced.has(key)), draftFor };
}

/** Items grouped by `keyOf(item)`, in first-seen order. */
function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

/**
 * Create the broadcast (unless one of `drafts` can be reused) and send it: `{ id }` or `{ failure }`.
 * A draft is reused only while it still goes to the configured segment and topic; one
 * made before either was corrected is deleted, so it cannot be sent by hand later.
 */
async function deliverBroadcast(env, { topicId, drafts = [], content }) {
  // Without a topic Resend mails the whole segment, so no caller may reach it without one.
  if (!topicId) return { failure: 'No topic; nothing sent.' };
  let broadcastId;
  for (const draft of drafts) {
    const path = `/broadcasts/${encodeURIComponent(draft.id)}`;
    const read = await resend(env, 'GET', path);
    if (read.status === 404) continue;
    if (!read.ok) return { failure: 'Could not read a draft broadcast; the rest was not sent.' };
    const detail = await read.json().catch(() => undefined);
    if (detail?.segment_id === env.NEWSLETTER_SEGMENT_ID && detail?.topic_id === topicId) { broadcastId = draft.id; break; }
    const removed = await resend(env, 'DELETE', path);
    if (!removed.ok && removed.status !== 404) return { failure: 'Could not delete an outdated draft broadcast; the rest was not sent.' };
  }
  if (!broadcastId) {
    const created = await resend(env, 'POST', '/broadcasts', { segment_id: env.NEWSLETTER_SEGMENT_ID, topic_id: topicId, from: env.NEWSLETTER_FROM, ...content });
    if (!created.ok) return { failure: 'Email service refused a broadcast; the rest was not sent.' };
    broadcastId = (await created.json())?.id;
    if (typeof broadcastId !== 'string' || !broadcastId) return { failure: 'Email service gave no broadcast id; the rest was not sent.' };
  }
  const done = await resend(env, 'POST', `/broadcasts/${encodeURIComponent(broadcastId)}/send`, {});
  if (!done.ok) return { failure: 'Email service did not send a broadcast; the next run sends the draft.' };
  return { id: broadcastId };
}

/**
 * One templated email to one address, for tests and one-off notes. Bearer token
 * only: a public route that mails any address would be an open relay.
 */
async function direct(request, env) {
  const reply = apiReply;
  const { early, data } = await bearerJson(request, env, { isReady: Boolean(env.RESEND_API_KEY && env.NEWSLETTER_FROM && env.NEWSLETTER_SEND_TOKEN && env.NEWSLETTER_CONFIRM_KEY), max: 16384 });
  if (early) return early;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(400, { message: 'Invalid request.' });
  const to = typeof data.to === 'string' ? data.to.trim() : '';
  if (!to || to.length > 254 || !emailShape.test(to)) return reply(400, { message: 'Invalid recipient.' });
  const name = data.template;
  if (typeof name !== 'string' || !DIRECT_TEMPLATES.has(name)) {
    return reply(400, { message: `Unknown template. Use one of: ${[...DIRECT_TEMPLATES].join(', ')}.` });
  }
  const template = TEMPLATES[name];
  const given = data.variables ?? {};
  if (!given || typeof given !== 'object' || Array.isArray(given)) return reply(400, { message: 'Invalid variables.' });
  const declared = new Set(template.variables.map((item) => item.key));
  const variables = {};
  for (const [key, value] of Object.entries(given)) {
    // The choice block is markup the Worker builds from allowlisted ids; a caller never supplies it.
    if (!declared.has(key) || BUILT_KEYS.has(key) || typeof value !== 'string' || value.length > 2000) return reply(400, { message: `Invalid variable ${plain(key, 50)}.` });
    variables[key] = value.replace(/\r\n?/g, '\n');
  }
  // Hand-sent confirm/welcome emails that name only PROJECTS get the matching UPDATES wording.
  if (declared.has('UPDATES') && !variables.UPDATES && variables.PROJECTS) variables.UPDATES = `releases of ${variables.PROJECTS}`;
  // A welcome sent by hand still needs its preferences link.
  if (name === 'welcome' && !variables.PREFERENCES_URL) variables.PREFERENCES_URL = await preferencesUrl(env, to.toLowerCase());
  const missing = requiredKeys(template).filter((key) => !variables[key]);
  if (missing.length) return reply(400, { message: `Missing variables: ${missing.join(', ')}.` });
  const subject = data.subject === undefined ? undefined : plain(data.subject, 200);
  if (data.subject !== undefined && !subject) return reply(400, { message: 'Invalid subject.' });

  try {
    const response = await sendTemplate(env, name, to, variables, { subject });
    if (!response.ok) return reply(502, { message: 'Email service refused the email.' });
    const receipt = await response.json();
    return reply(200, { message: 'Sent.', id: typeof receipt?.id === 'string' ? receipt.id : null });
  } catch {
    return reply(502, { message: 'Email service unreachable.' });
  }
}

async function send(request, env) {
  const reply = apiReply;
  const { early, data } = await bearerJson(request, env, { isReady: ready(env, 'RESEND_API_KEY', 'NEWSLETTER_FROM', 'NEWSLETTER_SEND_TOKEN'), max: SEND_MAX_BYTES });
  if (early) return early;
  const events = validEvents(data?.events);
  if (!events) return reply(400, { message: 'Invalid events.' });

  try {
    const plan = await freshAndDraft(env, events);
    if (!plan) return reply(502, { message: 'Could not read existing broadcasts; nothing sent.' });
    const { fresh, draftFor } = plan;
    if (fresh.length === 0) return reply(200, { message: 'Nothing new.', sent: [], skipped: [], broadcasts: [] });

    // One broadcast per project, to that project's topic only. A newsletter file is a
    // whole email, so it is a broadcast of its own. A project with no topic (no releases
    // to announce) is skipped and reported.
    const map = topicMap(env);
    const groups = groupBy(fresh, ({ event, key }) => (event.file ? key : event.project));
    const sent = [];
    const skipped = [];
    const broadcasts = [];
    const partial = (message) => reply(502, { message, sent, skipped, broadcasts });
    for (const items of groups.values()) {
      const topicId = map.get(items[0].event.project);
      if (!topicId) { skipped.push(...items.map(({ event }) => event.id)); continue; }
      // A draft for exactly these events means an earlier run created it and
      // stopped before sending; send that one instead of a second copy.
      const projectEvents = items.map(({ event }) => event);
      const [{ file, article }] = projectEvents;
      const options = { address: env.NEWSLETTER_POSTAL_ADDRESS };
      const content = { name: await broadcastName(projectEvents), ...(file ? fileBody(file, { ...options, article }) : updateBody(projectEvents, options)) };
      const delivered = await deliverBroadcast(env, { topicId, drafts: draftFor(items.map(({ key }) => key)), content });
      if (delivered.failure) return partial(delivered.failure);
      sent.push(...projectEvents.map((event) => event.id));
      broadcasts.push(delivered.id);
    }
    return reply(200, { message: sent.length ? 'Sent.' : 'No project with a topic; nothing sent.', sent, skipped, broadcasts });
  } catch {
    return reply(502, { message: 'Email service unreachable; the rest was not sent.' });
  }
}

/** An optional plain-text field: undefined when absent, null when present but not a string, else the text. */
function optionalText(value, max) {
  if (value === undefined) return undefined;
  return typeof value === 'string' ? plain(value, max) : null;
}

/** The changed fields of a role-updated event: only `title`, `org` and `when` flags; null when malformed. */
function validChanges(value) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const flags = {};
  for (const key of ['title', 'org', 'when']) {
    if (value[key] !== undefined && typeof value[key] !== 'boolean') return null;
    if (value[key]) flags[key] = true;
  }
  return flags;
}

/** The bullets of a role event: undefined when absent, null when malformed, else non-empty plain text. */
function validBullets(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_BULLETS || value.some((item) => typeof item !== 'string')) return null;
  return value.map((item) => plain(item, 500)).filter(Boolean);
}

/** The figures of a figures event: `{label, from?, to}` as plain text; undefined when absent, null when malformed. */
function validFigures(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_FIGURES) return null;
  const figures = [];
  for (const item of value) {
    const label = optionalText(item?.label, 200);
    const from = optionalText(item?.from, 100);
    const to = optionalText(item?.to, 100);
    if (!label || !to || from === null) return null;
    figures.push({ label, ...(from ? { from } : {}), to });
  }
  return figures;
}

/** One experience event, checked and cleaned; undefined when anything in it is wrong. */
function validExperienceEvent(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const id = typeof raw.id === 'string' ? raw.id : '';
  const href = typeof raw.href === 'string' ? raw.href : '';
  const title = optionalText(raw.title, 200);
  const org = optionalText(raw.org, 200);
  const when = optionalText(raw.when, 200);
  const bullets = validBullets(raw.bullets);
  const changes = validChanges(raw.changes);
  const figures = validFigures(raw.figures);
  const roleId = raw.roleId === undefined ? undefined : (typeof raw.roleId === 'string' && roleIdShape.test(raw.roleId) && raw.roleId.length <= 200 ? raw.roleId : null);
  if (!eventId.test(id) || !EXPERIENCE_KINDS.has(raw.kind) || !title) return undefined;
  if (!href.startsWith(EXPERIENCE_LINK) || !/^[\x21-\x7e]+$/.test(href) || /[{}<>"'\\]/.test(href) || href.includes('..') || href.length > 500) return undefined;
  if ([org, when, bullets, changes, figures, roleId].includes(null)) return undefined;
  if (raw.kind === 'figures' && !figures?.length) return undefined;
  return { id, kind: raw.kind, title, href, ...(roleId ? { roleId } : {}), ...(org ? { org } : {}), ...(when ? { when } : {}), ...(bullets?.length ? { bullets } : {}), ...(changes ? { changes } : {}), ...(figures ? { figures } : {}) };
}

/** The experience events of a request: one to fifty, each valid, ids unique; undefined otherwise. */
function validExperienceEvents(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_EXPERIENCE_EVENTS) return undefined;
  const events = value.map(validExperienceEvent);
  if (events.includes(undefined) || new Set(events.map((event) => event.id)).size !== events.length) return undefined;
  return events;
}

/** The request's optional `note` (plain, at most 300 characters) and `resume` flag; undefined when either is malformed. */
function experienceExtras(data) {
  const note = optionalText(data.note, EXPERIENCE_NOTE_MAX);
  if (note === null || (data.resume !== undefined && typeof data.resume !== 'boolean')) return undefined;
  return { note, resume: data.resume === true };
}

/** Group key of experience events that belong to no role: figures, and anything without a role id. */
const GENERAL_GROUP = 'experience';

/** Where an experience event goes: its role's topic, or the general experience topic. */
const experienceGroup = (event) => (event.kind === 'figures' || !event.roleId ? GENERAL_GROUP : event.roleId);

/**
 * The experience route: the notify workflow's changes to the Experience section. Bearer
 * token only, like `send`. A role's changes go out as one broadcast to that role's topic,
 * figures (and any event without a role) as one to the experience topic. A role without a
 * topic is skipped and reported. Nothing is ever sent without a `topic_id`: Resend would
 * otherwise mail the whole segment.
 */
async function experience(request, env) {
  const reply = apiReply;
  const { early, data } = await bearerJson(request, env, { isReady: configured(env, 'RESEND_API_KEY', 'NEWSLETTER_FROM', 'NEWSLETTER_SEND_TOKEN'), max: 65536 });
  if (early) return early;
  const generalTopic = experienceTopic(env);
  const roleTopics = roleTopicMap(env);
  if (!generalTopic && roleTopics.size === 0) return reply(503, { message: 'Experience updates are not available yet.' });
  const events = validExperienceEvents(data?.events);
  const extras = data && typeof data === 'object' ? experienceExtras(data) : undefined;
  if (!events || !extras) return reply(400, { message: 'Invalid events.' });
  // Only figures (and role-less events) need the experience topic; role changes can go alone.
  if (!generalTopic && events.some((event) => experienceGroup(event) === GENERAL_GROUP)) return reply(503, { message: 'Experience updates are not available yet.' });

  try {
    const plan = await freshAndDraft(env, events, EXPERIENCE_PREFIX);
    if (!plan) return reply(502, { message: 'Could not read existing broadcasts; nothing sent.' });
    if (plan.fresh.length === 0) return reply(200, { message: 'Nothing new.', sent: [], skipped: [], broadcasts: [] });
    const sent = [];
    const skipped = [];
    const broadcasts = [];
    for (const [group, items] of groupBy(plan.fresh, ({ event }) => experienceGroup(event))) {
      const groupEvents = items.map(({ event }) => event);
      const topicId = group === GENERAL_GROUP ? generalTopic : roleTopics.get(group);
      if (!topicId) { skipped.push(...groupEvents.map((event) => event.id)); continue; }
      const content = { name: await broadcastName(groupEvents, EXPERIENCE_PREFIX), ...experienceBody(groupEvents, { ...extras, address: env.NEWSLETTER_POSTAL_ADDRESS }) };
      const delivered = await deliverBroadcast(env, { topicId, drafts: plan.draftFor(items.map(({ key }) => key)), content });
      if (delivered.failure) return reply(502, { message: delivered.failure, sent, skipped, broadcasts });
      sent.push(...groupEvents.map((event) => event.id));
      broadcasts.push(delivered.id);
    }
    return reply(200, { message: sent.length ? 'Sent.' : 'No role with a topic; nothing sent.', sent, skipped, broadcasts });
  } catch {
    return reply(502, { message: 'Email service unreachable; the rest was not sent.' });
  }
}

/**
 * Check a Resend webhook delivery. Resend signs with Svix: HMAC-SHA256, keyed with
 * the base64 part of the whsec_ secret, over "id.timestamp.body"; the header lists
 * one or more "v1,<base64>" signatures separated by spaces.
 * https://docs.svix.com/receiving/verifying-payloads/how-manual
 */
export async function verifyWebhook(secret, headers, body, nowSeconds = Math.floor(Date.now() / 1000)) {
  const id = headers.get('svix-id');
  const timestamp = headers.get('svix-timestamp');
  const signatures = headers.get('svix-signature');
  if (typeof secret !== 'string' || !secret.startsWith('whsec_')) return false;
  if (!id || !timestamp || !signatures || id.length > 200 || signatures.length > 2000 || !/^[0-9]{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS) return false;
  try {
    const key = await crypto.subtle.importKey('raw', fromB64url(secret.slice('whsec_'.length)), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const content = encoder.encode(`${id}.${timestamp}.${body}`);
    for (const entry of signatures.split(' ')) {
      const [version, signature] = entry.split(',');
      if (version !== 'v1' || !signature) continue;
      // crypto.subtle.verify compares in constant time.
      if (await crypto.subtle.verify('HMAC', key, fromB64url(signature), content)) return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Resend's contact webhook. A newsletter contact (one in NEWSLETTER_SEGMENT_ID)
 * that has become unsubscribed, through the link in an update email or the
 * dashboard, is deleted, so the address is not kept. Contacts outside the segment
 * belong to something else in the account and are left alone. Every other event
 * is acknowledged and ignored. A failed delete answers 502, and
 * Resend retries the delivery; a contact already gone counts as deleted.
 */
async function resendEvents(request, env) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  if (!configured(env, 'RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET')) return reply(503, { message: 'Webhook not configured.' });

  const { text, tooLarge } = await readBounded(request, 65536);
  if (tooLarge) return reply(413, { message: 'Too large.' });
  if (!(await verifyWebhook(env.RESEND_WEBHOOK_SECRET, request.headers, text))) return reply(401, { message: 'Unauthorized.' });
  let event;
  try { event = JSON.parse(text); } catch { return reply(400, { message: 'Invalid JSON.' }); }

  const contact = event?.data;
  if (event?.type !== 'contact.updated' || contact?.unsubscribed !== true) return reply(200, { message: 'Ignored.' });
  if (typeof contact.id !== 'string' || !contactIdShape.test(contact.id)) return reply(400, { message: 'Invalid contact.' });
  // A delivery that lists the contact's segments without ours is about something else
  // in the account. Resend's live contact.updated leaves the list out.
  if (Array.isArray(contact.segment_ids) && !contact.segment_ids.includes(env.NEWSLETTER_SEGMENT_ID)) {
    return reply(200, { message: 'Not a newsletter contact.' });
  }
  try {
    // The delivery is the contact as it was when the event was raised. A reader who
    // confirmed again since then is subscribed now and is kept, so the decision rests
    // on the contact's state read now, not on the delivery. Resend has no conditional
    // delete, so a confirmation landing between this read and the delete is not covered.
    const path = `/contacts/${encodeURIComponent(contact.id)}`;
    const current = await resend(env, 'GET', path);
    if (current.status === 404) return reply(200, { message: 'Deleted.' });
    const now = current.ok ? await current.json().catch(() => undefined) : undefined;
    if (typeof now?.unsubscribed !== 'boolean') return reply(502, { message: 'Could not read the contact.' });
    if (!now.unsubscribed) return reply(200, { message: 'Subscribed again; kept.' });
    const inSegment = await segmentMember(env, path);
    if (inSegment === undefined) return reply(502, { message: 'Could not read the contact\'s segments.' });
    if (!inSegment) return reply(200, { message: 'Not a newsletter contact.' });
    const deleted = await resend(env, 'DELETE', path);
    if (!deleted.ok && deleted.status !== 404) return reply(502, { message: 'Email service did not delete the contact.' });
    return reply(200, { message: 'Deleted.' });
  } catch {
    return reply(502, { message: 'Email service unreachable.' });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const base = url.origin;
    switch (url.pathname) {
      case '/api/newsletter/subscribe': return subscribe(request, env, base);
      case '/newsletter/confirm': return confirm(request, env, url);
      case '/api/newsletter/preferences': return preferences(request, env);
      case '/api/newsletter/send': return send(request, env);
      case '/api/newsletter/experience': return experience(request, env);
      case '/api/newsletter/email': return direct(request, env);
      case '/api/newsletter/resend-events': return resendEvents(request, env);
      default: return new Response(JSON.stringify({ message: 'Not found.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    }
  },
};
