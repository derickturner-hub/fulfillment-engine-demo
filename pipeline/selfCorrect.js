/**
 * Phase 7 self-correction loop (domains/qa/self-correction.md).
 *
 * 1. Run the QA checklist.
 * 2. If anything fails, ask the reviser for a targeted revision of only the failing rules.
 * 3. Re-check. Repeat up to maxRevisions times, or stop early when a pass fixes nothing.
 * 4. Never block: the caller publishes either way and escalates if failures remain.
 */
import { runQaChecklist, failingRules } from '../content-review/lib/qaChecklist.js';

export const MAX_REVISIONS = 3;

/**
 * @param {object} item - Drafted asset.
 * @param {object} reviser - { name, revise(item, failures, context) -> Promise<{ item, fixed: string[] }> }
 * @param {object} context - Client profile and anything the reviser needs.
 * @returns {Promise<{ item, outcome: 'passed'|'corrected'|'escalated', checks: object[], revisions: number }>}
 */
export async function runSelfCorrection(item, reviser, context = {}, maxRevisions = MAX_REVISIONS) {
  let current = item;
  const clientRules = context.profile?.rules || {};
  let report = runQaChecklist(current, clientRules);
  const checks = [{ pass: 0, status: report.status, counts: report.counts, failing: summarize(report), fixed: [] }];
  let revisions = 0;

  while (report.status === 'fail' && revisions < maxRevisions) {
    revisions++;
    const { item: revised, fixed } = await reviser.revise(current, failingRules(report), context);
    current = revised;
    report = runQaChecklist(current, clientRules);
    checks.push({ pass: revisions, status: report.status, counts: report.counts, failing: summarize(report), fixed });
    // A pass that changed nothing will not change anything next time either: stop and hand it to a person.
    if (!fixed.length) break;
  }

  const outcome = report.status !== 'fail'
    ? (revisions === 0 ? 'passed' : 'corrected')
    : 'escalated';

  return { item: current, outcome, checks, revisions, report };
}

function summarize(report) {
  return failingRules(report).map(r => ({ id: r.id, detail: r.detail }));
}
