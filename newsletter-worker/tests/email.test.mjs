import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from '../email/escape.mjs';
import { DARK, FONTS, LIGHT, MARK_URL, MARK_URL_LIGHT, SITE_LINKS } from '../email/tokens.mjs';
import { button, documentHead, footer, hairline, masthead, page, preheader, tag, textLink, utilityRow, version } from '../email/parts.mjs';

test('escapeHtml escapes the five characters and leaves placeholders alone', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(escapeHtml('{{{RESEND_UNSUBSCRIBE_URL}}}'), '{{{RESEND_UNSUBSCRIBE_URL}}}');
});

test('documentHead declares both colour schemes and a dark block with !important rules', () => {
  const head = documentHead({ title: 'A <b>' });
  assert.match(head, /<html lang="en"/);
  assert.match(head, /<meta name="color-scheme" content="light dark">/);
  assert.match(head, /<meta name="supported-color-schemes" content="light dark">/);
  const dark = head.match(/@media \(prefers-color-scheme: dark\)\{([\s\S]*?)\n\}/)[1];
  assert.ok(dark.includes(DARK.ground) && dark.includes(DARK.action));
  for (const rule of dark.split('\n').filter(Boolean)) assert.match(rule, /!important\}$/);
  assert.match(head, /@media \(max-width:620px\)/);
  assert.match(head, /<title>A &lt;b&gt;<\/title>/);
  assert.match(head, /@font-face\{font-family:'Archivo';src:url\(https:\/\/bailey-forbes\.com\/fonts\/archivo-latin\.woff2\)/);
  assert.ok(!head.includes('googleapis'));
  assert.ok(!documentHead().includes('<title>'));
});

test('preheader is hidden and escaped', () => {
  const html = preheader('Hi <you>');
  assert.match(html, /display:none;max-height:0;overflow:hidden;opacity:0/);
  assert.ok(html.includes('Hi &lt;you&gt;&zwnj;&nbsp;'));
});

test('utilityRow escapes and never offers a browser view', () => {
  const html = utilityRow('Sent <now>');
  assert.ok(html.includes('Sent &lt;now&gt;'));
  assert.ok(!/view in browser/i.test(html));
});

