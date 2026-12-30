#!/usr/bin/env node
/**
 * Pipeline runner.
 *
 *   node pipeline/run.js --client demo-summit-ridge-plumbing
 *   node pipeline/run.js --client demo-summit-ridge-plumbing --reviser claude
 *
 * For each drafted asset in clients/<slug>/queue/:
 *   QA check -> targeted fixes (max 3) -> publish (always) -> escalate if still failing.
 * "Publish" writes to clients/<slug>/published/. Swap publish() for a CMS, GHL or GBP call.
 * Results go to dashboard/data/<slug>.json for the dashboard.
 */
import { stripTags } from '../content-review/lib/qaUtils.js';
import { renderPreview, searchSnippet } from './publishers/preview.js';
import { loadChain } from './agents.js';
import { reviewSubstance, RUBRIC } from '../content-review/lib/substance.js';
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSelfCorrection, MAX_REVISIONS } from './selfCorrect.js';
import { escalate } from './escalate.js';
import { mechanicalReviser } from './revisers/mechanical.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
}

export function loadQueue(clientDir) {
  const qDir = join(clientDir, 'queue');
  return readdirSync(qDir)
    .filter(f => f.endsWith('.json'))
    .sort()
    .map(f => {
      const item = JSON.parse(readFileSync(join(qDir, f), 'utf8'));
      if (item.body_file) {
        item.body = readFileSync(join(qDir, item.body_file), 'utf8');
        delete item.body_file;
      }
      return item;
    });
}

