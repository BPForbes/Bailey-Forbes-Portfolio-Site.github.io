/**
 * "Email updates" on the home page: the sign-up form, and the same form in
 * preferences mode when the welcome email's link opens the page.
 *
 * The "Send me:" fieldset holds two separate opt-ins: project releases (ticked by
 * default) and experience updates (never pre-ticked). At least one must be ticked.
 *
 * A subscription covers every project and every role unless the reader narrows it with
 * the "Newsletter topics" boxes under "Send me:". They list the topics present on the
 * page and copy the page's topic filter (src/topics.ts) until the reader changes one;
 * "Match my filter" copies it again (src/newsletter-mirror.ts). The projects and roles
 * emailed are those tagged with any chosen topic, the same OR match the filter shows.
 * The "Projects" group adds single projects by name to whatever the topics match; it
 * never follows the filter and does not narrow roles. Each group is its own disclosure.
 * Only the projects that ship releases (tiles marked `data-newsletter-project`) and the
 * experience entries (`article[id^="role-"]`) count. This form never writes the filter:
 * it only listens to `topicfilterchange`.
 *
 * Preferences mode: the link's fragment, `#newsletter-manage=<token>`, carries a signed
 * token that names one address. The script takes it out of the address bar at once,
 * then the form reads that subscription (starting the topic boxes from the topics the
 * token carries, else from the filter), saves a new choice, or removes the address. The token never reaches a server but the Worker.
 *
 * The form ships with `hidden` and stays hidden until NEWSLETTER_API (in
 * newsletter-api.ts) names the deployed newsletter Worker, so nothing on the page offers
 * a sign-up that cannot work. With scripting off it also stays hidden.
 */
import { icon } from './icons.js';
import { openPanelOf } from './picker.js';
import { setOff, sharedVerification } from './turnstile.js';
import { NEWSLETTER_API, choiceRowsOf, freshManageToken, chosenKinds, preferences, subscribe, type NewsletterChoice, type PreferencesResult, type NewsletterKind } from './newsletter-api.js';
import { canonicalTopics, matchingIds, mirrorMatches, mirrorOnEdit, mirrorOnFilter, mirrorReset, projectChoice, restoredTicks, type Mirror, type Tagged } from './newsletter-mirror.js';
import { TOPICS, TOPIC_FILTER_CHANGE, TOPIC_KIND_LABELS, parseTopicsParam, presentTopics, topicById, topicsOf, type TopicFilterChange, type TopicKind } from './topics.js';

type Tone = 'wait' | 'ok' | 'error';
const TONE_ICON: Record<Tone, Parameters<typeof icon>[0]> = {
  wait: 'circle-notch',
  ok: 'circle-check',
  error: 'circle-exclamation',
};
const MANAGE_PREFIX = '#newsletter-manage=';
const NO_KIND = 'Choose at least one kind of update: project releases, experience updates, or both.';
const NO_MATCH = 'None of the projects that send releases match the topics you chose. Tick a project by name, or untick newsletter topics to get every project.';
const NO_ROLE_MATCH = 'None of the roles in Experience match the topics you chose. Untick newsletter topics to get every role.';
/** The newsletter's heading for each topic group; "Practices" reads better than the filter's "Practice" here. */
const GROUP_LABELS: Readonly<Record<TopicKind, string>> = { ...TOPIC_KIND_LABELS, practice: 'Practices' };
const FOLLOWING = 'Languages, platforms and practices follow Filter by topic above until you change one.';
const STOPPED = 'You changed the topics, so they no longer follow Filter by topic. Match my filter copies it again.';
const PROJECTS_OFF = 'Tick Project releases to choose';

const form = document.querySelector<HTMLFormElement>('#newsletter-form');
const status = document.querySelector<HTMLElement>('#newsletter-status');

/** "QPU", "KeyQuorum and QPU", "Flinstone Kernel, KeyQuorum and QPU". */
const joined = (names: readonly string[]) => names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