test('masthead has a light mark by default and a dark mark shown only in the dark block', () => {
  const html = masthead({ date: '7 Dec 2026' });
  const images = html.match(/<img [^>]*>/g);
  assert.equal(images.length, 2);
  const [light, dark] = images;
  assert.ok(light.includes(`src="${MARK_URL_LIGHT}"`) && light.includes('class="mark-light"'));
  assert.ok(dark.includes(`src="${MARK_URL}"`) && dark.includes('class="mark-dark"'));
  for (const image of images) {
    assert.ok(image.includes('width="40" height="40" alt="BF"'));
    assert.ok(image.includes('width:40px;height:40px'));
  }
  assert.match(light, /style="display:block;/);
  assert.match(dark, /style="display:none;max-height:0;overflow:hidden;mso-hide:all;/);
  const darkBlock = documentHead().match(/@media \(prefers-color-scheme: dark\)\{([\s\S]*?)\n\}/)[1];
  assert.match(darkBlock, /\.mark-light\{display:none !important/);
  assert.match(darkBlock, /\.mark-dark\{display:block !important/);
  assert.ok(!html.includes('<svg') && !html.includes('.svg') && !html.includes('data:') && !html.includes('background-image'));
  assert.ok(html.includes('Bailey Forbes') && html.includes('Project updates') && html.includes('7 Dec 2026'));
  assert.ok(html.includes(`border-top:1px solid ${LIGHT.hairline}`));
});

test('masthead omits the date cell without a date and takes an eyebrow', () => {
  const html = masthead({ eyebrow: 'Welcome <3' });
  assert.ok(html.includes('Welcome &lt;3'));
  assert.ok(!/align="right"/.test(html));
});

test('tag keeps its text literal, escapes it and rejects unknown tones', () => {
  const html = tag('Update <x>', 'label');
  assert.ok(html.includes('>Update &lt;x&gt;<'));
  assert.ok(html.includes(`color:${LIGHT.label}`) && !html.includes('uppercase'));
  assert.throws(() => tag('x', 'loud'));
  assert.ok(version('1.4.0 <b>').includes('1.4.0 &lt;b&gt;'));
});

test('button is a 44px table cell that carries the background, with the href last', () => {
  const html = button('Read <more>', 'https://x/?a=1&b=2');
  assert.match(html, /<td class="btn-cell[^"]*" bgcolor="#10151c"[^>]*height="44"/);
  assert.match(html, /min-height:44px/);
  assert.match(html, /<a [^>]*href="https:\/\/x\/\?a=1&amp;b=2">Read &lt;more&gt;<\/a>/);
  assert.ok(html.includes(`color:${LIGHT.buttonText}`));
});

test('textLink escapes label and href and is underlined in the action colour', () => {
  const html = textLink('A & B', 'https://x/"');
  assert.match(html, /href="https:\/\/x\/&quot;">A &amp; B<\/a>$/);
  assert.ok(html.includes('text-decoration:underline') && html.includes(LIGHT.action));
});

test('hairline is a table rule in the hairline colour', () => {
  assert.ok(hairline().includes(`border-top:1px solid ${LIGHT.hairline}`));
});

test('transactional footer has the site links and the reason, no unsubscribe and no address', () => {
  const html = footer('transactional', { reason: 'If this was not you, ignore it.', address: '1 Main St' });
  for (const link of SITE_LINKS) assert.ok(html.includes(`href="${link.href}">${link.label}</a>`), link.label);
  assert.ok(html.includes('If this was not you, ignore it.'));
  assert.ok(!html.includes('RESEND_UNSUBSCRIBE_URL') && !html.includes('Unsubscribe') && !html.includes('1 Main St'));
});

test('broadcast footer has manage and unsubscribe links and an optional escaped address', () => {
  const html = footer('broadcast', { reason: 'You confirmed a subscription.', address: '1 Main St <Apt 2>' });
  assert.match(html, /href="https:\/\/bailey-forbes\.com\/home\/#newsletter-form">Change which projects you get<\/a>/);
  assert.match(html, /href="\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}">Unsubscribe<\/a>/);
  assert.ok(html.includes('1 Main St &lt;Apt 2&gt;'));
  assert.ok(!footer('broadcast', { reason: 'r' }).includes('Main St'));
  assert.ok(footer('broadcast', { reason: 'r', manageLabel: 'Pick projects' }).includes('>Pick projects</a>'));
  assert.throws(() => footer('other', {}));
  assert.throws(() => footer('transactional', {}), /reason/);
});

test('page wraps a 600px card with Outlook conditionals, balanced tables and no modern layout', () => {
  const html = page({ title: 'T', preheaderText: 'p', utility: 'u', body: masthead() + button('Go', 'https://x/') });
  assert.ok(!html.includes('<svg') && !html.includes('display:flex') && !html.includes('display:grid') && !html.includes('var('));
  assert.match(html, /<!--\[if mso\]><table[^>]*width="600"/);
  assert.match(html, /max-width:600px/);
  assert.equal((html.match(/<table/g) ?? []).length, (html.match(/<\/table>/g) ?? []).length);
  for (const tableTag of html.match(/<table [^>]*>/g)) assert.match(tableTag, /role="presentation" cellpadding="0" cellspacing="0" border="0"/);
});

test('font stacks never contain a double quote, which would end a style attribute', () => {
  for (const stack of Object.values(FONTS)) assert.ok(!stack.includes('"'), stack);
  const html = masthead({ date: 'x' }) + button('Go', 'https://x.test/');
  assert.ok(!/font-family:[^;']*"/.test(html));
});
