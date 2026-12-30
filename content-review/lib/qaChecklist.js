/**
 * QA engine. Deterministic checks run against every drafted asset before it is
 * published. Rule IDs map 1:1 to domains/qa/rules.md.
 *
 * Item shape:
 * {
 *   id, type: 'blog' | 'city_page' | 'gbp_post',
 *   title, meta_description, primary_keyword,   // pages
 *   body,                                         // HTML for pages, plain text for GBP posts
 *   cta_url, image_flag                           // GBP posts
 * }
 *
 * Returns { item_id, type, status: 'pass' | 'warn' | 'fail', counts, rules[] }.
 * Only 'fail' triggers the self-correction loop. 'warn' never blocks.
 */
import { rule, stripTags, wordCount, tagTexts, headingLevels, norm } from './qaUtils.js';

const EMOJI = /\p{Extended_Pictographic}/u;
const EM_DASH = /[—–]/;
const PHONE = /\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/;
const RAW_URL = /https?:\/\/|\bwww\./i;
const JARGON = [
  /search volume/i,
  /keyword difficulty/i,
  /\bKD\b/,
  /\bMSV\b/,
  /HQ priority/i,
  /below reporting threshold/i,
];
const CTA_WORDS = /\b(call|schedule|book|contact|request|get (a|your) (free )?(quote|estimate)|reach out)\b/i;

export const LIMITS = {
  blog: { minWords: 1500, maxWords: 2000 },
  city_page: { minWords: 1800, maxWords: 2200, minH2: 7, maxH2: 11 },
  gbp_post: { maxChars: 1500 },
  metaDescription: { min: 120, max: 160 },
  introMinWords: 40,
};

function brandChecks(text, results) {
  const emoji = text.match(EMOJI);
  results.push(rule('no_emojis', 'No emojis', 'brand',
    emoji ? 'fail' : 'pass',
    emoji ? `Emoji found: "${emoji[0]}". Remove all emojis.` : 'Clean'));

  const dashes = (text.match(/[—–]/g) || []).length;
  results.push(rule('no_em_dashes', 'No em dashes', 'brand',
    dashes ? 'fail' : 'pass',
    dashes ? `${dashes} em/en dash(es) found. Rewrite with commas, colons or periods.` : 'Clean'));

  const jargon = JARGON.map(re => text.match(re)).filter(Boolean).map(m => m[0]);
  results.push(rule('no_internal_jargon', 'No internal jargon', 'brand',
    jargon.length ? 'fail' : 'pass',
    jargon.length ? `Internal terms in client copy: ${[...new Set(jargon)].join(', ')}. Remove them.` : 'Clean'));

  const reviews = text.match(/\b(\d{1,3})\+?\s+(?:\w+[- ])?(?:star\s+)?reviews\b/i);
  const lowCount = reviews && Number(reviews[1]) < 100;
  results.push(rule('no_hardcoded_reviews', 'Review counts only at 100+ and from a live source', 'brand',
    reviews ? 'warn' : 'pass',
    reviews
      ? `Hardcoded review count "${reviews[0]}"${lowCount ? ' is under 100' : ''}. Confirm a live source or remove.`
      : 'Clean'));
}

