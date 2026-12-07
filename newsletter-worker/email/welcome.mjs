/** The welcome email sent after a subscription is confirmed. */
import { shell, style, SITE } from './legacy-shell.mjs';

export const welcomeTemplate = {
  alias: 'newsletter-welcome',
  resend: true,
  name: 'Newsletter: welcome',
  subject: 'You are subscribed to Bailey Forbes project updates',
  variables: [
    { key: 'PREFERENCES_URL', type: 'string' },
    { key: 'PROJECTS', type: 'string', fallback_value: 'every one of Bailey Forbes\'s projects' },
  ],
  html: shell(
    'You are subscribed',
    `<p style="${style.text}">Thanks for confirming. You will get an email from ${SITE} about releases of {{{PROJECTS}}}: a new version on its main branch, or an update marked for the newsletter.</p>
<p style="${style.text}"><a style="${style.button}" href="{{{PREFERENCES_URL}}}">Change what you get</a></p>
<p style="${style.text}">That link opens the site's topic filter, where you can narrow the emails to the projects you care about or remove your address. It works for 30 days.</p>`,
    'Every update has a link to unsubscribe.',
  ),
  text: [
    'Thanks for confirming. You will get an email from bailey-forbes.com about releases of {{{PROJECTS}}}: a new version on its main branch, or an update marked for the newsletter.',
    '',
    'Change what you get, or remove your address, with the site\'s topic filter (the link works for 30 days): {{{PREFERENCES_URL}}}',
    '',
    'Every update has a link to unsubscribe.',
  ].join('\n'),
};