// "Publish" = save the final asset plus a rendered preview page. Swap this for a CMS, GHL or GBP call.
function publish(clientDir, item, profile) {
  const out = join(clientDir, 'published');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${item.id}.json`), JSON.stringify(item, null, 2));
  writeFileSync(join(out, `${item.id}.html`), renderPreview(item, profile));
}

function substanceFailures(sub) {
  if (sub.status === 'stale' || sub.status === 'missing') return [{ id: 'substance_review', detail: sub.summary }];
  const name = id => RUBRIC.find(c => c.id === id)?.name || id;
  return sub.misses.map(id => {
    const f = (sub.findings || []).filter(x => x.criterion === id);
    return { id: `substance:${id}`, detail: `${name(id)} scored ${sub.scores[id]}/5. ${f.map(x => `"${x.quote}": ${x.issue}`).join(' ')}`.trim() };
  });
}

// Short before/after view for the dashboard: full text for GBP posts, the opening for long pages.
function snapshot(item) {
  const text = item.type === 'gbp_post' ? (item.body || '') : stripTags(String(item.body || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<h1[\s\S]*?<\/h1>/i, '')
    .replace(/<\/(p|h2|h3|li)>/gi, ' \u00b6 '))
    .split('\u00b6').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  const short = item.type !== 'gbp_post' && text.length > 480;
  return { title: item.title || '', text: short ? `${text.slice(0, 480).replace(/\s+\S*$/, '')} ...` : text, cta_url: item.cta_url || '', image_flag: item.image_flag || '' };
}

export async function runClient(slug, { reviserName = 'mechanical', reviewMode = 'recorded', root = ROOT, quiet = false } = {}) {
  const clientDir = join(root, 'clients', slug);
  const profile = { slug, ...JSON.parse(readFileSync(join(clientDir, 'profile.json'), 'utf8')) };
  const reviser = reviserName === 'claude'
    ? (await import('./revisers/claude.js')).claudeReviser
    : mechanicalReviser;

  // Fresh run: clear previous outputs for this client.
  // Clear this client's last run only, so other clients' outputs stay put.
  const pubDir = join(clientDir, 'published');
  if (existsSync(pubDir)) rmSync(pubDir, { recursive: true, force: true });
  const slackDir = join(root, 'outbox', 'slack');
  if (existsSync(slackDir)) {
    for (const f of readdirSync(slackDir)) if (f.startsWith(`${slug}-`)) rmSync(join(slackDir, f), { force: true });
  }

  const dashboard = {
    client: { slug, name: profile.name, city: profile.city, account_manager: profile.account_manager?.name, demo_note: profile.demo_note || '' },
    reviser: reviser.name,
    max_revisions: MAX_REVISIONS,
    generated_at: new Date().toISOString(),
    summary: { total: 0, passed: 0, corrected: 0, escalated: 0, revisions: 0, fixes: 0 },
    runs: [],
    todos: [],
  };

  const log = (...a) => { if (!quiet) console.log(...a); };
  log(`\n${profile.name}: ${reviser.name} reviser, max ${MAX_REVISIONS} revisions\n`);

  for (const draft of loadQueue(clientDir)) {
    const result = await runSelfCorrection(draft, reviser, { profile, root });
    publish(clientDir, result.item, profile);

    // Layer 2: substance review of the final text (claims, risk, voice, specificity, brief).
    const chain = loadChain(clientDir, draft.id);
    const substance = reviewSubstance(result.item, { profile, brief: chain?.brief, clientDir, mode: reviewMode });
    let escalatedBy = result.outcome === 'escalated' ? 'rules' : null;
    if (substance.status !== 'pass' && result.outcome !== 'escalated') {
      result.outcome = 'escalated';
      escalatedBy = 'substance';
    }

    let escalation = null;
    if (result.outcome === 'escalated') {
      const ruleFails = escalatedBy === 'rules' ? result.checks[result.checks.length - 1].failing : [];
      const substanceFails = substance.status === 'pass' ? [] : substanceFailures(substance);
      escalation = await escalate({
        root, dashboard, item: result.item, profile,
        failing: [...ruleFails, ...substanceFails],
        revisions: result.revisions,
      });
    }

    dashboard.summary.total++;
    dashboard.summary[result.outcome]++;
    dashboard.summary.revisions += result.revisions;
    dashboard.summary.fixes += result.checks.reduce((n, c) => n + c.fixed.length, 0);
    dashboard.runs.push({
      item_id: draft.id,
      title: draft.title || draft.body.slice(0, 70),
      type: draft.type,
      outcome: result.outcome,
      revisions: result.revisions,
      checks: result.checks,
      final_rules: result.report.rules,
      chain,
      substance,
      escalated_by: escalatedBy,
      before: snapshot(draft),
      after: snapshot(result.item),
      preview: {
        draft_html: renderPreview(draft, profile),
        published_html: renderPreview(result.item, profile),
        draft_search: searchSnippet(draft, profile),
        published_search: searchSnippet(result.item, profile),
      },
      escalation: escalation ? { channel: escalation.notification.channel, to: escalation.notification.to, message: escalation.notification.message } : null,
    });

    const label = escalatedBy === 'substance' ? 'ESCALATED by substance review' : { passed: 'PASSED first check', corrected: `CORRECTED in ${result.revisions} revision${result.revisions === 1 ? '' : 's'}`, escalated: `ESCALATED after ${result.revisions} revision${result.revisions === 1 ? '' : 's'}` }[result.outcome];
    log(`  ${draft.id.padEnd(28)} ${label}`);
    for (const c of result.checks.slice(1)) log(`      pass ${c.pass}: fixed ${c.fixed.join(', ') || 'nothing it can fix'} -> ${c.status}`);
    log(`      substance review: ${substance.status.toUpperCase()}${substance.misses?.length ? ` (below the bar: ${substance.misses.join(', ')})` : ''}`);
  }

  // Briefs filed but not drafted yet: the upcoming work a project manager plans around.
  const drafted = new Set(dashboard.runs.map(r => r.item_id));
  const briefDir = join(clientDir, 'briefs');
  dashboard.backlog = existsSync(briefDir)
    ? readdirSync(briefDir).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(join(briefDir, f), 'utf8')))
        .filter(b => !drafted.has(b.id)).sort((a, b) => String(a.due).localeCompare(String(b.due)))
    : [];
  dashboard.client.rules = profile.rules || {};
  dashboard.client.am_slack = profile.account_manager?.slack || '';

  const dataDir = join(root, 'dashboard', 'data');
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, `${slug}.json`), JSON.stringify(dashboard, null, 2));

  const indexFile = join(dataDir, 'index.json');
  const index = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')) : { clients: [] };
  index.clients = [...index.clients.filter(c => c.slug !== slug), { slug, name: profile.name }];
  writeFileSync(indexFile, JSON.stringify(index, null, 2));

  const s = dashboard.summary;
  log(`\n  ${s.total} assets: ${s.passed} passed, ${s.corrected} corrected, ${s.escalated} escalated. ${s.fixes} fixes over ${s.revisions} revisions.`);
  log(`  Dashboard data: dashboard/data/${slug}.json\n`);
  return dashboard;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const slug = arg('client', 'all');
  const reviserName = arg('reviser', 'mechanical');
  const reviewMode = arg('review', 'recorded');
  (async () => {
    if (slug === 'all') {
      // Fresh log for a full demo run, then every client in clients/.
      writeFileSync(join(ROOT, 'issues', 'issues-log.md'), '# Issues Log\n\nQA escalations written by the pipeline.\n');
      const slugs = readdirSync(join(ROOT, 'clients')).filter(d => existsSync(join(ROOT, 'clients', d, 'profile.json'))).sort()
        .sort((a, b) => (b === 'demo-summit-ridge-plumbing') - (a === 'demo-summit-ridge-plumbing'));
      for (const s of slugs) await runClient(s, { reviserName, reviewMode });
    } else {
      await runClient(slug, { reviserName, reviewMode });
    }
  })().catch(err => {
    console.error(err.message);
    process.exit(1);
  });
}
