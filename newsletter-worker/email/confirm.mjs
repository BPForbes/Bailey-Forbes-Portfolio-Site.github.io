/** The confirmation email sent when someone signs up. */
import { shell, style } from './legacy-shell.mjs';

export const confirmTemplate = {
  alias: 'newsletter-confirm',
  resend: true,
  name: 'Newsletter: confirm subscription',
  subject: 'Confirm your subscription to Bailey Forbes project updates',
  variables: [
    { key: 'CONFIRM_URL', type: 'string' },
    { key: 'PROJECTS', type: 'string', fallback_value: 'every one of Bailey Forbes\'s projects' },
  ],
  html: shell(
    'Confirm your subscription',
    `<p style="${style.text}">Someone, hopefully you, asked to get emails from bailey-forbes.com about releases of {{{PROJECTS}}}.</p>
<p style="${style.text}"><a style="${style.button}" href="{{{CONFIRM_URL}}}">Confirm subscription</a></p>
<p style="${style.text}">The link works for 48 hours.</p>`,
    'If this was not you, ignore this email. Your address is not stored, and nothing is sent unless it is confirmed.',
  ),
  text: [
    'Someone, hopefully you, asked to get emails from bailey-forbes.com about releases of {{{PROJECTS}}}.',
    '',
    'Confirm within 48 hours: {{{CONFIRM_URL}}}',
    '',
    'If this was not you, ignore this email. Your address is not stored, and nothing is sent unless it is confirmed.',
  ].join('\n'),
};
