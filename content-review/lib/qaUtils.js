/**
 * Shared helpers for the QA engine.
 */

/**
 * Builds one standardized rule result.
 *
 * @param {string} id - Rule ID (matches domains/qa/rules.md).
 * @param {string} name - Human-readable rule title.
 * @param {string} category - 'brand' | 'structure' | 'prose' | 'depth' | 'channel'.
 * @param {'pass'|'warn'|'fail'} status - Result.
 * @param {string} detail - What was found. Failing details are what the reviser is told to fix.
 */
export function rule(id, name, category, status, detail) {
  return { id, name, category, status, detail };
}

/** Removes HTML tags and collapses whitespace. */
export function stripTags(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Counts words in visible text. */
export function wordCount(html) {
  const text = stripTags(html);
  return text ? text.split(' ').filter(Boolean).length : 0;
}

/** Returns the inner text of every match of a tag, in order. */
export function tagTexts(html, tag) {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  const out = [];
  let m;
  while ((m = re.exec(String(html || '')))) out.push(stripTags(m[1]));
  return out;
}

/** Returns heading levels (1-6) in document order. */
export function headingLevels(html) {
  const re = /<h([1-6])\b/gi;
  const out = [];
  let m;
  while ((m = re.exec(String(html || '')))) out.push(Number(m[1]));
  return out;
}

/** Normalizes text for comparison. */
export function norm(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Converts em and en dashes to plain punctuation.
 * Kept from the original engine; used by the mechanical reviser.
 */
export function sanitizeContent(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/ +/g, ' ')
    .trim();
}
