/**
 * The one newsletter file in a project's repository, and the event that emails it.
 *
 * A project emails its subscribers by changing one file at the root of its default
 * branch: newsletter.html, newsletter.md or newsletter.txt. What the file may hold is the
 * newsletter standard (docs/agents/newsletter-design.md); newsletter-doc.mjs reads and
 * checks it, and newsletter-render.mjs turns it into the email and its page.
 *
 * Each version is known by a hash of its contents, so a merge that leaves the file alone
 * emails nobody, and the same text put back later is not emailed again.
 */

import { createHash } from "node:crypto";

import { htmlProblem, validFile } from "../../newsletter-worker/email/file.mjs";
import { NewsletterProblem } from "./newsletter-code.mjs";
import { readNewsletter } from "./newsletter-doc.mjs";
import { placeholderPictures } from "./newsletter-pictures.mjs";
import { emailHtml, textBody } from "./newsletter-render.mjs";

/** The names a newsletter file may have. A repository holds one of them, not several. */
export const NEWSLETTER_FILES = Object.freeze(["newsletter.html", "newsletter.md", "newsletter.txt"]);

/**
 * @typedef {import("./newsletter-doc.mjs").NewsletterDoc & { heading: any[] }} Doc
 * @typedef {{ doc: Doc } | { subject: string, html: string, text: string }} EmailFile
 *   The document as planned, then the email made from it once its pictures are drawn.
 */

/** A short, stable name for a file's contents. @param {string} source */
export const contentHash = (source) => createHash("sha256").update(source).digest("hex").slice(0, 16);

/**
 * The newsletter file among a repository's root files.
 *
 * @param {string[]} names
 * @returns {{ name?: string, problem?: string }}
 */
export function pickNewsletterFile(names) {
  const found = NEWSLETTER_FILES.filter((name) => names.includes(name));
  if (found.length > 1) return { problem: `keep one newsletter file, not ${found.join(" and ")}` };
  return found.length === 1 ? { name: found[0] } : {};
}

/**
 * The email a document makes. Throws NewsletterProblem when it could not be sent.
 *
 * @param {Doc} doc
 * @param {{ pictures: import("./newsletter-render.mjs").Pictures, page: string }} options
 */
export function emailFile(doc, options) {
  const html = emailHtml(doc, options);
  const problem = htmlProblem(html);
  if (problem) throw new NewsletterProblem(problem);
  const file = validFile({ subject: doc.subject, html, text: textBody(doc) });
  if (!file) throw new NewsletterProblem("it has no readable text, or its text is too long");
  return file;
}

/**
 * Read a newsletter file and check that its email could be sent.
 *
 * @param {string} name    One of NEWSLETTER_FILES.
 * @param {string} source  The file's contents.
 * @param {import("./newsletter-code.mjs").CodeReader} [reader]
 * @returns {Promise<{ doc?: Doc, problem?: string }>}
 */
export async function checkNewsletter(name, source, reader) {
  try {
    const doc = await readNewsletter(name, source, reader);
    emailFile(doc, { pictures: placeholderPictures(doc), page: "https://bailey-forbes.com/projects/homework-central/releases/2027-01-01-10/" });
    return { doc };
  } catch (error) {
    if (error instanceof NewsletterProblem) return { problem: error.message };
    throw error;
  }
}

/**
 * The newsletter event for a project whose file changed since the last one seen.
 *
 * @param {object} options
 * @param {string} options.projectId
 * @param {string} options.repo     "owner/name"
 * @param {string} options.name     The file's name.
 * @param {string} options.source   The file's contents.
 * @param {string|undefined} options.seen  contentHash() of the version last announced.
 * @param {string} options.today    YYYY-MM-DD
 * @param {import("./newsletter-code.mjs").CodeReader} options.reader
 * @returns {Promise<{ event?: import("./newsletter.mjs").NewsletterEvent, hash: string, problem?: string }>}
 */
export async function newsletterFileEvent({ projectId, repo, name, source, seen, today, reader }) {
  const hash = contentHash(source);
  if (hash === seen) return { hash };
  const { doc, problem } = await checkNewsletter(name, source, reader);
  if (!doc) return { hash, problem };
  return {
    hash,
    event: {
      id: `file:${repo}#${hash}`,
      kind: "marked",
      project: projectId,
      title: doc.subject,
      href: `https://github.com/${repo}/blob/${reader.commit}/${name}`,
      date: today,
      file: { doc },
    },
  };
}
