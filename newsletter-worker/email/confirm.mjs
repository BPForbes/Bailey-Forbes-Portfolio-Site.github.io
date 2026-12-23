/** The confirmation email sent when someone signs up. */
import { page, button } from './parts.mjs';
import { closing, mutedLine, opening, paragraph, textFooter, urlLine } from './prose.mjs';
import { ALL_PROJECTS_UPDATES } from './tokens.mjs';

const SUBJECT = 'Confirm your subscription to Bailey Forbes updates';
const PREHEADER = 'Confirm your address to get updates. The link works for 48 hours.';
const REASON = 'If this was not you, ignore this email. Your address is not stored, and nothing is sent unless it is confirmed.';
const ASK = 'Someone, hopefully you, asked to get emails from bailey-forbes.com about {{{UPDATES}}}.';
const EXPIRY = 'The link works for 48 hours.';

export const confirmTemplate = {
  alias: 'newsletter-confirm',
  resend: true,
  name: 'Newsletter: confirm subscription',
  subject: SUBJECT,
  // PROJECTS is no longer in the wording; it stays declared for callers and published templates that pass it.
  variables: [
    { key: 'CONFIRM_URL', type: 'string' },
    { key: 'PROJECTS', type: 'string', fallback_value: 'every one of Bailey Forbes\'s projects' },
    { key: 'UPDATES', type: 'string', fallback_value: ALL_PROJECTS_UPDATES },
    // The "Your choice" block (email/choice.mjs), built and escaped by the Worker. Empty for
    // callers that do not pass it, so templates published before it still read the same.
    { key: 'CHOICE_HTML', type: 'string', fallback_value: '' },
    { key: 'CHOICE_TEXT', type: 'string', fallback_value: '' },
  ],
  html: page({
    title: SUBJECT,
    preheaderText: PREHEADER,
    body: [
      opening('Confirm your subscription'),
      paragraph(ASK),
      '{{{CHOICE_HTML}}}',
      button('Confirm subscription', '{{{CONFIRM_URL}}}'),
      mutedLine(EXPIRY),
      urlLine('{{{CONFIRM_URL}}}'),
      closing(REASON),
    ].join(''),
  }),
  text: [
    PREHEADER,
    '',
    'Confirm your subscription',
    '',
    ASK,
    '',
    '{{{CHOICE_TEXT}}}Confirm subscription: {{{CONFIRM_URL}}}',
    '',
    EXPIRY,
    '',
    textFooter(REASON),
  ].join('\n'),
};