function pageChecks(item, results) {
  const html = item.body || '';
  const text = stripTags(html);
  const h1s = tagTexts(html, 'h1');
  const h2s = tagTexts(html, 'h2');
  const levels = headingLevels(html);
  const limits = ACTIVE[item.type];

  // Phone numbers in body copy (call tracking numbers vary by source).
  const phone = text.match(PHONE);
  results.push(rule('no_hardcoded_phone', 'No hardcoded phone numbers in body copy', 'brand',
    phone ? 'fail' : 'pass',
    phone ? `Phone number "${phone[0]}" in body. Replace with a text CTA.` : 'Clean'));

  // Title vs H1.
  const t = norm(item.title);
  const h = norm(h1s[0]);
  let titleStatus = 'pass';
  let titleDetail = 'Title and H1 differ';
  if (!h1s.length) { titleStatus = 'fail'; titleDetail = 'No <h1> found.'; }
  else if (!t) { titleStatus = 'fail'; titleDetail = 'No meta title set.'; }
  else if (t === h || t.includes(h) || h.includes(t)) {
    titleStatus = 'fail';
    titleDetail = `Meta title "${item.title}" is the same as, or contains, the H1 "${h1s[0]}". Rewrite the title so it differs meaningfully.`;
  }
  results.push(rule('title_vs_h1', 'Meta title differs from H1', 'structure', titleStatus, titleDetail));

  // Meta description.
  const md = (item.meta_description || '').trim();
  const mdLen = md.length;
  const { min, max } = LIMITS.metaDescription;
  results.push(rule('meta_description_quality', 'Meta description present, 120 to 160 characters', 'structure',
    !md ? 'fail' : (mdLen < min || mdLen > max) ? 'warn' : 'pass',
    !md ? 'Meta description missing.' : `${mdLen} characters${mdLen < min || mdLen > max ? ' (outside 120 to 160)' : ''}.`));

  // Primary keyword in H1 or opening.
  const kw = norm(item.primary_keyword);
  const opening = norm(text.split(' ').slice(0, 100).join(' '));
  const kwFound = kw && (norm(h1s[0]).includes(kw) || opening.includes(kw));
  results.push(rule('primary_keyword', 'Primary keyword in H1 or first 100 words', 'structure',
    !kw ? 'fail' : kwFound ? 'pass' : 'fail',
    !kw ? 'No primary keyword assigned.' : kwFound ? `"${item.primary_keyword}" found.` : `"${item.primary_keyword}" not in H1 or opening. Work it into the H1 or intro.`));

  // Heading hierarchy.
  const problems = [];
  if (h1s.length !== 1) problems.push(`${h1s.length} <h1> tags (need exactly 1)`);
  if (!h2s.length) problems.push('no <h2> sections');
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] > levels[i - 1] + 1) problems.push(`<h${levels[i - 1]}> jumps to <h${levels[i]}>`);
  }
  results.push(rule('heading_hierarchy', 'Clean H1 > H2 > H3 cascade', 'structure',
    problems.length ? 'fail' : 'pass',
    problems.length ? `Fix: ${[...new Set(problems)].join('; ')}.` : 'Clean'));

  // FAQ section.
  const faqHeading = h2s.find(x => /faq|frequently asked/i.test(x));
  results.push(rule('has_faq_section', 'Has an FAQ section', 'structure',
    faqHeading ? 'pass' : 'fail',
    faqHeading ? `Found "${faqHeading}".` : 'No FAQ <h2>. Add a Frequently Asked Questions section.'));

  const fakeFaq = html.match(/<p>\s*<(strong|b)>[^<]*\?\s*<\/(strong|b)>\s*<\/p>/gi) || [];
  results.push(rule('faq_real_headings', 'FAQ questions are real <h3> headings', 'structure',
    fakeFaq.length ? 'fail' : 'pass',
    fakeFaq.length ? `${fakeFaq.length} FAQ question(s) styled as bold paragraphs. Convert to <h3>.` : 'Clean'));

  // Blog-only: Key Takeaways.
  if (item.type === 'blog') {
    const kt = h2s.some(x => /key takeaways/i.test(x));
    results.push(rule('key_takeaways', 'Blog has a Key Takeaways section', 'structure',
      kt ? 'pass' : 'fail',
      kt ? 'Found.' : 'No "Key Takeaways" <h2> after the intro.'));
  }

  // Intro before first H2.
  const firstH2 = html.search(/<h2\b/i);
  const h1End = html.search(/<\/h1>/i);
  const introWords = firstH2 > -1 ? wordCount(html.slice(h1End > -1 ? h1End : 0, firstH2)) : wordCount(html);
  results.push(rule('real_intro', 'Intro of 40+ words before the first H2', 'prose',
    introWords >= LIMITS.introMinWords ? 'pass' : 'warn', `${introWords} words.`));

  results.push(rule('structured_lists', 'Uses at least one list', 'prose',
    /<(ul|ol)\b/i.test(html) ? 'pass' : 'warn',
    /<(ul|ol)\b/i.test(html) ? 'Found.' : 'No <ul> or <ol>.'));

  const paras = tagTexts(html, 'p');
  const last = paras[paras.length - 1] || '';
  results.push(rule('closing_cta', 'Ends with a call to action', 'prose',
    CTA_WORDS.test(last) ? 'pass' : 'warn',
    CTA_WORDS.test(last) ? 'Found.' : 'Last paragraph has no clear call to action.'));

  // Schema.
  const hasSchema = /application\/ld\+json/i.test(html);
  const hasFaqSchema = /"@type"\s*:\s*"FAQPage"/i.test(html);
  results.push(rule('schema_markup', 'JSON-LD schema present', 'depth',
    !hasSchema ? 'fail' : (faqHeading && !hasFaqSchema) ? 'warn' : 'pass',
    !hasSchema ? 'No JSON-LD schema.' : (faqHeading && !hasFaqSchema) ? 'FAQ copy present without FAQPage schema.' : 'Found.'));

  // Depth.
  const words = wordCount(html);
  const inRange = words >= limits.minWords && words <= limits.maxWords;
  results.push(rule('word_count_depth', `Word count ${limits.minWords} to ${limits.maxWords}`, 'depth',
    inRange ? 'pass' : 'fail',
    `${words} words${inRange ? '' : `; needs ${limits.minWords} to ${limits.maxWords}`}.`));

  if (item.type === 'city_page') {
    const ok = h2s.length >= limits.minH2 && h2s.length <= limits.maxH2;
    results.push(rule('h2_section_depth', `City page has ${limits.minH2} to ${limits.maxH2} H2 sections`, 'depth',
      ok ? 'pass' : 'fail', `${h2s.length} <h2> sections${ok ? '' : `; needs ${limits.minH2} to ${limits.maxH2}`}.`));
  }
}

