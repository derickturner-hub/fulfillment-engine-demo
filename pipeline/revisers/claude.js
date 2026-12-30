/**
 * Claude reviser. Sends only the failing rules and the current asset to Claude
 * Code in headless mode (`claude -p`) and asks for a targeted revision.
 * Runs on your existing Claude plan; no API key needed if Claude Code is logged in.
 *
 * Use: node pipeline/run.js --client <slug> --reviser claude
 * Requires the `claude` CLI on your PATH.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DOMAIN_FOR = { blog: 'content', city_page: 'content', gbp_post: 'seo' };

export function buildPrompt(item, failures, context) {
  const domain = DOMAIN_FOR[item.type];
  let rules = '';
  try { rules = readFileSync(join(context.root, 'domains', domain, 'rules.md'), 'utf8'); } catch { /* optional */ }
  return [
    `You are the ${domain} agent making a TARGETED revision. Fix only the failing QA checks listed below.`,
    'Do not rewrite anything that is not needed to clear these checks. Keep everything else identical.',
    '',
    `Client: ${context.profile?.name} (${context.profile?.city})`,
    context.profile?.rules?.tone ? `Client tone: ${context.profile.rules.tone}` : '',
    context.profile?.rules?.banned_phrases ? `Client banned phrases: ${JSON.stringify(context.profile.rules.banned_phrases)}` : '',
    '',
    'Failing checks:',
    ...failures.map(f => `- ${f.id}: ${f.detail}`),
    '',
    'Domain rules:',
    rules,
    '',
    'Current asset as JSON:',
    JSON.stringify(item),
    '',
    'Reply with ONLY the revised asset as one JSON object with the same keys. No commentary, no code fences.',
  ].join('\n');
}

export const claudeReviser = {
  name: 'claude',
  async revise(item, failures, context) {
    const prompt = buildPrompt(item, failures, context);
    const res = spawnSync('claude', ['-p', '--output-format', 'text'], {
      input: prompt,
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
      timeout: 10 * 60 * 1000,
    });
    if (res.error) throw new Error(`Could not run the claude CLI: ${res.error.message}`);
    if (res.status !== 0) throw new Error(`claude exited with ${res.status}: ${res.stderr}`);
    const text = res.stdout.trim();
    const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    const revised = JSON.parse(json);
    return { item: { ...item, ...revised, id: item.id, type: item.type }, fixed: failures.map(f => f.id) };
  },
};
