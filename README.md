# Multi-Agent Fulfillment Engine

A file-backed system for running agency fulfillment work (local SEO, Google Business posts, blogs and city pages) with AI agents, from the account manager's brief to the published page, without letting quality drift.

An account manager files a brief. Specialist agents research keywords, outline and draft it. A deterministic QA gate checks every asset against house rules and the client's own rules. Failures get targeted fixes, up to three passes. Anything still failing is published anyway and handed to the account manager with exactly what's left, so the pipeline never stalls and nothing slips through silently. Account managers, project managers and leadership each get their own view.

**See it without installing anything:** [live dashboard](https://claude.ai/artifact/9LK7urN5qbwVRXQhvRUzsb) (results from one run across three fictional clients).

**Try it in under a minute:**

```bash
git clone https://github.com/derickturner-hub/fulfillment-engine-demo
cd fulfillment-engine-demo
npm run demo     # runs 10 sample assets for 3 fictional clients
npm run serve    # open http://localhost:4321 to see the dashboard
npm test         # 19 tests
```

Requires Node 18 or newer. No dependencies, no API keys.

**Want to poke at it?** [EXPLORE.md](EXPLORE.md) is a 20-minute hands-on tour: break a draft on purpose, add your own rule, add your own client.

---

## What happens in a run

```mermaid
graph LR
    BR[Brief from account manager] --> KW[Keyword research agent] --> OL[Outline] --> A[Draft from content or SEO agent]
    A --> B[QA checklist: house rules + client rules]
    B -->|pass or warn| P[Publish]
    B -->|fail| C[Targeted fix: only the failing rules]
    C -->|re-check, max 3 passes| B
    C -->|still failing after 3| P
    P --> E[If still failing: todo + issues log + Slack alert to the account manager]
```

### The dashboard

| View | Who it's for | What it shows |
| :--- | :--- | :--- |
| Pipeline | Anyone | Every asset: its agent chain (brief, research, outline, draft), a preview on the client's site or Google profile with a Draft / Published toggle, every fix pass, the final rule check |
| Account manager | AMs | My clients, escalations to approve, send back or reassign, upcoming briefs, and a form to file a new brief |
| Project manager | PMs, ops leads | A board of every asset by stage, past-due flags, workload by account manager, what's due next |
| Operations | Leadership | First-pass rate, share shipped without a person, the rules that fail most and the upstream fix for each, estimated AM time saved (adjustable) |
| Client report | Clients | A printable one-page monthly summary in plain language |
| New client | AMs, ops | An onboarding form that produces the client's settings file, including their own rules |

### The demo clients

The demo ships with three fictional clients in different industries, each with an account manager, its own rules (tone, banned phrases, length targets) and briefs that run through the agents. The drafts come from a recorded agent run, and some realistic mistakes were seeded into them so every rule gets exercised. Pick a client from the dropdown on the dashboard.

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
| Google Business post: whitening | Phone number and URL in the post body, no CTA button, and "pain-free," which this client bans (preferred word: "comfortable") | Fixed in 1 pass |
| Blog: your child's first dental visit | Em dashes, meta title identical to the H1, bold-text FAQs, and about 450 words when this client's blogs need 1,200 | Formatting fixed, then escalated for depth |

The escalations are the point: some problems need a writer, not a regex. The engine fixes what it safely can, ships on time, and tells a person exactly what is left.

---

## How it is built

| Part | Location | What it does |
| :--- | :--- | :--- |
| Briefs | `clients/<slug>/briefs/` | One file per requested asset: topic, keyword, goal, due date, requested by |
| Agent chain | `pipeline/agents.js` | Brief to keyword research to outline to draft. Replays recorded runs by default; `npm run draft -- --client <slug>` runs the agents live with Claude Code |
| Client settings | `clients/<slug>/profile.json` | Booking link, account manager, brand color and the client's `rules`: tone, banned phrases (with optional replacements), length targets |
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
| Publisher | `pipeline/publishers/preview.js` | Renders each asset on a sample client site or Google profile. Swap for a CMS, GoHighLevel or Google call |
| Dashboard | `dashboard/` | Static page with the six views above |

### QA rules

Universal: `no_emojis`, `no_em_dashes`, `no_internal_jargon`, `no_hardcoded_reviews` (warn).

Pages (blogs and city pages): `no_hardcoded_phone`, `title_vs_h1`, `meta_description_quality`, `primary_keyword`, `heading_hierarchy`, `has_faq_section`, `faq_real_headings`, `key_takeaways` (blogs), `real_intro`, `structured_lists`, `closing_cta`, `schema_markup`, `word_count_depth`, `h2_section_depth` (city pages).

Google Business posts: `no_nap_in_body`, `has_cta_url`, `has_image_flag`, `gbp_length`.

Per client (from `profile.json` `rules`): `client_banned_phrases`, plus custom limits for blog and city page length, city page sections and Google post length. A banned phrase with a `use` replacement is fixed automatically; one without goes to a person.

Only `fail` triggers a fix pass. `warn` is reported but never blocks.

Check a single asset: `node content-review/lib/qaChecklist.js path/to/item.json`

---

## Running it on real work

- **Add a client:** use the New client view (or copy an existing `profile.json`), file briefs in `clients/<slug>/briefs/`, run `npm run draft -- --client <slug>` to have the agents draft them, then `node pipeline/run.js --client <slug>`. You can also drop finished drafts straight into `clients/<slug>/queue/`.
- **Let Claude fix writing problems:** `npm run demo:claude` uses the Claude Code CLI (`claude -p`) on your existing plan to make targeted revisions, including the ones the mechanical reviser can't, like expanding a thin page. Requires Claude Code installed and logged in.
- **Send real Slack alerts:** set `SLACK_WEBHOOK_URL`. Without it, alerts are written to `outbox/slack/` instead.
- **Publish for real:** `publish()` in `pipeline/run.js` saves each final asset and renders a preview page with `pipeline/publishers/preview.js` (a page on a sample client website, or a mock Google Business post). Swap that publisher for a WordPress, GoHighLevel or Google Business Profile call.

## Status

Working: briefs and recorded agent chain, per-client rules, QA engine, self-correction loop, mechanical reviser, escalation, preview publisher, all six dashboard views, tests.
Experimental: live drafting and the Claude reviser (both run through the Claude Code CLI on your own plan; output quality depends on the prompt and model).
Demo-only: account manager decisions and filed briefs are kept in the browser, not written back to files.
Not included: live CMS and GBP publishing integrations, which are client-specific.

---

Built by Derick Turner.
