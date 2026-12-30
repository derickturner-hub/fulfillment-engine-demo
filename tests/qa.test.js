import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runQaChecklist } from '../content-review/lib/qaChecklist.js';

const status = (report, id) => report.rules.find(r => r.id === id)?.status;

const gbp = over => ({
  id: 't', type: 'gbp_post',
  body: 'Short helpful post about drains for local homeowners.',
  cta_url: 'https://example.com/book', image_flag: 'x.jpg', ...over,
});

test('clean GBP post passes', () => {
  assert.equal(runQaChecklist(gbp()).status, 'pass');
});

test('em dash, emoji and jargon fail', () => {
  const r = runQaChecklist(gbp({ body: 'Great deal — act now 🔥 with high search volume.' }));
  assert.equal(status(r, 'no_em_dashes'), 'fail');
  assert.equal(status(r, 'no_emojis'), 'fail');
  assert.equal(status(r, 'no_internal_jargon'), 'fail');
});

test('phone or URL in GBP body fails, missing CTA and image fail', () => {
  const r = runQaChecklist(gbp({ body: 'Call 801-555-0142 or visit www.example.com', cta_url: '', image_flag: '' }));
  assert.equal(status(r, 'no_nap_in_body'), 'fail');
  assert.equal(status(r, 'has_cta_url'), 'fail');
  assert.equal(status(r, 'has_image_flag'), 'fail');
});

const words = n => Array.from({ length: n }, () => 'word').join(' ');
const page = over => ({
  id: 'p', type: 'blog',
  title: 'Water Heater Guide | Summit Ridge',
  meta_description: 'x'.repeat(140),
  primary_keyword: 'water heater',
  body: `<h1>Is Your Water Heater Failing?</h1><p>${words(50)}</p><h2>Key Takeaways</h2><ul><li>a</li></ul><p>${words(1500)}</p><h2>Frequently Asked Questions</h2><h3>Q?</h3><p>Schedule a visit today.</p><script type="application/ld+json">{"@type":"FAQPage"}</script>`,
  ...over,
});

test('well-formed blog passes', () => {
  const r = runQaChecklist(page());
  assert.equal(r.status, 'pass', JSON.stringify(r.rules.filter(x => x.status !== 'pass')));
});

test('title that matches the H1 fails', () => {
  assert.equal(status(runQaChecklist(page({ title: 'Is Your Water Heater Failing?' })), 'title_vs_h1'), 'fail');
});

test('bold-paragraph FAQ questions fail', () => {
  const r = runQaChecklist(page({ body: page().body.replace('<h3>Q?</h3>', '<p><strong>Q?</strong></p>') }));
  assert.equal(status(r, 'faq_real_headings'), 'fail');
});

test('skipped heading level fails', () => {
  const r = runQaChecklist(page({ body: page().body.replace('<h2>Key Takeaways</h2>', '<h4>Key Takeaways</h4><h2>Key Takeaways</h2>') }));
  assert.equal(status(r, 'heading_hierarchy'), 'fail');
});

test('short blog fails word count', () => {
  assert.equal(status(runQaChecklist(page({ body: page().body.replace(words(1500), words(100)) })), 'word_count_depth'), 'fail');
});

test('meta description out of range warns, missing fails', () => {
  assert.equal(status(runQaChecklist(page({ meta_description: 'short' })), 'meta_description_quality'), 'warn');
  assert.equal(status(runQaChecklist(page({ meta_description: '' })), 'meta_description_quality'), 'fail');
});

test('city page needs 7 to 11 H2 sections', () => {
  const r = runQaChecklist(page({ type: 'city_page' }));
  assert.equal(status(r, 'h2_section_depth'), 'fail');
});

test('mechanical fixers keep sentences readable', async () => {
  const { mechanicalReviser } = await import('../pipeline/revisers/mechanical.js');
  const { failingRules } = await import('../content-review/lib/qaChecklist.js');
  const base = { id: 'x', type: 'gbp_post', cta_url: 'https://example.com', image_flag: 'a.jpg' };
  const run = async body => {
    const item = { ...base, body };
    const { item: out } = await mechanicalReviser.revise(item, failingRules(runQaChecklist(item)), {});
    return out.body;
  };
  assert.equal(await run('Gutters clog with leaves and cause ice dams 🍂 Our guards help.'), 'Gutters clog with leaves and cause ice dams. Our guards help.');
  assert.equal(await run('Our guards keep leaves out — so water drains well.'), 'Our guards keep leaves out, so water drains well.');
  assert.equal(await run('Slow drains rarely fix themselves — they usually mean buildup.'), 'Slow drains rarely fix themselves. They usually mean buildup.');
  assert.equal(await run('This is an HQ priority service.'), 'This is a priority service.');
});

test('reviser does not claim a fix when nothing changed', async () => {
  const { mechanicalReviser } = await import('../pipeline/revisers/mechanical.js');
  const item = { id: 'x', type: 'gbp_post', body: 'Plain text.', cta_url: 'https://example.com', image_flag: 'a.jpg' };
  const { fixed } = await mechanicalReviser.revise(item, [{ id: 'no_internal_jargon' }], {});
  assert.deepEqual(fixed, []);
});

test('client rules: banned phrases, replacements and custom limits', async () => {
  const { mechanicalReviser } = await import('../pipeline/revisers/mechanical.js');
  const { failingRules } = await import('../content-review/lib/qaChecklist.js');
  const rules = { banned_phrases: [{ phrase: 'pain-free', use: 'comfortable' }, 'cure'], gbp_max_chars: 60 };
  const item = { id: 'x', type: 'gbp_post', body: 'Whitening is pain-free and quick.', cta_url: 'https://example.com', image_flag: 'a.jpg' };
  const r1 = runQaChecklist(item, rules);
  assert.equal(status(r1, 'client_banned_phrases'), 'fail');
  const { item: fixed } = await mechanicalReviser.revise(item, failingRules(r1), { profile: { rules } });
  assert.equal(fixed.body, 'Whitening is comfortable and quick.');
  assert.equal(status(runQaChecklist(fixed, rules), 'client_banned_phrases'), 'pass');
  // A phrase with no replacement can't be fixed automatically, so it escalates.
  const cure = { ...item, body: 'This will cure sensitivity.' };
  const { fixed: none } = await mechanicalReviser.revise(cure, failingRules(runQaChecklist(cure, rules)), { profile: { rules } });
  assert.deepEqual(none, []);
  // Custom Google post limit.
  assert.equal(status(runQaChecklist({ ...item, body: 'x'.repeat(61) }, rules), 'gbp_length'), 'fail');
  assert.equal(status(runQaChecklist({ ...item, body: 'x'.repeat(61) }), 'gbp_length'), 'pass');
});
