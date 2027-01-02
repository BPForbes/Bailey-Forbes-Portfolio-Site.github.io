#!/usr/bin/env node
/**
 * Check a newsletter file and write the email it becomes, without sending anything.
 *
 *   node scripts/newsletter-preview.mjs <newsletter.html|.md|.txt> [out.html]
 *
 * The subject and the plain-text copy are printed. Resend fills in the unsubscribe link
 * when it sends, so it does nothing in the preview. Exits 1 with the reason when the file
 * cannot be sent.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

import { fileBody } from "../newsletter-worker/email/file.mjs";
import { NEWSLETTER_FILES, emailFromFile } from "./lib/newsletter-file.mjs";

const [path, out] = process.argv.slice(2);
const name = basename(path ?? "");
const { file, problem } = NEWSLETTER_FILES.includes(name)
  ? emailFromFile(name, readFileSync(path, "utf8"))
  : { file: undefined, problem: `name the file one of ${NEWSLETTER_FILES.join(", ")}` };
if (!file) {
  process.stderr.write(`${name || "no file"}: ${problem}\n`);
  process.exitCode = 1;
} else {
  const email = fileBody(file);
  if (out) writeFileSync(out, email.html);
  process.stdout.write(`Subject: ${email.subject}\nHTML: ${Buffer.byteLength(email.html)} bytes${out ? `, written to ${out}` : ""}\n\n${email.text}\n`);
}
