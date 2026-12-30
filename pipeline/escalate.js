/**
 * Graceful escalation (domains/qa/rules.md, Phase 7 step 3).
 * Called when failures remain after the last revision. Never blocks publishing.
 *
 * 1. Adds a high-priority todo to the client's dashboard data.
 * 2. Appends to issues/issues-log.md.
 * 3. Notifies the account manager. Posts to Slack only if SLACK_WEBHOOK_URL is set;
 *    otherwise writes the message to outbox/slack/ so it can be shown in a demo.
 */
import { appendFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export async function escalate({ root, dashboard, item, failing, profile, revisions }) {
  const ruleList = failing.map(f => f.id).join(', ');
  const stamp = new Date().toISOString();

  const todo = {
    id: `qa-flag-${item.id}`,
    text: `${item.title || item.id} (${item.type}) still fails QA after ${revisions} self-correction attempts: ${ruleList}`,
    done: false,
    priority: 'high',
    created_at: stamp,
  };
  dashboard.todos = dashboard.todos.filter(t => t.id !== todo.id);
  dashboard.todos.push(todo);

  const issuesDir = join(root, 'issues');
  mkdirSync(issuesDir, { recursive: true });
  const logFile = join(issuesDir, 'issues-log.md');
  if (!existsSync(logFile)) writeFileSync(logFile, '# Issues Log\n\nQA escalations written by the pipeline.\n');
  appendFileSync(logFile, [
    '',
    `## ${stamp} | ${profile.name} | ${item.id}`,
    `- Asset: ${item.title || item.id} (${item.type})`,
    `- Published anyway: yes (pipeline never blocks)`,
    `- Still failing after ${revisions} revisions:`,
    ...failing.map(f => `  - \`${f.id}\`: ${f.detail}`),
    `- Assigned: ${profile.account_manager?.name || 'unassigned'}`,
    '',
  ].join('\n'));

  const am = profile.account_manager || {};
  const message = [
    `Hi ${am.name || 'team'}, ${({ gbp_post: 'a Google Business post', blog: 'a blog post', city_page: 'a city page' })[item.type] || `a ${item.type.replace('_', ' ')}`} for ${profile.name} was published but still fails QA after ${revisions} automatic fixes.`,
    `Asset: ${item.title || item.id}`,
    `Still failing:`,
    ...failing.map(f => `- ${f.id}: ${f.detail}`),
    `It's on the ${profile.name} dashboard as a high-priority todo.`,
  ].join('\n');

  let channel = 'outbox';
  if (process.env.SLACK_WEBHOOK_URL) {
    const res = await fetch(process.env.SLACK_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: `${am.slack || ''} ${message}`.trim() }),
    });
    channel = res.ok ? 'slack' : `slack-error-${res.status}`;
  } else {
    const outbox = join(root, 'outbox', 'slack');
    mkdirSync(outbox, { recursive: true });
    writeFileSync(join(outbox, `${profile.slug}-${item.id}.md`), `To: ${am.slack || am.name || 'account manager'}\n\n${message}\n`);
  }

  return { todo, notification: { channel, to: am.slack || am.name, message } };
}
