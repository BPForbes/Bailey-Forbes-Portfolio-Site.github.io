/** The welcome email sent after a subscription is confirmed. */
import { page, button } from './parts.mjs';
import { closing, inlineLink, mutedLine, opening, paragraph, textFooter } from './prose.mjs';
import { ALL_PROJECTS_UPDATES } from './tokens.mjs';

const SUBJECT = 'You are subscribed to Bailey Forbes project updates';
const PREHEADER = 'You are subscribed. Here is what to expect and how to change it.';
const REASON = 'Every update has a link to unsubscribe.';
const WHAT_COUNTS = ': a new version on its main branch, or an update marked for the newsletter.';
const FILTER = 'That link opens the site\'s topic filter, where you can narrow the emails to the projects you care about or remove your address. It works for 30 days.';

const expect = (site) => `Thanks for confirming. You will get an email from ${site} about {{{UPDATES}}}${WHAT_COUNTS}`;

export const welcomeTemplate = {
  alias: 'newsletter-welcome',
  resend: true,
  name: 'Newsletter: welcome',
  subject: SUBJECT,
  // PROJECTS is no longer in the wording; it stays declared for callers and published templates that pass it.
  variables: [
    { key: 'PREFERENCES_URL', type: 'string' },
    { key: 'PROJECTS', type: 'string', fallback_value: 'every one of Bailey Forbes\'s projects' },
    { key: 'UPDATES', type: 'string', fallback_value: ALL_PROJECTS_UPDATES },
  ],
  html: page({
    title: SUBJECT,
    preheaderText: PREHEADER,
    body: [
      opening('You are subscribed'),
      paragraph(expect(inlineLink('bailey-forbes.com', 'https://bailey-forbes.com/home/'))),
      button('Change what you get', '{{{PREFERENCES_URL}}}'),
      mutedLine(FILTER),
      closing(REASON),
    ].join(''),
  }),
  text: [
    PREHEADER,
    '',
    'You are subscribed',
    '',
    expect('bailey-forbes.com'),
    '',
    'Change what you get: {{{PREFERENCES_URL}}}',
    '',
    FILTER,
    '',
    textFooter(REASON),
  ].join('\n'),
};