const countText = (count: number) => count ? `${count} chosen` : '';
const chosenIn = (boxes: readonly HTMLInputElement[]) => boxes.filter(box => box.checked).map(box => box.value);

/** A closed native disclosure with the site's chevron, a label and a live count. */
function disclosureOf(label: string): { details: HTMLDetailsElement; count: HTMLElement } {
  const details = document.createElement('details');
  details.className = 'newsletter-topics-disclosure';
  const summary = document.createElement('summary');
  summary.className = 'newsletter-topics-summary';
  const toggle = document.createElement('span');
  toggle.className = 'disclosure-toggle';
  toggle.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.textContent = label;
  const count = document.createElement('span');
  count.className = 'newsletter-topics-count';
  summary.append(toggle, text, count);
  details.append(summary);
  return { details, count };
}

/** One collapsible group of the picker. */
interface PickerGroup {
  readonly details: HTMLDetailsElement;
  readonly count: HTMLElement;
  readonly boxes: readonly HTMLInputElement[];
}

function pickerGroup(label: string, name: string, options: readonly { id: string; label: string }[]): PickerGroup {
  const { details, count } = disclosureOf(label);
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'kinds newsletter-topic-group';
  // The summary shows the name; the legend gives it to assistive technology with each box.
  const legend = document.createElement('legend');
  legend.className = 'visually-hidden';
  legend.textContent = label;
  fieldset.append(legend);
  const boxes = options.map(option => {
    const row = document.createElement('label');
    row.className = 'consent';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.name = name;
    box.value = option.id;
    box.autocomplete = 'off';
    const text = document.createElement('span');
    text.textContent = option.label;
    row.append(box, text);
    fieldset.append(row);
    return box;
  });
  details.append(fieldset);
  return { details, count, boxes };
}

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
  const projectItems: Tagged[] = tiles.map(tile => ({ id: tile.dataset.newsletterProject ?? '', topics: topicsOf(tile) }));
  const roleItems: Tagged[] = Array.from(document.querySelectorAll<HTMLElement>('article[id^="role-"][data-filter-item]'))
    .map(entry => ({ id: entry.id, topics: topicsOf(entry) }));

  // Only topics something on the page carries are offered, as in the filter.
  const counts = presentTopics(document);
  const present = TOPICS.filter(topic => counts.has(topic.id));
  // The filter announces each change; before its first one, the shared link's selection counts.
  let filter = parseTopicsParam(window.location.search).filter(id => counts.has(id));
  let mirror: Mirror = mirrorReset(filter);

  // The "Newsletter topics" picker: built here, so without script there is none.
  const picker = form.querySelector<HTMLElement>('[data-newsletter-topics]');
  const topicGroups: PickerGroup[] = [];
  let projectGroup: PickerGroup | undefined;
  let topicCount: HTMLElement | undefined;
  let mirrorNote: HTMLElement | undefined;
  let matchButton: HTMLButtonElement | undefined;
  let disclosure: HTMLDetailsElement | undefined;
  if (picker && (present.length || tiles.length)) {
    const outer = disclosureOf('Newsletter topics');
    disclosure = outer.details;
    disclosure.open = filter.length > 0;
    topicCount = outer.count;
    const body = document.createElement('div');
    body.className = 'newsletter-topics-body';
    for (const kind of Object.keys(GROUP_LABELS) as TopicKind[]) {
      const ofKind = present.filter(topic => topic.kind === kind);
      if (ofKind.length) topicGroups.push(pickerGroup(GROUP_LABELS[kind], 'newsletter-topic', ofKind));
    }
    if (tiles.length) {
      projectGroup = pickerGroup('Projects', 'newsletter-project', projectItems.map(({ id }) => ({ id, label: nameById.get(id) ?? id })));
    }
    body.append(...[...topicGroups, ...(projectGroup ? [projectGroup] : [])].map(group => group.details));
    disclosure.append(body);
    mirrorNote = document.createElement('p');
    mirrorNote.className = 'source-note';
    matchButton = document.createElement('button');
    matchButton.type = 'button';
    matchButton.className = 'btn btn-ghost';
    matchButton.textContent = 'Match my filter';
    // Outside the disclosure, so whether the boxes still follow the filter shows while it is closed.
    picker.append(disclosure, mirrorNote, matchButton);
    picker.hidden = false;
  }
  const topicBoxes = topicGroups.flatMap(group => group.boxes);
  const projectBoxes = projectGroup?.boxes ?? [];
  const groups = () => [...topicGroups, ...(projectGroup ? [projectGroup] : [])];
  /** Project ids ticked by name. They count only while "Project releases" is ticked. */
  const ticked = (): string[] => projectsBox.checked ? chosenIn(projectBoxes) : [];
  /** Project ids to email: `undefined` is every project; an empty list matches nothing. */
  const choice = (): string[] | undefined => projectChoice(projectItems, mirror.selected, ticked());
  /** Role ids to email: `undefined` is every role. Projects ticked by name do not narrow roles. */
  const roleChoice = (): string[] | undefined => matchingIds(roleItems, mirror.selected);

  // Locked while a stored subscription is being read (preferences mode).
  let locked = false;
  /** Show the choice: ticks, each group's count, the following/stopped line, the button. */
  const renderTopics = () => {
    const chosen = new Set(mirror.selected);
    for (const box of topicBoxes) { box.checked = chosen.has(box.value); box.disabled = locked; }
    for (const box of projectBoxes) box.disabled = locked || !projectsBox.checked;
    for (const group of topicGroups) group.count.textContent = countText(chosenIn(group.boxes).length);
    if (projectGroup) projectGroup.count.textContent = projectsBox.checked ? countText(ticked().length) : PROJECTS_OFF;
    if (topicCount) topicCount.textContent = countText(chosen.size + ticked().length);
    if (mirrorNote) mirrorNote.textContent = mirror.edited ? STOPPED : FOLLOWING;
    if (matchButton) matchButton.disabled = mirrorMatches(mirror, filter);
  };
  /** Open every group that holds a tick, so a choice made elsewhere is not hidden. */
  const openChosen = () => {
    for (const group of groups()) if (chosenIn(group.boxes).length) group.details.open = true;
  };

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

  // `let`: a save answers with a fresh token that carries the saved topics, used from then on.
  let manageToken = window.location.hash.startsWith(MANAGE_PREFIX) ? window.location.hash.slice(MANAGE_PREFIX.length) : '';
  // After a save, a link with that fresh token, so the reader can come back to this choice.
  let nextLink: HTMLElement | undefined;
  const offerNextLink = (token: string) => {
    if (!current) return;
    if (!nextLink) {
      nextLink = document.createElement('p');
      nextLink.className = 'source-note';
      current.after(nextLink);
    }
    const link = document.createElement('a');
    link.href = `${window.location.pathname}${window.location.search}${MANAGE_PREFIX}${token}`;
    link.textContent = 'Change my newsletter choice';
    nextLink.replaceChildren('Links in earlier emails open your choice as it was when they were sent. To start from this choice next time, bookmark this link: ', link, '.');
  };
  const verification = manageToken ? undefined : sharedVerification();
  let sending = false;
  let removed = false;
  // In preferences mode: whether the current choice has been read. Until it has, the
  // button reads it again; the token stays here once it has left the address bar.
  let loaded = false;
  let loadSubscription: (() => Promise<void>) | undefined;
  let address = '';
  const showCurrent = (result: PreferencesResult) => {
    if (!current || !address) return;
    const { all, projects, experience } = result;
    const names = (projects ?? []).map(id => nameById.get(id) ?? id);
    const releases = all ? 'releases from every project' : names.length ? `releases from ${joined(names)}` : '';
    const parts = [releases, experience ? 'experience updates' : ''].filter(Boolean);
    // The same Topics / Experience / Projects rows the confirm and welcome emails show.
    const rows = choiceRowsOf(result).map(([label, value]) => `${label}: ${value}`).join('; ');
    current.textContent = `Updates for ${address}: ${parts.length ? parts.join(' and ') : 'none'}.${rows ? ` Your choice: ${rows}.` : ''}`;
    current.hidden = false;
  };
  const refresh = () => {
    setOff(button, removed || sending || (!manageToken && verification?.state !== 'ready'));
    if (remove) remove.disabled = removed || sending;
  };

  const describe = () => {
    if (!scope) return;
    const chosen = kinds();
    if (!chosen.length) {
      scope.textContent = 'Nothing is ticked yet: choose project releases, experience updates, or both.';
      return;
    }
    const wantsProjects = chosen.includes('projects');
    const wantsExperience = chosen.includes('experience');
    const verb = manageToken ? 'Saving gives you' : 'You will get';
    const byName = ticked().length > 0;
    if (!mirror.selected.length && byName) {
      const names = joined((choice() ?? []).map(id => nameById.get(id) ?? id));
      scope.textContent = `${verb} releases from ${names}${wantsExperience ? ', and experience updates' : ''}.`;
      return;
    }
    if (!mirror.selected.length) {
      const parts = [wantsProjects ? 'releases from every project' : '', wantsExperience ? 'experience updates' : ''].filter(Boolean);
      scope.textContent = `${verb} ${parts.join(' and ')}. To get only some, choose newsletter topics${wantsProjects ? ' or projects' : ''} below.`;
      return;
    }
    const projects = wantsProjects ? choice() : undefined;
    const roles = wantsExperience ? roleChoice() : undefined;
    const misses = [projects?.length === 0 ? NO_MATCH : '', roles?.length === 0 ? NO_ROLE_MATCH : ''].filter(Boolean);
    if (misses.length) {
      scope.textContent = misses.join(' ');
      return;
    }
    const what = wantsProjects && wantsExperience ? 'Project releases and experience updates' : wantsProjects ? 'Project releases' : 'Experience updates';
    const labels = mirror.selected.map(id => topicById(id)?.label ?? id).join(' or ');
    const parts = [
      projects ? `releases from ${joined(projects.map(id => nameById.get(id) ?? id))}` : '',
      roles ? `changes to ${roles.length} ${roles.length === 1 ? 'role' : 'roles'}` : '',
    ].filter(Boolean);
    scope.textContent = `${what} tagged ${labels}${byName ? ', plus the projects you ticked' : ''}: ${parts.join('; ')}.`;
  };
  // Listen only: nothing here dispatches the event or writes the URL.
  document.addEventListener(TOPIC_FILTER_CHANGE, event => {
    filter = canonicalTopics((event as CustomEvent<TopicFilterChange>).detail.selected);
    mirror = mirrorOnFilter(mirror, filter);
    renderTopics();
    describe();
  });
  for (const box of topicBoxes) {
    box.addEventListener('change', () => {
      mirror = mirrorOnEdit(mirror, box.value, box.checked);
      // Back on the filter's selection by hand: follow it again, so the button never dead-ends.
      if (mirrorMatches(mirror, filter)) mirror = mirrorReset(filter);
      renderTopics();
      describe();
    });
  }
  matchButton?.addEventListener('click', () => {
    mirror = mirrorReset(filter);
    renderTopics();
    describe();
    // A box inside a closed disclosure cannot take focus, so open it first.
    if (disclosure) disclosure.open = true;
    openChosen();
    const first = topicGroups.find(group => chosenIn(group.boxes).length) ?? topicGroups[0];
    if (first) first.details.open = true;
    (first?.boxes.find(box => box.checked) ?? first?.boxes[0])?.focus();
  });
  for (const box of projectBoxes) {
    box.addEventListener('change', () => {
      renderTopics();
      describe();
    });
  }
  renderTopics();
  openChosen();
  describe();
  const kindChange = () => {
    renderTopics();
    describe();
    if (!kinds().length) return;
    kindsBox.removeAttribute('aria-describedby');
    if (status.textContent?.includes(NO_KIND)) notice('Ready to subscribe.');
  };
  projectsBox.addEventListener('change', kindChange);
  experienceBox.addEventListener('change', kindChange);

  form.hidden = false;
  // Every e-mail links here. The picker passed the form by while it was hidden.
  // After Back or a reload, what the visitor had open wins.
  if (!manageToken && window.location.hash === '#newsletter-form' && !Array.isArray(window.history.state?.open)) {
    openPanelOf(form);
    form.scrollIntoView({ block: 'start' });
  }

  if (manageToken) {
    // Out of the address bar, history and any link shared from here.
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#newsletter-form`);
    for (const part of Array.from(form.querySelectorAll<HTMLElement>('[data-newsletter-signup]'))) {
      part.hidden = true;
      for (const input of Array.from(part.querySelectorAll<HTMLInputElement>('input'))) input.disabled = true;
    }
    button.textContent = 'Save my choice';
    if (remove) remove.hidden = false;
    // The form is behind its radio button until something chooses it.
    openPanelOf(form);
    form.scrollIntoView({ block: 'start' });
    const load = async () => {
      notice('Loading your subscription…', 'wait');
      sending = true;
      // The boxes show defaults until the stored choice arrives, so they stay locked until then.
      kindsFields.forEach(box => { box.disabled = true; });
      locked = true;
      renderTopics();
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
      locked = false;
      projectsBox.checked = result.all === true || (result.projects?.length ?? 0) > 0;
      experienceBox.checked = result.experience === true;
      // The manage link carries the topics chosen at sign-up; without them, start from the filter.
      const stored = canonicalTopics(result.topics ?? []).filter(id => counts.has(id));
      const names = new Set(restoredTicks(projectItems, stored, result.projects ?? [], result.all === true));
      for (const box of projectBoxes) box.checked = names.has(box.value);
      // Projects ticked by name are a stored choice too, so the filter must not add to them.
      mirror = stored.length || names.size ? { selected: stored, edited: !mirrorMatches({ selected: stored, edited: false }, filter) } : mirrorReset(filter);
      renderTopics();
      // A restored choice arrives after the open state was set from the filter, so show it.
      if ((stored.length || names.size) && disclosure) disclosure.open = true;
      openChosen();
      loaded = true;
      button.textContent = 'Save my choice';
      address = result.email ?? '';
      showCurrent(result);
      describe();
      notice('Choose what to get, and newsletter topics or projects if you want only some, then save.');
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
      // The address is gone, so a link to change its choice would only fail.
      if (result.ok) nextLink?.remove();
      refresh();
    });
  } else {
    verification?.onChange(state => {
      refresh();
      if (sending) return;
      if (state === 'ready' && /^(Loading verification|Verification expired)/.test(status.textContent ?? '')) notice('Ready to subscribe.');
      if (state === 'expired') notice('Verification expired. Please do the robot check again.', 'error');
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
    const roles = chosen.includes('experience') ? roleChoice() : undefined;
    if (roles?.length === 0) { notice(NO_ROLE_MATCH, 'error'); return; }
    const request: NewsletterChoice = { kinds: chosen, topics: mirror.selected, projects, roles };
    if (manageToken) {
      sending = true;
      refresh();
      notice('Saving your choice…', 'wait');
      try {
        const result = await preferences(manageToken, 'save', request);
        notice(result.message, result.ok ? 'ok' : 'error');
        if (result.ok) {
          showCurrent(result);
          const fresh = freshManageToken(result);
          if (fresh) { manageToken = fresh; offerNextLink(fresh); }
        }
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
        ? await subscribe(String(email ?? ''), token, request)
        : { ok: false, message: 'Verification expired. Please do the robot check again.' };
      notice(result.message, result.ok ? 'ok' : 'error');
      if (result.ok) { form.reset(); mirror = mirrorReset(filter); renderTopics(); describe(); }
    } finally { sending = false; refresh(); }
  });
}
export {};