function gbpChecks(item, results) {
  const body = String(item.body || '');
  const nap = [body.match(PHONE)?.[0], body.match(RAW_URL)?.[0]].filter(Boolean);
  results.push(rule('no_nap_in_body', 'No phone numbers or URLs in post body', 'channel',
    nap.length ? 'fail' : 'pass',
    nap.length ? `Found in body: ${nap.join(', ')}. Move to the CTA button.` : 'Clean'));

  results.push(rule('has_cta_url', 'CTA button URL set', 'channel',
    item.cta_url ? 'pass' : 'fail', item.cta_url ? item.cta_url : 'No CTA URL.'));

  results.push(rule('has_image_flag', 'Image attached or flagged', 'channel',
    item.image_flag ? 'pass' : 'fail', item.image_flag ? 'Set.' : 'No image flag.'));

  const chars = body.length;
  results.push(rule('gbp_length', 'Post within the character limit', 'channel',
    chars <= ACTIVE.gbp_post.maxChars ? 'pass' : 'fail', `${chars} characters (limit ${ACTIVE.gbp_post.maxChars.toLocaleString()}).`));
}

/**
 * Client-specific rules come from clients/<slug>/profile.json "rules" and override
 * the house defaults without touching code:
 *   banned_phrases   words or phrases this client never allows (fails, goes to a person)
 *   blog_words       [min, max] word count for blogs
 *   city_words       [min, max] word count for city pages
 *   city_sections    [min, max] H2 sections for city pages
 *   gbp_max_chars    character limit for Google Business posts
 *   tone             guidance passed to the AI agents (not checked by code)
 */
export function effectiveLimits(clientRules = {}) {
  const r = clientRules || {};
  return {
    ...LIMITS,
    blog: r.blog_words ? { minWords: r.blog_words[0], maxWords: r.blog_words[1] } : LIMITS.blog,
    city_page: {
      ...LIMITS.city_page,
      ...(r.city_words ? { minWords: r.city_words[0], maxWords: r.city_words[1] } : {}),
      ...(r.city_sections ? { minH2: r.city_sections[0], maxH2: r.city_sections[1] } : {}),
    },
    gbp_post: r.gbp_max_chars ? { maxChars: r.gbp_max_chars } : LIMITS.gbp_post,
  };
}

let ACTIVE = LIMITS;

// banned_phrases entries are "phrase" or { "phrase": "pain-free", "use": "comfortable" }.
export function bannedList(clientRules = {}) {
  return (clientRules?.banned_phrases || []).map(b => (typeof b === 'string' ? { phrase: b } : b));
}
export function phraseRegex(phrase, flags = 'i') {
  return new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, flags);
}

export function runQaChecklist(item, clientRules = {}) {
  const results = [];
  ACTIVE = effectiveLimits(clientRules);
  const visible = item.type === 'gbp_post' ? String(item.body || '') : `${item.title || ''} ${item.meta_description || ''} ${stripTags(item.body)}`;

  brandChecks(visible, results);
  const banned = bannedList(clientRules).filter(b => phraseRegex(b.phrase).test(visible)).map(b => b.phrase);
  if (clientRules?.banned_phrases?.length) {
    results.push(rule('client_banned_phrases', 'No phrases this client has banned', 'client',
      banned.length ? 'fail' : 'pass',
      banned.length ? `Banned for this client: ${banned.join(', ')}. Needs a rewrite by a person or the AI reviser.` : 'Clean'));
  }
  if (item.type === 'gbp_post') gbpChecks(item, results);
  else if (item.type === 'blog' || item.type === 'city_page') pageChecks(item, results);
  else throw new Error(`Unknown item type: ${item.type}`);

  const counts = { pass: 0, warn: 0, fail: 0 };
  results.forEach(r => counts[r.status]++);

  return {
    item_id: item.id,
    type: item.type,
    status: counts.fail ? 'fail' : counts.warn ? 'warn' : 'pass',
    counts,
    rules: results,
  };
}

export function failingRules(report) {
  return report.rules.filter(r => r.status === 'fail');
}

// CLI: node content-review/lib/qaChecklist.js path/to/item.json
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const { readFileSync } = await import('node:fs');
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: node content-review/lib/qaChecklist.js <item.json>');
    process.exit(2);
  }
  const report = runQaChecklist(JSON.parse(readFileSync(file, 'utf8')));
  for (const r of report.rules) console.log(`${r.status.toUpperCase().padEnd(4)}  ${r.id.padEnd(26)} ${r.detail}`);
  console.log(`\nOverall: ${report.status.toUpperCase()}  (${report.counts.pass} pass, ${report.counts.warn} warn, ${report.counts.fail} fail)`);
  process.exit(report.status === 'fail' ? 1 : 0);
}
