# Multi-Agent Fulfillment Engine

A file-backed system for running agency fulfillment work (local SEO, Google Business posts, blogs and city pages) with AI agents, without letting quality drift.

Specialist agents draft the work. A deterministic QA gate checks every asset against the client's rules. Failures get targeted fixes, up to three passes. Anything still failing is published anyway and handed to a person, so the pipeline never stalls and nothing slips through silently.

**See it without installing anything:** [live dashboard](https://claude.ai/artifact/9LK7urN5qbwVRXQhvRUzsb) (results from one run across three fictional clients).

**Try it in under a minute:**

```bash
git clone https://github.com/derickturner-hub/fulfillment-engine-demo
cd fulfillment-engine-demo
npm run demo     # runs 10 sample assets for 3 fictional clients
npm run serve    # open http://localhost:4321 to see the dashboard
npm test         # 17 tests
```

Requires Node 18 or newer. No dependencies, no API keys.

**Want to poke at it?** [EXPLORE.md](EXPLORE.md) is a 20-minute hands-on tour: break a draft on purpose, add your own rule, add your own client.

---

## What happens in a run

```mermaid
graph LR
    A[Draft from specialist agent] --> B[QA checklist: 17+ deterministic rules]
    B -->|pass or warn| P[Publish]
    B -->|fail| C[Targeted fix: only the failing rules]
    C -->|re-check, max 3 passes| B
    C -->|still failing after 3| P
    P --> E[If still failing: todo + issues log + Slack alert to the account manager]
```

The demo ships with three fictional clients in different industries, each with an account manager and drafted assets containing realistic mistakes. Pick a client from the dropdown on the dashboard.

**Summit Ridge Plumbing** (Ogden, UT), account manager Jordan

| Asset | What was wrong | Result |
| :--- | :--- | :--- |
| Google Business post: winter pipes | Nothing | Passed first check |
| Google Business post: slow drains | Em dash, phone number and URL in the post body, no CTA button | Fixed in 1 pass |
| Blog: repair or replace a water heater | Emoji, em dashes, internal jargon ("search volume"), meta title identical to the H1, FAQ questions styled as bold text instead of headings | Fixed in 3 passes |
| City page: plumber in Roy, UT | Hardcoded phone number, 455 words when the rule is 1,800 to 2,200, only 5 sections | Phone fixed, then escalated |

**Peak Line Roofing** (Boise, ID), account manager Priya

| Asset | What was wrong | Result |
| :--- | :--- | :--- |
| Google Business post: after the windstorm | Nothing | Passed first check |
| Google Business post: gutter guards | Emoji, em dash, internal jargon ("HQ priority"), no image | Fixed in 2 passes |
| Google Business post: roof replacement guide | About 3,800 characters when Google Business posts allow 1,500 | Escalated: cutting it down is an editing call |

**Brightside Family Dental** (Mesa, AZ), account manager Marcus

| Asset | What was wrong | Result |
| :--- | :--- | :--- |
| Google Business post: new patients | Nothing | Passed first check |
| Google Business post: whitening | Phone number and URL in the post body, no CTA button | Fixed in 1 pass |
| Blog: your child's first dental visit | Em dashes, meta title identical to the H1, bold-text FAQs, and about 450 words when blogs need 1,500 | Formatting fixed, then escalated for depth |

The escalations are the point: some problems need a writer, not a regex. The engine fixes what it safely can, ships on time, and tells a person exactly what is left.

---

## How it is built

| Part | Location | What it does |
| :--- | :--- | :--- |
| Orchestrator | `CLAUDE.md` | Routes work to the right specialist agent and enforces the run order |
| Specialist agents | `.claude/agents/` | Keyword research, web design, content, SEO. Each re-reads its rule pack every session |
| Rule packs | `domains/*/rules.md` | Single source of truth for each domain's standards |
| Data contracts | `domains/*/schema.json` | JSON Schema (Draft 2020-12) for handoffs between agents |
| Skills | `.claude/commands/` | 8 workflows: site audit, landing pages, long-form blogs, GEO report, Search Console triage, keyword research, GBP post batches, strategy realignment |
| QA engine | `content-review/lib/qaChecklist.js` | Deterministic checks. Rule IDs match `domains/qa/rules.md` |
| Self-correction loop | `pipeline/selfCorrect.js` | Check, fix only what failed, re-check, max 3 passes |
| Revisers | `pipeline/revisers/` | `mechanical` (free, no AI, used by the demo) and `claude` (Claude Code headless, fixes writing problems too) |
| Escalation | `pipeline/escalate.js` | High-priority todo, `issues/issues-log.md`, Slack alert |
| Runner | `pipeline/run.js` | Runs a client's queue and writes dashboard data |
| Dashboard | `dashboard/` | Static page showing every asset, every pass and what's left for a person |

### QA rules

Universal: `no_emojis`, `no_em_dashes`, `no_internal_jargon`, `no_hardcoded_reviews` (warn).

Pages (blogs and city pages): `no_hardcoded_phone`, `title_vs_h1`, `meta_description_quality`, `primary_keyword`, `heading_hierarchy`, `has_faq_section`, `faq_real_headings`, `key_takeaways` (blogs), `real_intro`, `structured_lists`, `closing_cta`, `schema_markup`, `word_count_depth`, `h2_section_depth` (city pages).

Google Business posts: `no_nap_in_body`, `has_cta_url`, `has_image_flag`, `gbp_length`.

Only `fail` triggers a fix pass. `warn` is reported but never blocks.

Check a single asset: `node content-review/lib/qaChecklist.js path/to/item.json`

---

## Running it on real work

- **Add a client:** create `clients/<slug>/profile.json` and drop drafts in `clients/<slug>/queue/`, then `node pipeline/run.js --client <slug>`.
- **Let Claude fix writing problems:** `npm run demo:claude` uses the Claude Code CLI (`claude -p`) on your existing plan to make targeted revisions, including the ones the mechanical reviser can't, like expanding a thin page. Requires Claude Code installed and logged in.
- **Send real Slack alerts:** set `SLACK_WEBHOOK_URL`. Without it, alerts are written to `outbox/slack/` instead.
- **Publish for real:** `publish()` in `pipeline/run.js` saves each final asset and renders a preview page with `pipeline/publishers/preview.js` (a page on a sample client website, or a mock Google Business post). Swap that publisher for a WordPress, GoHighLevel or Google Business Profile call.

## Status

Working: QA engine, self-correction loop, mechanical reviser, escalation, runner, dashboard, tests.
Experimental: the Claude reviser (works through the Claude Code CLI; output quality depends on the prompt and model).
Not included: live CMS and GBP publishing integrations, which are client-specific.

---

Built by Derick Turner.
