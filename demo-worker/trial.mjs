#!/usr/bin/env node
/**
 * Try the real model on a folder, before anything is deployed:
 *
 *   node demo-worker/trial.mjs ../some-project --show   print what would be sent, and send nothing
 *   node demo-worker/trial.mjs ../some-project          one real run, printed step by step
 *
 * A real run needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (a token with
 * the Workers AI permission) in the environment. It uses about 100 of the
 * account's 10,000 free Neurons a day, and is outside the deployed demo's own cap.
 */
import { readdir, readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { buildSnapshot, isWalked, textsToRead, tidyPaths } from '../modules/whatif-project.js';
import { checkPlan, parsePlan } from '../modules/whatif-sprint.js';
import { MODEL, readAnswer, requestFor, worstCase } from './model.mjs';
import { buildPrompt, readPlan } from './prompt.mjs';

const [folder, flag] = process.argv.slice(2);
if (!folder || (flag !== undefined && flag !== '--show')) {
  console.error('Usage: node demo-worker/trial.mjs <folder> [--show]');
  process.exit(1);
}

async function walk(root, prefix = '') {
  const found = [];
  for (const entry of await readdir(resolve(root, prefix), { withFileTypes: true })) {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) {
      if (isWalked(`${path}/x`)) found.push(...await walk(root, `${path}/`));
    } else if (entry.isFile()) found.push(path);
  }
  return found;
}

const { paths, secrets } = tidyPaths(await walk(folder));
const texts = await Promise.all(textsToRead(paths).map(async (path) => ({ path, text: await readFile(resolve(folder, path), 'utf8') })));
const prompt = buildPrompt(buildSnapshot(basename(resolve(folder)), paths, texts));
console.log(`${paths.length} files read, ${secrets} left out as possible secrets. At most ${worstCase(prompt).toFixed(0)} Neurons.\n`);
if (flag === '--show') {
  console.log(prompt.user);
  process.exit(0);
}

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!account || !token) {
  console.error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN first (demo-worker/README.md, "Try the model").');
  process.exit(1);
}
const started = Date.now();
const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${MODEL.id}`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(requestFor(prompt)),
});
const body = await response.json().catch(() => ({}));
if (!response.ok) {
  console.error(`Cloudflare answered ${response.status}: ${JSON.stringify(body.errors ?? body).slice(0, 500)}`);
  process.exit(1);
}
const { text, neurons } = readAnswer(body.result);
const plan = parsePlan(readPlan(text));
const sprint = plan && checkPlan(plan);
console.log(`${((Date.now() - started) / 1000).toFixed(1)} seconds, ${neurons?.toFixed(0) ?? 'an unknown number of'} Neurons.`);
if (!sprint) {
  console.log('Not usable as a sprint, so a visitor would get the scripted one. The answer was:\n');
  console.log(text);
  process.exit(2);
}
console.log(`${sprint.steps.length} steps. The board refused ${sprint.refused} moves.\n`);
for (const goal of sprint.goals) console.log(`${goal.id}. ${goal.title}\n   Done when: ${goal.done}`);
console.log('');
for (const step of sprint.steps) {
  console.log(`Day ${step.day}, ${step.stop}${step.sentBack ? ' (sent back)' : ''}: ${step.title}\n   ${step.note}\n   ${[...step.goals].map(([id, state]) => `${id} ${state}`).join(', ')}`);
}
