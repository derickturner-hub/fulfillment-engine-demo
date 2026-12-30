# Explore It Yourself

A hands-on tour of the engine, about 20 minutes. Each exercise changes one thing and shows you what the engine does with it. Nothing here touches the internet or needs an API key.

**You need:** Node 18 or newer, a terminal, and a text editor.

```bash
git clone https://github.com/derickturner-hub/fulfillment-engine-demo
cd fulfillment-engine-demo
```

To undo everything you change in these exercises at any time, run `git checkout .` and then `npm run demo`.

---

## 1. Run it and open the dashboard (2 minutes)

```bash
npm run demo
npm run serve
```

Open http://localhost:4321. Read the "Start here" box, then open a few assets. Then try the tabs along the top: Account manager (approve an escalation), Project manager (watch the card move), Operations, Client report and New client.

In the Pipeline view, open a few assets. Each one shows a preview of the content where it would live (a page on the client's website, or a post on their Google profile) with a Draft / Published toggle, the draft text next to the published text, every pass of the fix loop, and the final rule check.

The terminal output from `npm run demo` tells the same story in text: which assets passed, which were fixed and how, and which were escalated.

Stop the server with `Ctrl+C` when you're ready for the next exercise.

---

## 2. Check a single draft by hand (2 minutes)

The checker is plain code. You can run it on any draft:

```bash
npm run qa -- clients/demo-summit-ridge-plumbing/queue/02-gbp-drain-special.json
```

You'll see every rule with PASS, WARN or FAIL and the reason. Run it again on the same file and you get the same answer every time. That's the point of keeping the checker out of AI.

---

## 3. Watch the automatic fixers (2 minutes)

The demo drafts are an honest run, so most of them pass formatting on the first try. To see the fixers work, run the stress test, which uses drafts seeded with every kind of formatting mistake:

```bash
npm run demo:stress
```

It runs in a temporary copy and doesn't change the demo data.

---

## 4. Break a clean draft on purpose (5 minutes)

Open `clients/demo-summit-ridge-plumbing/queue/01-gbp-winter-pipes.json`. This post passes as written.

In the `"body"` line, change the second sentence from:

```
A few minutes now can save you a big repair.
```

to:

```
A few minutes now can save you a big repair ❄️ Call (801) 555-0100 today.
```

Save, then check it:

```bash
npm run qa -- clients/demo-summit-ridge-plumbing/queue/01-gbp-winter-pipes.json
```

Two rules now fail: `no_emojis` and `no_nap_in_body` (Google Business posts shouldn't carry phone numbers in the text; that belongs on the button). Now run the pipeline for that client:

```bash
node pipeline/run.js --client demo-summit-ridge-plumbing
```

The rules check fixes it in one pass: open `clients/demo-summit-ridge-plumbing/published/gbp-winter-pipes.json` and the emoji is gone and the sentence with the phone number was removed.

Notice the post still goes to a person, marked **ESCALATED by substance review**. Its saved substance review was for the old text. Because you changed the words, that review no longer counts, and the engine won't publish unreviewed copy as approved. In production, `--review live` would review the new text on the spot. Open `gbp-winter-pipes.html` in the same folder in a browser to see it as a Google post. Your draft file is untouched.

---

## 5. Add your own rule (5 minutes)

Say a client's compliance team bans the word "guaranteed." Open `content-review/lib/qaChecklist.js` and find the `JARGON` list near the top:

```js
const JARGON = [
  /search volume/i,
  /keyword difficulty/i,
  /\bKD\b/,
  /\bMSV\b/,
  /HQ priority/i,
  /below reporting threshold/i,
];
```

Add one line before the closing `];` so it reads:

```js
const JARGON = [
  /search volume/i,
  /keyword difficulty/i,
  /\bKD\b/,
  /\bMSV\b/,
  /HQ priority/i,
  /below reporting threshold/i,
  /\bguaranteed\b/i,
];
```

Now put the word in a draft. Open `clients/demo-peak-line-roofing/queue/01-gbp-storm-check.json` and change the last sentence of the body from:

```
Book a free inspection below.
```

to:

```
Guaranteed same-week service. Book a free inspection below.
```

Run that client:

```bash
node pipeline/run.js --client demo-peak-line-roofing
```

The post now **escalates**. The checker catches the word, but the automatic fixer doesn't know how to rewrite a promise safely, so after one pass that changes nothing it stops and hands it to the account manager. Look in `outbox/slack/` for the alert and in `issues/issues-log.md` for the log entry.

That's the design: one line added a rule for every client, and anything the engine can't fix safely goes to a person instead of shipping a guess.

---

## 6. Give one client its own rule (3 minutes)

Rules don't have to live in code. Open `clients/demo-peak-line-roofing/profile.json` and add a line to its `banned_phrases` list so it reads:

```json
"banned_phrases": ["act now", "limited time", { "phrase": "fascia boards", "use": "trim boards" }]
```

Run `node pipeline/run.js --client demo-peak-line-roofing`. The gutter guards post now says "trim boards" instead of the trade term "fascia boards," which this client thinks homeowners won't understand. It applies only to this client. (It also goes to a person, because the wording changed after its substance review was saved.) A phrase without a `use` replacement can't be fixed safely, so it goes to the account manager instead.

---

## 7. Add your own client (5 minutes)

Copy an existing client folder:

```bash
cp -r clients/demo-peak-line-roofing clients/my-test-client
```

Open `clients/my-test-client/profile.json` and change `name`, `city`, `booking_url` and the account manager. Then edit or replace the drafts in `clients/my-test-client/queue/`. Each draft is a small JSON file; long pages can keep their HTML in a separate file named by `body_file`.

Run it:

```bash
node pipeline/run.js --client my-test-client
npm run serve
```

Your client now appears in the dashboard's dropdown.

---

## 8. Read a substance review (3 minutes)

Open `clients/demo-summit-ridge-plumbing/reviews/gbp-drain-cleaning.json`. Each review has a score per rubric item, findings that quote the exact words, and a suggested fix. The rubric itself is in `content-review/lib/substance.js`, and the client's approved facts are in `profile.json` under `facts`.

---

## 9. Optional: let Claude do the writing

The demo replays a recorded agent run and uses a free, rule-based fixer, so results are repeatable. If you have Claude Code installed and signed in, you can run the agents live. This drafts every brief for a client (keyword research, outline, draft):

```bash
npm run draft -- --client demo-summit-ridge-plumbing
```

This hands failing rules to Claude instead of the rule-based fixer, including ones it can't handle, like expanding a thin page:

```bash
npm run demo:claude
```

And this runs the substance review live on the current text instead of replaying saved reviews:

```bash
npm run demo:live-review
```

Same three-pass limit, same escalation path. This mode is experimental and uses your own Claude plan.

---

## Where things live

| What | Where |
| :--- | :--- |
| The rules the checker enforces | `content-review/lib/qaChecklist.js` |
| The substance rubric | `content-review/lib/substance.js` |
| The rule-based fixer | `pipeline/revisers/mechanical.js` |
| The 3-pass loop | `pipeline/selfCorrect.js` |
| Escalation (to-do, issues log, Slack) | `pipeline/escalate.js` |
| Publishing (renders preview pages; swap for a CMS, GoHighLevel or Google call) | `pipeline/publishers/preview.js` |
| Each client's settings, rules, briefs and drafts | `clients/<client>/` |
| The agent chain (brief to draft) | `pipeline/agents.js` |
| Agent instructions and per-channel rules | `.claude/agents/`, `domains/*/rules.md` |

To send real Slack alerts instead of writing them to `outbox/slack/`, set `SLACK_WEBHOOK_URL` before running.

Questions: reach out to Derick Turner on LinkedIn, https://www.linkedin.com/in/derickturner/
