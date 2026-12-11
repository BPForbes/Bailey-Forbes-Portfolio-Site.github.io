/** A plain message from the site, sent directly through the Worker. */
import { page } from './parts.mjs';
import { closing, opening, paragraph, textFooter } from './prose.mjs';
import { FONTS, LIGHT } from './tokens.mjs';

const REASON = 'Sent from bailey-forbes.com.';
const SIGN_OFF = 'Bailey';

const signOff = () => `<p class="tx" style="margin:0;font-family:${FONTS.display};font-size:17px;line-height:1.4;font-weight:600;color:${LIGHT.text}">${SIGN_OFF}</p>`;

export const messageTemplate = {
  alias: 'newsletter-message',
  resend: true,
  name: 'Newsletter: plain message',
  subject: 'Message from bailey-forbes.com',
  variables: [
    { key: 'HEADING', type: 'string', fallback_value: 'A message from bailey-forbes.com' },
    { key: 'MESSAGE', type: 'string' },
  ],
  html: page({
    title: '{{{HEADING}}}',
    preheaderText: '{{{HEADING}}}',
    body: [
      opening('{{{HEADING}}}'),
      paragraph('{{{MESSAGE}}}', 'white-space:pre-line;'),
      signOff(),
      closing(REASON),
    ].join(''),
  }),
  text: ['{{{HEADING}}}', '', '{{{HEADING}}}', '', '{{{MESSAGE}}}', '', SIGN_OFF, '', textFooter(REASON)].join('\n'),
};
