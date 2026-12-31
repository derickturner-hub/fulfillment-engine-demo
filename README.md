# Multi-Agent Fulfillment Engine

A file-backed system for running agency fulfillment work (local SEO, Google Business posts, blogs and city pages) with AI agents, from the account manager's brief to the published page, without letting quality drift.

An account manager files a brief. Specialist agents research keywords, outline and draft it. A deterministic QA gate checks every asset against house rules and the client's own rules. Failures get targeted fixes, up to three passes. Anything still failing is published anyway and handed to the account manager with exactly what's left, so the pipeline never stalls and nothing slips through silently. Account managers, project managers and leadership each get their own view.

**See it without installing anything:** [live dashboard](https://derickturner-hub.github.io/fulfillment-engine-demo/dashboard/) (results from one run across three fictional clients).

**Try it in under a minute:**

```bash
git clone https://github.com/derickturner-hub/fulfillment-engine-demo
cd fulfillment-engine-demo
npm run demo     # runs 10 sample assets for 3 fictional clients
npm run serve    # open http://localhost:4321 to see the dashboard
npm test         # 22 tests
```

Requires Node 18 or newer. No dependencies, no API keys.

**Want to poke at it?** [EXPLORE.md](EXPLORE.md) is a 20-minute hands-on tour: break a draft on purpose, add your own rule, add your own client.

---

## What happens in a run

```mermaid
graph LR
    BR[Brief from account manager] --> KW[Keyword research agent] --> OL[Outline] --> A[Draft from content or SEO agent]
    A --> B[Layer 1: rules check in code]
    B -->|fail| C[Targeted fix: only the failing rules]
    C -->|re-check, max 3 passes| B
    B -->|pass, or nothing left to fix| SR[Layer 2: AI substance review vs. client facts]
    SR --> P[Publish on time]
    P --> E[Anything below the bar: todo + issues log + Slack alert to the account manager]
```

### The dashboard

| View | Who it's for | What it shows |
| :--- | :--- | :--- |
| Pipeline | Anyone | Every asset: its agent chain (brief, research, outline, draft, rules, substance), the substance review with quoted findings, a preview on the client's site or Google profile with a Draft / Published toggle, every fix pass, the final rule check |
| Account manager | AMs | My clients, escalations to approve, send back or reassign, upcoming briefs, and a form to file a new brief |
| Project manager | PMs, ops leads | A board of every asset by stage, past-due flags, workload by account manager, what's due next |
| Operations | Leadership | First-pass rate, share shipped without a person, the most common problems across both layers and the upstream fix for each, estimated AM time saved (adjustable) |
| Client report | Clients | A printable one-page monthly summary in plain language |
| New client | AMs, ops | An onboarding form that produces the client's settings file, including their own rules |

### Two quality layers

| Layer | What checks it | What it catches | What happens on a miss |
| :--- | :--- | :--- | :--- |
| 1. Rules | Plain code (`content-review/lib/qaChecklist.js`) | Formatting, length, structure, headings, contact details in the wrong place, the client's banned phrases | Automatic targeted fixes, up to 3 passes; stops early if a pass can't fix anything |
| 2. Substance | An AI editor with a fixed rubric (`content-review/lib/substance.js`) | Claims not backed by the client's approved facts, promises and regulated claims, off-voice copy, generic filler, missing the brief's goal, and no Move 37 | Goes to the account manager with the exact words quoted and a suggested fix |

**The Move 37 rule.** Named after AlphaGo's Move 37 against Lee Sedol in 2016, the unconventional play estimated at a 1-in-10,000 chance of a human choosing it, which helped win the game. Every brief names an unconventional but sound angle, the drafting agents are told to deliver it, and the AI editor scores whether the piece has an insight a typical competitor page wouldn't. It's a pass/fail gate for long-form pieces and a scored flag for short posts. Novelty never outranks accuracy.

Every substance score has a pass mark, and "claims match approved facts" and "nothing risky" must score 4 of 5 or better. A saved review is tied to the exact text it reviewed: if the text changes, the review no longer counts and the asset goes back to a person.

### The demo clients: one honest run

Three fictional businesses in different industries, each with an account manager, approved facts, its own rules (tone, banned phrases, length targets) and briefs. The agents wrote every draft from its brief and outline; nothing was planted. These are the real results:

| Client | Asset | Rules | Substance | Outcome |
| :--- | :--- | :--- | :--- | :--- |
| Summit Ridge Plumbing | Google post: winter pipes | Pass | Pass | Ready |
| | Google post: slow drains | Pass | "get the problem solved for good" promises a permanent fix | To a person |
| | Blog: repair or replace a water heater | 1,438 words, needs 1,500 | Pass | To a person |
| | City page: Roy, UT | 1,079 words, needs 1,800 | Invented company history ("Many of our Roy calls come from…") and an unverified street reference | To a person |
| Peak Line Roofing | Three Google posts | Pass | Pass, with small details to confirm | Ready |
| Brightside Family Dental | Google post: new patients | Pass | "so there are no surprises" reads as a cost promise | To a person |
| | Google post: whitening | Pass | Pass; flags consent for a before-and-after photo | Ready |
| | Blog: child's first visit | 899 words, this client needs 1,200 | No Move 37: it says what every first-visit article says | To a person |

**What this shows:** when the drafting agents get the rules, AI first drafts mostly pass formatting. Where they actually fall down is depth and substance: running short on long pieces, and stating things nobody approved. That's why the second layer exists.

To see the automatic fixers at work, run `npm run demo:stress`. It runs a set of drafts seeded with every kind of formatting mistake (`fixtures/seeded/`) through the rules check, in a temporary copy, without touching the demo data.


---

## How it is built

| Part | Location | What it does |
| :--- | :--- | :--- |
| Briefs | `clients/<slug>/briefs/` | One file per requested asset: topic, keyword, goal, due date, requested by |
| Agent chain | `pipeline/agents.js` | Brief to keyword research to outline to draft. Replays recorded runs by default; `npm run draft -- --client <slug>` runs the agents live with Claude Code |
| Client settings | `clients/<slug>/profile.json` | Booking link, account manager, brand color, approved `facts` (and a do-not-claim list), and the client's `rules`: tone, banned phrases (with optional replacements), length targets |
| Orchestrator | `CLAUDE.md` | Routes work to the right specialist agent and enforces the run order |
| Specialist agents | `.claude/agents/` | Keyword research, web design, content, SEO. Each re-reads its rule pack every session |
| Rule packs | `domains/*/rules.md` | Single source of truth for each domain's standards |
| Data contracts | `domains/*/schema.json` | JSON Schema (Draft 2020-12) for handoffs between agents |
| Skills | `.claude/commands/` | 8 workflows: site audit, landing pages, long-form blogs, GEO report, Search Console triage, keyword research, GBP post batches, strategy realignment |
| QA engine | `content-review/lib/qaChecklist.js` | Deterministic checks. Rule IDs match `domains/qa/rules.md` |
| Self-correction loop | `pipeline/selfCorrect.js` | Check, fix only what failed, re-check, max 3 passes, stop early when a pass changes nothing |
| Substance review | `content-review/lib/substance.js` | AI editor rubric, scored 1 to 5 against the client's approved facts. Recorded reviews by default; `--review live` runs it with Claude Code |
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

Working: briefs and recorded agent chain, per-client rules and facts, rules engine, substance review (recorded), self-correction loop, mechanical reviser, escalation, preview publisher, all six dashboard views, tests.
Experimental: live drafting, live substance review and the Claude reviser (both run through the Claude Code CLI on your own plan; output quality depends on the prompt and model).
Demo-only: account manager decisions and filed briefs are kept in the browser, not written back to files.
Not included: live CMS and GBP publishing integrations, which are client-specific.

---

Built by Derick Turner.
