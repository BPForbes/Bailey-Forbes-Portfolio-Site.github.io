/**
 * The newsletter's email templates, written once here.
 *
 * Each template uses Resend's variable syntax, {{{NAME}}}, so the same source can be
 * published to Resend as a template (`scripts/newsletter-templates.mjs`) and then edited
 * in Resend's dashboard without a code change. Until those templates are published and
 * `NEWSLETTER_RESEND_TEMPLATES` is "on", the Worker renders these copies itself.
 *
 * Broadcasts cannot use Resend templates (the create-broadcast API takes html and text
 * only), so the update template is always rendered here. `{{{RESEND_UNSUBSCRIBE_URL}}}`
 * is left in place for Resend to fill in per reader.
 *
 * The templates themselves live in `email/` (one module each, built from the shared
 * parts); this file is the public entry: it gathers them and fills their variables.
 */
import { confirmTemplate } from './email/confirm.mjs';
import { welcomeTemplate } from './email/welcome.mjs';
import { messageTemplate } from './email/message.mjs';
import { updateTemplate } from './email/update.mjs';
import { escapeHtml } from './email/escape.mjs';

export { ALL_PROJECTS_UPDATES } from './email/tokens.mjs';
export { CHOICE_RAW_HTML, choiceHtml, choiceLists, choiceRows, choiceText, choiceVariables } from './email/choice.mjs';
export { KIND_LABELS, PROJECTS, UPDATE_RAW_HTML, projectInfo, projectList, projectSection, updateVariables } from './email/update.mjs';

/** @typedef {{ key: string, type: 'string', fallback_value?: string }} Variable */
/** @typedef {{ alias: string, name: string, subject: string, html: string, text: string, variables: Variable[], resend: boolean }} Template */

/** @type {Record<string, Template>} */
export const TEMPLATES = {
  confirm: confirmTemplate,
  welcome: welcomeTemplate,
  message: messageTemplate,
  update: updateTemplate,
};

/**
 * Fill a template's variables. Values are escaped in HTML unless their key is listed
 * in `rawHtml` (already-built markup). Unknown placeholders, such as Resend's
 * unsubscribe URL, are left for Resend.
 */
export function render(template, variables = {}, { rawHtml = [] } = {}) {
  const value = (key) => {
    if (Object.hasOwn(variables, key)) return String(variables[key]);
    const declared = template.variables.find((item) => item.key === key);
    return declared?.fallback_value;
  };
  const fill = (source, html) => source.replace(/\{\{\{([A-Z0-9_]+)\}\}\}/g, (match, key) => {
    const found = value(key);
    if (found === undefined) return match;
    return html && !rawHtml.includes(key) ? escapeHtml(found) : found;
  });
  return { subject: fill(template.subject, false), html: fill(template.html, true), text: fill(template.text, false) };
}

/** The keys a caller must supply: declared, with no fallback. */
export const requiredKeys = (template) => template.variables.filter((item) => item.fallback_value === undefined).map((item) => item.key);
