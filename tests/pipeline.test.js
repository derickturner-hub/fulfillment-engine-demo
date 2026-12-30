import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSelfCorrection } from '../pipeline/selfCorrect.js';
import { mechanicalReviser } from '../pipeline/revisers/mechanical.js';
import { runClient } from '../pipeline/run.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('loop stops after 3 revisions and escalates when it cannot fix', async () => {
  const neverFixes = { name: 'stub', revise: async item => ({ item, fixed: [] }) };
  const item = { id: 'x', type: 'gbp_post', body: 'Call 801-555-0142', cta_url: 'u', image_flag: 'i' };
  const r = await runSelfCorrection(item, neverFixes, {});
  assert.equal(r.revisions, 3);
  assert.equal(r.outcome, 'escalated');
  assert.equal(r.checks.length, 4);
});

test('loop does not revise an asset that already passes', async () => {
  let calls = 0;
  const counting = { name: 'stub', revise: async item => { calls++; return { item, fixed: [] }; } };
  const item = { id: 'x', type: 'gbp_post', body: 'Clean post.', cta_url: 'u', image_flag: 'i' };
  const r = await runSelfCorrection(item, counting, {});
  assert.equal(r.outcome, 'passed');
  assert.equal(calls, 0);
});

test('mechanical reviser clears a fixable GBP post in one pass', async () => {
  const item = { id: 'x', type: 'gbp_post', body: 'Drains clog — fast. Call 801-555-0142 today.', cta_url: '', image_flag: 'i' };
  const r = await runSelfCorrection(item, mechanicalReviser, { profile: { booking_url: 'https://example.com/b' } });
  assert.equal(r.outcome, 'corrected');
  assert.ok(!/801/.test(r.item.body));
  assert.equal(r.item.cta_url, 'https://example.com/b');
});

test('demo client produces passed, corrected and escalated outcomes plus escalation artifacts', async () => {
  const root = mkdtempSync(join(tmpdir(), 'mafe-'));
  cpSync(join(ROOT, 'clients'), join(root, 'clients'), { recursive: true });
  cpSync(join(ROOT, 'domains'), join(root, 'domains'), { recursive: true });
  const d = await runClient('demo-summit-ridge-plumbing', { root, quiet: true });
  assert.deepEqual(
    { passed: d.summary.passed, corrected: d.summary.corrected, escalated: d.summary.escalated },
    { passed: 1, corrected: 2, escalated: 1 },
  );
  assert.equal(d.todos.length, 1);
  assert.equal(d.todos[0].priority, 'high');
  assert.ok(readFileSync(join(root, 'issues', 'issues-log.md'), 'utf8').includes('city-roy-ut'));
  assert.equal(readdirSync(join(root, 'outbox', 'slack')).length, 1);
  assert.ok(existsSync(join(root, 'dashboard', 'data', 'demo-summit-ridge-plumbing.json')));
  const published = readdirSync(join(root, 'clients', 'demo-summit-ridge-plumbing', 'published'));
  assert.equal(published.filter(f => f.endsWith('.json')).length, 4);
  assert.equal(published.filter(f => f.endsWith('.html')).length, 4, 'one preview page per asset');
});

test('publisher renders a preview page for every published asset', async () => {
  const { renderPreview, searchSnippet } = await import('../pipeline/publishers/preview.js');
  const profile = { name: 'Test Co', city: 'Ogden, UT', booking_url: 'https://example.com/test/book', brand_color: '#123456' };
  const gbp = renderPreview({ id: 'g', type: 'gbp_post', body: 'Hello <b>there</b>', cta_url: '', image_flag: '' }, profile);
  assert.match(gbp, /^<!DOCTYPE html>/);
  assert.match(gbp, /No button/);
  assert.ok(!gbp.includes('<b>there</b>'), 'GBP text is escaped');
  const blog = renderPreview({ id: 'b', type: 'blog', title: 'T', body: '<h1>Hi</h1><p>x</p><script>alert(1)</script>' }, profile);
  assert.match(blog, /<h1>Hi<\/h1>/);
  assert.ok(!blog.includes('alert(1)'));
  assert.equal(searchSnippet({ id: 'b', type: 'blog', title: 'T', primary_keyword: 'water heater Ogden' }, profile).url, 'example.com/test/blog/water-heater-ogden');
});

test('every demo asset carries its brief and recorded agent run', async () => {
  const { loadChain } = await import('../pipeline/agents.js');
  const { readdirSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  for (const slug of readdirSync('clients').filter(d => d.startsWith('demo-'))) {
    const q = join('clients', slug, 'queue');
    for (const f of readdirSync(q).filter(f => f.endsWith('.json'))) {
      const id = JSON.parse(readFileSync(join(q, f), 'utf8')).id;
      const c = loadChain(join('clients', slug), id);
      assert.ok(c, `${slug}/${id} has a brief`);
      assert.ok(c.research && c.outline, `${slug}/${id} has research and an outline`);
    }
  }
});
