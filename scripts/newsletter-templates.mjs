#!/usr/bin/env node
/**
 * Publish the newsletter's email templates (newsletter-worker/templates.mjs) to Resend,
 * so they can be edited in Resend's dashboard afterwards without a code change.
 *
 *   node scripts/newsletter-templates.mjs            # list what would be created
 *   RESEND_API_KEY=... node scripts/newsletter-templates.mjs --apply
 *
 * Each template is created under its alias and published. A template whose alias
 * already exists in Resend is left alone: from then on the dashboard copy is the one
 * that counts. Then set NEWSLETTER_RESEND_TEMPLATES to "on" in
 * newsletter-worker/wrangler.jsonc and deploy the Worker.
 *
 * The key is read from the environment only and is never printed.
 */
import { TEMPLATES } from '../newsletter-worker/templates.mjs';

const apply = process.argv.includes('--apply');
const publishable = Object.values(TEMPLATES).filter((template) => template.resend);

if (!apply) {
  for (const template of publishable) {
    console.log(`${template.alias}: "${template.name}", variables ${template.variables.map((item) => item.key).join(', ') || 'none'}`);
  }
  console.log('Dry run. Run again with --apply and RESEND_API_KEY set to create and publish these in Resend.');
  process.exit(0);
}

const key = process.env.RESEND_API_KEY;
if (!key) {
  console.error('Set RESEND_API_KEY (a full-access key) in the environment.');
  process.exit(1);
}

const call = (method, path, body) => fetch(`https://api.resend.com${path}`, {
  method,
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
  signal: AbortSignal.timeout(15000),
});

let failed = false;
for (const template of publishable) {
  const created = await call('POST', '/templates', {
    name: template.name,
    alias: template.alias,
    subject: template.subject,
    html: template.html,
    text: template.text,
    variables: template.variables,
  });
  if (!created.ok) {
    const detail = await created.json().catch(() => ({}));
    const message = typeof detail?.message === 'string' ? detail.message.slice(0, 200) : `HTTP ${created.status}`;
    console.log(`${template.alias}: not created (${message}). If it already exists, edit and publish it in Resend.`);
    if (created.status !== 409 && created.status !== 422) failed = true;
    continue;
  }
  const { id } = await created.json();
  const published = await call('POST', `/templates/${encodeURIComponent(id)}/publish`);
  if (published.ok) {
    console.log(`${template.alias}: created and published.`);
  } else {
    console.log(`${template.alias}: created but not published (HTTP ${published.status}). Publish it in Resend.`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
