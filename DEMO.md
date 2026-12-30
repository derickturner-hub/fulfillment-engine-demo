# 5-Minute Demo Script

For showing the engine live. Have a terminal open in the repo folder and the dashboard open in a browser tab.

## Before the meeting (2 minutes)

1. In the repo folder, run `npm run demo` once so the dashboard has fresh data.
2. Run `npm run serve` and open http://localhost:4321.
3. Open `clients/demo-summit-ridge-plumbing/queue/02-gbp-drain-special.json` in an editor so you can show a raw draft.

## The talk track

**1. The problem (30 seconds)**
"AI can draft agency work fast. The problem is quality drift: em dashes, phone numbers in the wrong place, titles that match the H1, thin pages. At volume, account managers end up re-checking everything by hand, which kills the time savings."

**2. The design (45 seconds)** Point at the five steps across the top of the dashboard.
"Each specialist agent reads its rule file fresh every time, so rules don't drift. Every asset goes through a checker that is code, not AI, so it's the same answer every time. If something fails, the system fixes only the failing rules, up to three passes. If it still fails, it ships anyway and tells a person exactly what's wrong. Nothing stalls and nothing slips through silently."

**3. Run it live (60 seconds)** In the terminal: `npm run demo`
Read the output: three clients, ten assets. Each one has a clean post that passes, posts fixed automatically, and one escalation. "Sixteen rule fixes across sixteen passes, and nobody touched it."

**4. Walk the dashboard (90 seconds)**
- Click the slow drains post and flip the preview between Draft and Published. "This is the post on the client's Google profile. The draft had a phone number and URL in the text and no button. Google Business rules say contact details belong in the button. It removed them and set the button."
- Open the water heater blog. Point at the Google search preview and flip Draft and Published: the title changes from a copy of the headline to a keyword title, and the emoji leaves the page. "Five problems. Two fixed per pass, done in three passes. Every pass is logged."
- Open the Roy city page. "This one is 455 words; the standard is 1,800. A rules engine can't write 1,300 words, so it didn't pretend to. It published on time and sent this alert to the account manager." Point at the alert on the right.

- Switch the client dropdown to Peak Line Roofing or Brightside Family Dental. "Same engine, same rules, different industry. A roofer and a dental office get the same checks, and each escalation goes to that client's own account manager."

**5. Where AI comes in (30 seconds)**
"The demo uses the free mechanical fixer so it's repeatable. Switch on the Claude reviser and the same loop hands writing problems, like that thin page, to Claude with only the failing rules. Same guardrails, same three-pass limit."

**6. Close (15 seconds)**
"The rules, the checker and the loop are the hard part. Plugging in your CMS, GoHighLevel or GBP publishing is the last step, and it's specific to each stack."

## Questions you might get

- **"Is the checker AI?"** No. It's plain code, so results are repeatable and auditable. AI is only used to make fixes.
- **"What stops a runaway loop?"** A hard limit of three fix passes per asset, then escalation.
- **"How do you add a rule?"** Add a check in `content-review/lib/qaChecklist.js` with an ID, document it in `domains/qa/rules.md`, add a test.
- **"Does it publish for real?"** The demo publishes to a local folder. Swapping in a real publisher is one function.
