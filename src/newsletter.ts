/**
 * "Email updates" on the home page: the sign-up form, and the same form in
 * preferences mode when the welcome email's link opens the page.
 *
 * The "Send me:" fieldset holds two separate opt-ins: project releases (ticked by
 * default) and experience updates (never pre-ticked). At least one must be ticked.
 *
 * A project subscription covers every project unless the visitor narrows it with the page's
 * own topic filter (src/topics.ts): the projects whose tiles the filter keeps are the
 * ones emailed, the same OR match the filter shows. Only the projects that ship
 * releases (tiles marked `data-newsletter-project`) count.
 *
 * Preferences mode: the link's fragment, `#newsletter-manage=<token>`, carries a signed
 * token that names one address. The script takes it out of the address bar at once,
 * then the form reads that subscription, saves a new choice from the filter, or removes
 * the address. The token never reaches a server but the Worker.
 *
 * The form ships with `hidden` and stays hidden until NEWSLETTER_API (in
 * newsletter-api.ts) names the deployed newsletter Worker, so nothing on the page offers
 * a sign-up that cannot work. With scripting off it also stays hidden.
 */
import { icon } from './icons.js';
import { sharedVerification } from './turnstile.js';
import { NEWSLETTER_API, chosenKinds, preferences, subscribe, type NewsletterKind } from './newsletter-api.js';
import { TOPIC_FILTER_CHANGE, matchesSelection, parseTopicsParam, topicsOf, type TopicFilterChange } from './topics.js';

type Tone = 'wait' | 'ok' | 'error';
const TONE_ICON: Record<Tone, Parameters<typeof icon>[0]> = {
  wait: 'circle-notch',
  ok: 'circle-check',
  error: 'circle-exclamation',
};
const MANAGE_PREFIX = '#newsletter-manage=';
const NO_KIND = 'Choose at least one kind of update: project releases, experience updates, or both.';
const NO_MATCH = 'None of the projects that send releases match the topics you chose. Clear topics to get every project.';

const form = document.querySelector<HTMLFormElement>('#newsletter-form');
const status = document.querySelector<HTMLElement>('#newsletter-status');

/** "QPU", "KeyQuorum and QPU", "Flinstone Kernel, KeyQuorum and QPU". */
const joined = (names: string[]) => names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

