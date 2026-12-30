/**
 * Stress test: runs the drafts in fixtures/seeded/ (deliberately seeded with
 * emojis, em dashes, jargon, phone numbers, title = H1, fake FAQ headings and
 * more) through the rules check and automatic fixes. Uses a temporary copy, so
 * your real client folders and dashboard data are untouched.
 *
 *   npm run demo:stress
 */
import { mkdtempSync, cpSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runClient } from '../pipeline/run.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'mafe-stress-'));
cpSync(join(ROOT, 'clients'), join(tmp, 'clients'), { recursive: true });
cpSync(join(ROOT, 'domains'), join(tmp, 'domains'), { recursive: true });
for (const slug of readdirSync(join(ROOT, 'fixtures', 'seeded'))) {
  rmSync(join(tmp, 'clients', slug, 'queue'), { recursive: true, force: true });
  rmSync(join(tmp, 'clients', slug, 'reviews'), { recursive: true, force: true });
  cpSync(join(ROOT, 'fixtures', 'seeded', slug, 'queue'), join(tmp, 'clients', slug, 'queue'), { recursive: true });
}
console.log('Stress test: seeded drafts, rules check and automatic fixes only (substance reviews are for the honest run).');
for (const slug of readdirSync(join(ROOT, 'fixtures', 'seeded'))) await runClient(slug, { root: tmp, reviewMode: 'off' });
rmSync(tmp, { recursive: true, force: true });
