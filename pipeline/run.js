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

function publish(clientDir, item) {
  const out = join(clientDir, 'published');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${item.id}.json`), JSON.stringify(item, null, 2));
}

export async function runClient(slug, { reviserName = 'mechanical', root = ROOT, quiet = false } = {}) {
  const clientDir = join(root, 'clients', slug);
  const profile = { slug, ...JSON.parse(readFileSync(join(clientDir, 'profile.json'), 'utf8')) };
  const reviser = reviserName === 'claude'
    ? (await import('./revisers/claude.js')).claudeReviser
    : mechanicalReviser;

  // Fresh run: clear previous outputs for this client.
  for (const p of [join(clientDir, 'published'), join(root, 'outbox', 'slack')]) {
    if (existsSync(p)) rmSync(p, { recursive: true, force: true });
  }

  const dashboard = {
    client: { slug, name: profile.name, city: profile.city, account_manager: profile.account_manager?.name },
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
    publish(clientDir, result.item);

    let escalation = null;
    if (result.outcome === 'escalated') {
      escalation = await escalate({
        root, dashboard, item: result.item, profile,
        failing: result.checks[result.checks.length - 1].failing,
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
      escalation: escalation ? { channel: escalation.notification.channel, to: escalation.notification.to, message: escalation.notification.message } : null,
    });

    const label = { passed: 'PASSED first check', corrected: `CORRECTED in ${result.revisions} revision(s)`, escalated: `ESCALATED after ${result.revisions} revisions` }[result.outcome];
    log(`  ${draft.id.padEnd(28)} ${label}`);
    for (const c of result.checks.slice(1)) log(`      pass ${c.pass}: fixed ${c.fixed.join(', ') || 'nothing it can fix'} -> ${c.status}`);
  }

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
  const slug = arg('client', 'demo-summit-ridge-plumbing');
  runClient(slug, { reviserName: arg('reviser', 'mechanical') }).catch(err => {
    console.error(err.message);
    process.exit(1);
  });
}