if (form && status && NEWSLETTER_API) {
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const remove = form.querySelector<HTMLButtonElement>('[data-newsletter-remove]');
  const scope = form.querySelector<HTMLElement>('[data-newsletter-scope]');
  const current = form.querySelector<HTMLElement>('[data-newsletter-current]');
  const projectsBox = form.querySelector<HTMLInputElement>('input[name="kind-projects"]')!;
  const experienceBox = form.querySelector<HTMLInputElement>('input[name="kind-experience"]')!;
  const kindsBox = form.querySelector<HTMLElement>('[data-newsletter-kinds]')!;
  const kindsFields = [projectsBox, experienceBox];
  const kinds = (): NewsletterKind[] => chosenKinds(projectsBox.checked, experienceBox.checked);
  const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-newsletter-project]'));
  const nameOf = (tile: HTMLElement) =>
    document.getElementById(tile.getAttribute('aria-labelledby') ?? '')?.textContent?.trim() || (tile.dataset.newsletterProject ?? '');
  const nameById = new Map(tiles.map(tile => [tile.dataset.newsletterProject ?? '', nameOf(tile)]));

  // The filter announces each change; before its first one, the shared link's selection counts.
  let selected = new Set(parseTopicsParam(window.location.search));
  /** Project ids to email: `undefined` is every project; an empty list matches nothing. */
  const choice = (): string[] | undefined => selected.size === 0
    ? undefined
    : tiles.filter(tile => matchesSelection(topicsOf(tile), selected)).map(tile => tile.dataset.newsletterProject ?? '');

  // Server text goes in as text, never as markup.
  const notice = (text: string, tone?: Tone) => {
    if (tone === undefined) {
      status.textContent = text;
      delete status.dataset.tone;
      return;
    }
    const words = document.createElement('span');
    words.textContent = text;
    status.innerHTML = icon(TONE_ICON[tone]);
    status.append(words);
    status.dataset.tone = tone;
  };

  const manageToken = window.location.hash.startsWith(MANAGE_PREFIX) ? window.location.hash.slice(MANAGE_PREFIX.length) : '';
  const verification = manageToken ? undefined : sharedVerification();
  let sending = false;
  let removed = false;
  // In preferences mode: whether the current choice has been read. Until it has, the
  // button reads it again; the token stays here once it has left the address bar.
  let loaded = false;
  let loadSubscription: (() => Promise<void>) | undefined;
  let address = '';
  const showCurrent = (all: boolean | undefined, projects: string[] | undefined, experience: boolean | undefined) => {
    if (!current || !address) return;
    const names = (projects ?? []).map(id => nameById.get(id) ?? id);
    const releases = all ? 'releases from every project' : names.length ? `releases from ${joined(names)}` : '';
    const parts = [releases, experience ? 'experience updates' : ''].filter(Boolean);
    current.textContent = `Updates for ${address}: ${parts.length ? parts.join(' and ') : 'none'}.`;
    current.hidden = false;
  };
  const refresh = () => {
    button.disabled = removed || sending || (!manageToken && verification?.state !== 'ready');
    if (remove) remove.disabled = removed || sending;
  };

  const describe = () => {
    if (!scope) return;
    if (!projectsBox.checked) {
      scope.textContent = 'Project releases are off, so the topics above do not matter.';
      return;
    }
    const projects = choice();
    const verb = manageToken ? 'Saving gives you' : 'You will get';
    scope.textContent = projects === undefined
      ? `${verb} releases from every project. To get only some, choose topics in Filter by topic above.`
      : projects.length === 0
        ? NO_MATCH
        : `${verb} releases from ${joined(projects.map(id => nameById.get(id) ?? id))}, the projects that match the topics you chose above.`;
  };
  document.addEventListener(TOPIC_FILTER_CHANGE, event => {
    selected = new Set((event as CustomEvent<TopicFilterChange>).detail.selected);
    describe();
  });
  describe();
  const kindChange = () => {
    describe();
    if (!kinds().length) return;
    kindsBox.removeAttribute('aria-describedby');
    if (status.textContent?.includes(NO_KIND)) notice('Ready to subscribe.');
  };
  projectsBox.addEventListener('change', kindChange);
  experienceBox.addEventListener('change', kindChange);

  form.hidden = false;

  if (manageToken) {
    // Out of the address bar, history and any link shared from here.
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#newsletter-form`);
    for (const part of Array.from(form.querySelectorAll<HTMLElement>('[data-newsletter-signup]'))) {
      part.hidden = true;
      for (const input of Array.from(part.querySelectorAll<HTMLInputElement>('input'))) input.disabled = true;
    }
    button.textContent = 'Save my choice';
    if (remove) remove.hidden = false;
    form.scrollIntoView({ block: 'start' });
    const load = async () => {
      notice('Loading your subscription…', 'wait');
      sending = true;
      // The boxes show defaults until the stored choice arrives, so they stay locked until then.
      kindsFields.forEach(box => { box.disabled = true; });
      refresh();
      const result = await preferences(manageToken, 'read');
      sending = false;
      if (!result.ok) {
        // A timeout, 429 or 5xx can be tried again with the same link; an expired link
        // or a removed address cannot.
        if (result.retry) {
          button.textContent = 'Try again';
          notice(`${result.message} Press Try again to reload your subscription.`, 'error');
        } else {
          removed = true;
          notice(result.message, 'error');
        }
        refresh();
        return;
      }
      kindsFields.forEach(box => { box.disabled = false; });
      loaded = true;
      button.textContent = 'Save my choice';
      address = result.email ?? '';
      showCurrent(result.all, result.projects, result.experience);
      projectsBox.checked = result.all === true || (result.projects?.length ?? 0) > 0;
      experienceBox.checked = result.experience === true;
      describe();
      notice('Choose what to get, and topics above if you want only some projects, then save.');
      refresh();
    };
    void load();
    loadSubscription = load;
    remove?.addEventListener('click', async () => {
      if (sending || removed) return;
      sending = true;
      refresh();
      notice('Removing your address…', 'wait');
      const result = await preferences(manageToken, 'delete');
      sending = false;
      removed = result.ok;
      notice(result.message, result.ok ? 'ok' : 'error');
      if (result.ok && current) current.hidden = true;
      refresh();
    });
  } else {
    verification?.onChange(state => {
      refresh();
      if (sending) return;
      if (state === 'ready' && /^(Loading verification|Verification expired)/.test(status.textContent ?? '')) notice('Ready to subscribe.');
      if (state === 'expired') notice('Verification expired. Please verify again in the contact form above.', 'error');
      if (state === 'unavailable') notice('Verification unavailable. Please try again later.', 'error');
    });
    if (!verification) notice('Verification could not load. Please try again later.', 'error');
  }
  refresh();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || removed) return;
    if (manageToken && !loaded) { await loadSubscription?.(); return; }
    if (!form.reportValidity()) return;
    const chosen = kinds();
    if (!chosen.length) {
      kindsBox.setAttribute('aria-describedby', status.id);
      notice(NO_KIND, 'error');
      projectsBox.focus();
      return;
    }
    const projects = chosen.includes('projects') ? choice() : undefined;
    if (projects?.length === 0) { notice(NO_MATCH, 'error'); return; }
    if (manageToken) {
      sending = true;
      refresh();
      notice('Saving your choice…', 'wait');
      try {
        const result = await preferences(manageToken, 'save', projects, chosen);
        notice(result.message, result.ok ? 'ok' : 'error');
        if (result.ok) showCurrent(result.all, result.projects, result.experience);
      } finally { sending = false; refresh(); }
      return;
    }
    if (!verification || verification.state !== 'ready') return;
    const email = new FormData(form).get('email');
    sending = true;
    refresh();
    notice('Signing you up…', 'wait');
    try {
      const token = await verification.take();
      const result = token
        ? await subscribe(String(email ?? ''), token, projects, chosen)
        : { ok: false, message: 'Verification expired. Please verify again in the contact form above.' };
      notice(result.message, result.ok ? 'ok' : 'error');
      if (result.ok) { form.reset(); describe(); }
    } finally { sending = false; refresh(); }
  });
}
export {};
