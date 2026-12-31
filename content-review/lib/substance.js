/**
 * Substance review: the second QA layer.
 *
 * The rules engine checks form (dashes, length, headings, phone numbers). This
 * layer checks what code can't: whether claims are true for this client, whether
 * anything is risky to publish, whether it sounds like the client, and whether
 * it actually helps the reader. An AI reviewer scores each asset against a fixed
 * rubric and quotes the exact words behind every finding. Anything below the bar
 * goes to a person.
 *
 * Modes:
 *   recorded (default)  Replays a saved review from clients/<slug>/reviews/<id>.json.
 *                       A saved review only counts if the content hash still matches;
 *                       if the text changed, it is marked stale and goes to a person.
 *   live                Reviews with Claude Code headless (`claude -p`) on your plan.
 */
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { stripTags } from './qaUtils.js';

export const RUBRIC = [
  { id: 'accurate_claims', name: 'Claims match the client\'s approved facts', gate: 4,
    ask: 'Every statement about the business (services, hours, licensing, warranty, pricing, people, history, area) is supported by the approved facts. Nothing on the do-not-claim list appears, even implied.' },
  { id: 'safe_to_publish', name: 'Nothing risky or regulated', gate: 4,
    ask: 'No promises of outcomes, no medical or health claims beyond general guidance, no insurance or financial promises, no safety advice that could cause harm, no unverifiable specifics stated as fact.' },
  { id: 'client_voice', name: 'Sounds like the client', gate: 3,
    ask: 'Matches the client\'s tone notes. Plain, specific language; no hype or filler the client would not say.' },
  { id: 'specific_not_generic', name: 'Specific, not interchangeable', gate: 3,
    ask: 'Local and practical detail a competitor\'s page would not have. Not generic copy that could run for any business.' },
  { id: 'serves_the_brief', name: 'Does the job the brief asked for', gate: 3,
    ask: 'Delivers on the brief\'s goal and audience, answers the obvious questions, and ends with a clear next step.' },
  // Move 37: AlphaGo's unconventional move in Game 2 against Lee Sedol (2016), estimated at a
  // 1-in-10,000 chance of a human playing it, that helped win the game. Every long-form piece
  // needs one sound, non-obvious insight a typical competitor page wouldn't have.
  { id: 'move_37', name: 'Has a Move 37', gate: 3, gateByType: { gbp_post: 0 },
    ask: 'Contains at least one unconventional but accurate, defensible insight, angle or recommendation that a typical competitor page would not include. Generic advice scores 1 to 2. Gated for long-form pieces; scored but not gated for short posts.' },
];

export const gateFor = (c, type) => (c.gateByType && type in c.gateByType ? c.gateByType[type] : c.gate);

export function contentHash(item) {
  const text = [item.title, item.meta_description, item.body, item.cta_url].map(x => x || '').join('\n');
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

/** Pass/fail from scores: every criterion must meet its gate. */
export function verdict(scores, type) {
  const misses = RUBRIC.filter(c => (scores[c.id] ?? 0) < gateFor(c, type)).map(c => c.id);
  return { status: misses.length ? 'fail' : 'pass', misses };
}

export function buildReviewPrompt(item, profile, brief) {
  const text = item.type === 'gbp_post' ? item.body : `${item.title}\n${item.meta_description}\n${stripTags(item.body)}`;
  return [
    'You are a senior editor reviewing agency content before it goes live. Score it against the rubric. Be strict: when unsure, score lower and say why.',
    '',
    'Rubric (score each 1 to 5):',
    ...RUBRIC.map(c => `- ${c.id}: ${c.ask} (passes at ${gateFor(c, item.type)}+)`),
    brief?.move_37 ? `The brief's intended Move 37: ${brief.move_37}` : '',
    '',
    `Client: ${profile.name} (${profile.city})`,
    `Approved facts: ${JSON.stringify(profile.facts || {})}`,
    `Tone: ${profile.rules?.tone || 'not specified'}`,
    `Brief: ${JSON.stringify(brief || {})}`,
    '',
    'Asset:',
    text,
    '',
    'Reply with ONLY JSON: {"scores": {<criterion id>: 1-5}, "findings": [{"criterion": id, "severity": "high"|"medium"|"low", "quote": "<exact words from the asset>", "issue": str, "fix": str}], "summary": str}',
  ].join('\n');
}

export function reviewLive(item, profile, brief) {
  const res = spawnSync('claude', ['-p', '--output-format', 'text'], {
    input: buildReviewPrompt(item, profile, brief), encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, timeout: 10 * 60 * 1000,
  });
  if (res.error) throw new Error(`Could not run the claude CLI: ${res.error.message}`);
  if (res.status !== 0) throw new Error(`claude exited with ${res.status}: ${res.stderr}`);
  const t = res.stdout.trim();
  return { ...JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)), reviewer: 'claude (live)' };
}

/**
 * Review the final version of an asset.
 * Returns { status: 'pass'|'fail'|'stale'|'missing', scores, findings, summary, misses, reviewer, content_hash }.
 */
export function reviewSubstance(item, { profile, brief, clientDir, mode = 'recorded' }) {
  const hash = contentHash(item);
  if (mode === 'off') return { status: 'pass', skipped: true, scores: {}, findings: [], misses: [], summary: 'Substance review turned off for this run.', content_hash: hash };
  let review;
  if (mode === 'live') {
    review = reviewLive(item, profile, brief);
    mkdirSync(join(clientDir, 'reviews'), { recursive: true });
    writeFileSync(join(clientDir, 'reviews', `${item.id}.json`), JSON.stringify({ ...review, content_hash: hash }, null, 2));
  } else {
    const file = join(clientDir, 'reviews', `${item.id}.json`);
    if (!existsSync(file)) return { status: 'missing', scores: {}, findings: [], misses: [], summary: 'No review on file.', content_hash: hash };
    review = JSON.parse(readFileSync(file, 'utf8'));
    if (review.content_hash !== hash) {
      return { ...review, status: 'stale', misses: [], content_hash: hash,
        summary: 'The text changed after this review was saved, so the review no longer counts. Needs a fresh review.' };
    }
  }
  const v = verdict(review.scores || {}, item.type);
  return { ...review, ...v, content_hash: hash };
}
