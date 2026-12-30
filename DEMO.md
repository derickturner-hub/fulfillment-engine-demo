# 5-Minute Demo Script

For showing the engine live. Have a terminal open in the repo folder and the dashboard open in a browser tab. If you can't run it, the hosted dashboard works for everything except step 3.

## Before the meeting (2 minutes)

1. In the repo folder, run `npm run demo` once so the dashboard has fresh data.
2. Run `npm run serve` and open http://localhost:4321.

## The talk track

**1. The problem (30 seconds)**
"AI can draft agency work fast. Two things go wrong at volume. The small stuff, like em dashes, phone numbers in the wrong place, pages that run short. And the expensive stuff: a promise the client never made, a claim nobody approved, a medical or cost statement that gets someone in trouble. Account managers end up re-reading everything, which kills the time savings."

**2. The design (45 seconds)** Open any asset and point at the six steps across the top.
"An account manager files a brief. A keyword agent builds the plan, the content agent outlines and drafts it. Then two quality layers. First, rules in plain code: same answer every time, with automatic fixes for anything mechanical. Second, an AI editor that checks every claim against the client's approved facts and scores the piece on a fixed rubric. Anything below the bar still publishes on time and goes to the account manager with the exact words and a suggested fix."

**3. Run it live (30 seconds)** In the terminal: `npm run demo`
"This is an honest run: the agents wrote these drafts from the briefs, nothing planted. Five of ten are ready to publish. Five go to a person, each with a specific reason."

**4. What it caught (90 seconds)**
- Slow-drains post. "It passed every formatting rule. The AI editor caught 'get the problem solved for good.' That's a promise of a permanent fix, and the client never approved it." Flip the preview between Draft and Published.
- Roy city page. "Two problems. The rules say it's 1,079 words against 1,800. The editor caught something worse: 'Many of our Roy calls come from homes built in the 1950s.' The AI made up company history. That's the kind of thing that gets published and nobody notices until a customer does."
- Brightside new-patients post. "Dental. 'So there are no surprises' reads as a cost promise. One-line fix, but it needed a human to see it."
- "Peak Line Roofing: three posts, all clean. This is what a good batch looks like, and even there the editor lists small details for the account manager to confirm."

**5. The people side (60 seconds)**
- Account manager tab: "Jordan's morning. Three decisions, each with the quoted words and a fix. Approve, send back or reassign." Approve one, then click Project manager. "The card moved. The PM sees every client by stage, what's past due and who's overloaded."
- Operations tab: "The most common problems across both layers, with the upstream fix for each. Right now it's depth and unapproved claims, which tells you exactly what to change in the drafting prompt."
- Client report and New client: "What the client receives, and onboarding without code: approved facts, banned words and length targets per client."

**6. What's honest about it (30 seconds)**
"The AI drafts passed formatting almost every time once the rules were in the prompt. They fell down on depth and on claims. That's the real finding, and it's why the substance layer matters more than the formatting layer. To watch the automatic fixers on messy drafts, `npm run demo:stress` runs a seeded set."

**7. Close (15 seconds)**
"The rules, the rubric, the loop and the escalation path are the hard part. Plugging in your CMS, GoHighLevel or Google publishing, and your task system, is the last step, and it's specific to each stack."

## Questions you might get

- **"Is the checker AI?"** Layer 1 is plain code, so results are repeatable and auditable. Layer 2 is an AI editor with a fixed rubric, and every finding quotes the exact words so a person can verify it in seconds.
- **"How do you know the AI reviewer is right?"** You don't, by default. That's why it never auto-publishes over a person on a miss, why every finding is quoted, and why a review stops counting the moment the text changes. In a pilot you'd measure how often account managers agree with it.
- **"What stops a runaway loop?"** A hard limit of three fix passes, and it stops early when a pass changes nothing.
- **"How do you add a rule?"** For one client: edit their `profile.json`. For everyone: a check in `content-review/lib/qaChecklist.js` plus a test.
- **"Does it publish for real?"** The demo renders preview pages. Swapping in a real publisher is one function.
