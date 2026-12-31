/**
 * The front of the pipeline: brief -> keyword research -> outline -> draft.
 *
 * Each asset starts as a brief an account manager files in clients/<slug>/briefs/.
 * The keyword-research agent turns it into a keyword plan, the content (or seo)
 * agent outlines it, then drafts it into clients/<slug>/queue/ for QA.
 *
 * Two modes:
 *   recorded (default)  Replays a saved agent run from clients/<slug>/agent-runs/.
 *                       Free and repeatable, which is what a demo needs.
 *   live                Runs the agents with Claude Code in headless mode
 *                       (`claude -p`) on your own plan:  npm run draft -- --client <slug>
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const AGENT_FOR = { blog: 'content', city_page: 'content', gbp_post: 'seo' };

const readJSON = p => JSON.parse(readFileSync(p, 'utf8'));

/** Brief + recorded agent outputs for one asset, or null if the asset has none. */
export function loadChain(clientDir, assetId) {
  const briefFile = join(clientDir, 'briefs', `${assetId}.json`);
  if (!existsSync(briefFile)) return null;
  const runFile = join(clientDir, 'agent-runs', `${assetId}.json`);
  const run = existsSync(runFile) ? readJSON(runFile) : { mode: 'none', agents: {} };
  return {
    brief: readJSON(briefFile),
    mode: run.mode,
    research: run.agents['keyword-research'] || null,
    outline: run.agents['content-outline'] || null,
    drafter: run.agents.drafter?.agent || AGENT_FOR[readJSON(briefFile).type],
  };
}

function readRules(root, domain) {
  try { return readFileSync(join(root, 'domains', domain, 'rules.md'), 'utf8'); } catch { return ''; }
}

function askClaude(prompt) {
  const res = spawnSync('claude', ['-p', '--output-format', 'text'], {
    input: prompt, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, timeout: 10 * 60 * 1000,
  });
  if (res.error) throw new Error(`Could not run the claude CLI: ${res.error.message}`);
  if (res.status !== 0) throw new Error(`claude exited with ${res.status}: ${res.stderr}`);
  const text = res.stdout.trim();
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}

/** Live mode: run the three agents for one brief and write the draft to the queue. */
export function draftLive(slug, briefId, root = ROOT) {
  const clientDir = join(root, 'clients', slug);
  const profile = readJSON(join(clientDir, 'profile.json'));
  const brief = readJSON(join(clientDir, 'briefs', `${briefId}.json`));
  const domain = AGENT_FOR[brief.type];

  const research = askClaude([
    'You are the keyword-research agent. Build a keyword plan for this brief.',
    readRules(root, 'keyword-research'),
    `Client: ${profile.name} (${profile.city}). Brief: ${JSON.stringify(brief)}`,
    'Also propose a Move 37: one unconventional but defensible angle competitors are missing.',
    'Reply with ONLY JSON: {"intent": str, "primary_keyword": str, "secondary": [str], "questions": [str], "angle": str, "move_37": str}',
  ].join('\n\n'));

  const outline = askClaude([
    `You are the ${domain} agent. Outline this asset from the brief and keyword plan.`,
    readRules(root, domain),
    `Brief: ${JSON.stringify(brief)}\nKeyword plan: ${JSON.stringify(research)}`,
    'Reply with ONLY JSON: {"word_target": str, "sections": [str]}',
  ].join('\n\n'));

  const shape = brief.type === 'gbp_post'
    ? '{"id","type":"gbp_post","title","body","cta_url","image_flag"}'
    : '{"id","type","title","meta_description","primary_keyword","body"} where body is HTML starting with one <h1>';
  const draft = askClaude([
    `You are the ${domain} agent. Write the asset from the outline. Follow the domain rules.`,
    'Move 37 rule: include at least one sound, non-obvious insight or recommendation a typical competitor page would not have (AlphaGo\'s Move 37: unconventional, 1-in-10,000, and right). Use the brief\'s move_37 angle if it has one. Never trade accuracy for novelty.',
    readRules(root, domain),
    `Client: ${JSON.stringify(profile)}\nBrief: ${JSON.stringify(brief)}\nKeyword plan: ${JSON.stringify(research)}\nOutline: ${JSON.stringify(outline)}`,
    `Reply with ONLY one JSON object shaped ${shape}. Use id "${brief.id}".`,
  ].join('\n\n'));

  mkdirSync(join(clientDir, 'agent-runs'), { recursive: true });
  writeFileSync(join(clientDir, 'agent-runs', `${brief.id}.json`), JSON.stringify({
    asset_id: brief.id, mode: 'live',
    agents: { 'keyword-research': research, 'content-outline': outline, drafter: { agent: domain, output: `queue draft for ${brief.id}` } },
  }, null, 2));
  // Overwrite the queued draft with the same id if there is one, so ids stay unique.
  const qDir = join(clientDir, 'queue');
  mkdirSync(qDir, { recursive: true });
  const existing = readdirSync(qDir).filter(f => f.endsWith('.json')).find(f => readJSON(join(qDir, f)).id === brief.id);
  writeFileSync(join(qDir, existing || `${brief.id}.json`), JSON.stringify({ ...draft, id: brief.id, type: brief.type }, null, 2));
  return draft;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
  const slug = arg('client');
  if (!slug) { console.error('Usage: npm run draft -- --client <slug> [--brief <id>]'); process.exit(2); }
  const ids = arg('brief') ? [arg('brief')] : readdirSync(join(ROOT, 'clients', slug, 'briefs')).map(f => f.replace(/\.json$/, ''));
  for (const id of ids) {
    console.log(`Drafting ${id} with Claude...`);
    draftLive(slug, id);
  }
  console.log('Done. Run `node pipeline/run.js --client ' + slug + '` to QA and publish.');
}
