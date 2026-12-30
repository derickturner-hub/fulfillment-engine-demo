/**
 * Mechanical reviser. Runs with no AI and no network, so the demo is free and
 * repeatable. It makes the smallest change that clears a failing rule and fixes
 * at most FIXES_PER_PASS rules per pass, the way a targeted revision should.
 *
 * Rules that need real writing (word count, missing sections, schema) are left
 * alone on purpose. Those fail all three passes and get escalated to a person,
 * which is the point of the escalation path. Use the Claude reviser to have a
 * model attempt those as well.
 */
import { sanitizeContent } from '../../content-review/lib/qaUtils.js';

export const FIXES_PER_PASS = 2;

const PHONE = /\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g;

const EMOJI = /\s?\p{Extended_Pictographic}\uFE0F?/gu;

const FIXERS = {
  // "line — they usually" becomes "line. They usually"
  no_em_dashes: item => mapText(item, s => s.replace(/\s*[—–]\s*(\w)/g, (_, c) => `. ${c.toUpperCase()}`).replace(/[—–]/g, ',')),

  no_emojis: item => mapText(item, s => s.replace(EMOJI, '')),

  no_internal_jargon: item => mapText(item, s => s
    .replace(/\s*\([^)]*(search volume|\bKD\b|HQ priority)[^)]*\)/gi, '')
    .replace(/,?\s*(high|low)?\s*search volume/gi, '')
    .replace(/\bHQ priority\b/gi, 'priority')
    .replace(/\bKD\b/g, '')),

  no_hardcoded_phone: item => ({ ...item, body: item.body.replace(PHONE, 'our team') }),

  // Drops any sentence that carries a phone number or URL, then points to the CTA button.
  no_nap_in_body: (item, ctx) => {
    // Split on sentence ends followed by a capital letter, so "example.com" stays whole.
    const sentences = item.body.split(/(?<=[.!?])\s+(?=[A-Z])/);
    const kept = sentences.filter(s => !new RegExp(PHONE.source).test(s) && !/https?:\/\/|\bwww\./i.test(s));
    const removed = kept.length < sentences.length;
    const body = kept.join(' ').trim() + (removed ? ' Use the button below to book a time.' : '');
    return { ...item, body, cta_url: item.cta_url || ctx.profile?.booking_url };
  },

  faq_real_headings: item => ({
    ...item,
    body: item.body.replace(/<p>\s*<(strong|b)>([^<]*\?)\s*<\/(strong|b)>\s*<\/p>/gi, '<h3>$2</h3>'),
  }),

  title_vs_h1: (item, ctx) => {
    const kw = item.primary_keyword || '';
    const nice = kw.charAt(0).toUpperCase() + kw.slice(1);
    return { ...item, title: `${nice} | ${ctx.profile?.name || 'Our Team'}` };
  },

  has_cta_url: (item, ctx) => ({ ...item, cta_url: ctx.profile?.booking_url }),

  has_image_flag: item => ({ ...item, image_flag: 'needs-image' }),
};

function mapText(item, fn) {
  const out = { ...item, body: fn(item.body || '') };
  if (item.title) out.title = fn(item.title);
  if (item.meta_description) out.meta_description = fn(item.meta_description);
  return out;
}

export const mechanicalReviser = {
  name: 'mechanical',
  async revise(item, failures, context) {
    let current = item;
    const fixed = [];
    for (const f of failures) {
      if (fixed.length >= FIXES_PER_PASS) break;
      const fix = FIXERS[f.id];
      if (!fix) continue;
      current = fix(current, context);
      fixed.push(f.id);
    }
    return { item: current, fixed };
  },
};

export { sanitizeContent };
