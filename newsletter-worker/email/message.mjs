/** A plain message from the site, sent directly through the Worker. */
import { shell, style, SITE } from './legacy-shell.mjs';

export const messageTemplate = {
  alias: 'newsletter-message',
  resend: true,
  name: 'Newsletter: plain message',
  subject: 'Message from bailey-forbes.com',
  variables: [
    { key: 'HEADING', type: 'string', fallback_value: 'A message from bailey-forbes.com' },
    { key: 'MESSAGE', type: 'string' },
  ],
  html: shell(
    '{{{HEADING}}}',
    `<p style="${style.text}">{{{MESSAGE}}}</p>`,
    `Sent from ${SITE}.`,
  ),
  text: ['{{{HEADING}}}', '', '{{{MESSAGE}}}', '', 'Sent from bailey-forbes.com.'].join('\n'),
};
