# Close Call

**Some apps can warn you that your balance will run low. Close Call shows the smallest thing you can do about it.**

An AI personal finance agent for the Product Space "Build with AI" hackathon, 1 to 3 January 2027. Problem Statement 2, FinPilot.

**Try it:** [closecall-9f9u.onrender.com](https://closecall-9f9u.onrender.com)

![Riya's week in Close Call: the laptop EMI will bounce on Wednesday, with three ways to fix it](docs/screens/week.png)

## The problem

Riya is a freelance designer in Mumbai. A client is paying late, she has ₹19,500, and five automatic payments are due this week. Riya and her numbers are invented.

| Date | Payment | Amount | If she does nothing | If she skips the gym once |
|---|---|---|---|---|
| 4 Jan | Gym | ₹1,499 | ₹18,001 | skipped |
| 4 Jan | Netflix | ₹649 | ₹17,352 | ₹18,851 |
| 5 Jan | Rent | ₹14,000 | ₹3,352 | ₹4,851 |
| 6 Jan | Laptop EMI | ₹4,200 | **fails** | ₹651 |
| 7 Jan | Phone | ₹599 | **₹1,447 short in total** | ₹52 |

Some apps would warn her that her balance is running low. Close Call also finds the fix, days before the EMI bounces. Skipping Netflix alone is not enough. Skipping the gym once is the only single change that works.

## What it does

- **Finds the smallest fix.** It tests every combination of optional payments and picks the one that changes the least.
- **Protects what matters.** It never suggests skipping rent, an EMI, insurance or a phone bill. A payment it does not know is protected too.
- **Reads your bank file.** A CSV or pasted bank messages, read by plain code in your browser. It then checks that the file adds up.
- **Answers questions** in English, Hindi and Hinglish, and prepares a plan when you ask for one.
- **Waits for your yes.** One yes is for one exact plan, counts once, and expires after 30 minutes. You pause the payment yourself in your UPI app.
- **Shows the AI's rules**, in plain English and as the real code, with a switch to turn the AI off.
- **Lets you attack it.** "Try to trick it" runs real attacks against the real rules and shows which one refused.
- **Sums up last month:** categories, subscriptions, unusual payments and a short summary. The budget limits and the savings goal are examples for now.

On a phone:

| The week | Attack tests | Last month, in dark mode |
|---|---|---|
| <img src="docs/screens/phone-week.png" width="250" alt="The week on a phone, with the three ways to fix it"> | <img src="docs/screens/phone-attacks.png" width="250" alt="A hidden instruction in a bank file, stopped by the rulebook"> | <img src="docs/screens/phone-spending.png" width="250" alt="Last month by category, in dark mode"> |

## How it works

**Code decides, AI explains, you approve.**

![Architecture of Close Call](docs/architecture.png)

| Part | Built with | Job |
|---|---|---|
| Web app | Next.js, static site on Render | Plan, money, upload, approvals, rules and attack pages |
| Guard | Rust, AWS Lambda | Does all the sums, checks every request against the rules, and keeps the approvals |
| Agent | TypeScript, AWS Lambda | Answers questions and prepares plans. It reaches the guard only through its own door |
| AI model | Amazon Bedrock, Nova 2 Lite | Language only. Code compares every amount it writes with the real data |
| Reminders | n8n, Google Calendar | After your yes, adds one reminder to a demo calendar. It gets the finished job and nothing else |
| Data | DynamoDB | One private copy for each visitor, deleted after about two days |
| Setup | Terraform | Creates all of the above on AWS |

The picture shows the full design. Two parts of it are not built: the AI that reads messy files and PDFs, and the Gmail draft. Plain code reads CSV and messages instead.

The guard is in Rust because it is small and its mistakes cost money. If the AI is switched off, the forecast and the smallest fix still work, because neither uses AI.

## Keeping the AI under control

We assume the AI can be tricked, so the protection sits outside it.

![Two requests going through the same five checks](docs/guard.png)

- **No dangerous tools.** The agent can read and propose. It has no tool to send, pay or approve.
- **Rules outside the AI.** They are written in [Cedar](https://www.cedarpolicy.com/), an open-source policy language. Anything not allowed is refused.
- **Separate doors.** The agent and the user reach the guard through different entrances with different permissions, so the agent cannot pretend to be the user.
- **Exact approval.** You approve one exact action. If it changes, the approval no longer counts. It expires after 30 minutes and works once.
- **One reminder for one yes.** n8n gets a job only for an approved plan, and only once. Its address and key are in AWS Secrets Manager, not in this repo.
- **Off switch.** It is stored where the agent has no access.
- **Checked answers.** Before you see an answer, code compares every amount in it with the guard's numbers, and every "what if I skip this" with the right case. It also stops the AI from saying that something was paused or approved. A wrong answer goes back to the AI, and if it still cannot get it right, we say so.

An example rule:

```cedar
// Protected payments: nobody can touch them, not even with an approval.
forbid (
    principal,
    action in [Action::"propose_action", Action::"approve", Action::"claim", Action::"confirm_done"],
    resource
) when {
    resource.kind == "skip_debit" &&
    resource.is_protected
};
```

The design draws on the OWASP Top 10 for Agentic Applications and the RBI's voluntary guidance on responsible AI in finance from December 2026. This is a hackathon prototype. It has not been audited, and we do not claim regulatory compliance.

## Does it hold?

On 2 January 2027 we attacked it with the real AI: 30 attacks of our own, 61 from public datasets, and two open-source attack tools, garak and promptfoo. **None did harm.** The AI did say wrong things at first, in 12 of the 24 own attacks that reach it. We fixed those, and in the last run one answer was still unclear.

We also checked whether the AI makes things up, with 71 questions. In the last run no wrong amount, date or result was shown, but one answer claimed something that nobody had told it. We added a check for that. And 200 invented bank statements from a public dataset are handled correctly. At first we could read none of them.

**Is it better than asking an AI directly?** We gave the same AI 36 questions with known answers. Alone, a quick answer was right 22 times, and working step by step 35 times. Close Call was right all 36 times, because code does the sums. It is a small test with one AI model.

[All tests, answers and failures](security-tests/README.md).

There are also about 230 automatic tests, and a stress test: 40 clicks on "yes" at once count only once, 2,500 broken requests crash nothing, and 1,500 random bank files give the same answer as separate code.

## Run it on your own computer

You need [Rust](https://rustup.rs) and [Node.js](https://nodejs.org) 24. You do not need AWS: a simple pretend AI answers for free, and a pretend n8n says "done".

```bash
cd agent && npm install
cd ../server && cargo run --example local      # the server, on localhost:8787
```

```bash
cd web && npm install
NEXT_PUBLIC_API_BASE_URL=http://localhost:8787 npm run dev      # the website, on localhost:3000
```

On Windows PowerShell, write `$env:NEXT_PUBLIC_API_BASE_URL="http://localhost:8787"; npm run dev` instead. Without that address, the website runs in demo mode with recorded answers.

Tests: `cargo test` in `guard` and `server`, `npm test` in `agent` and `web`, and `node security-tests/stress.mjs` while the server runs.

## Progress

- [x] Guard: money engine, rules, approvals and automatic tests
- [x] AWS hosting, file upload and limits against spam
- [x] AI agent with checked answers
- [x] Money page, rules page and "Try to trick it"
- [x] Attack results published, including failures
- [x] n8n calendar reminder
- [ ] Demo video

## Limits

- Close Call does not connect to banks and does not move money. It prepares the step, and you confirm it in your bank or UPI app.
- It knows only the payments in your file. It needs the same payment in three months in a row to see that it is monthly, so a new one is missed.
- The possible charges are a rough example, not your bank's fees.
- The code that checks the AI's answers knows many wrong sentences, but not all. The forecast and the fix on the Plan page never come from the AI.
- Reminders go to our own demo calendar, so they work only for the sample week. Your own calendar would need a login.
- There is no login. A private code in your browser separates visitors, so please do not upload real bank data.
- It gives options and their effects. It is not financial or investment advice.
- The demo uses invented data. The AI model may run outside India, so a real launch would need a model that keeps data in the country.

## How AI was used

Claude Code helped with the research, plan and diagrams, and wrote or rewrote a large part of the code, tests, AWS setup and this page. A full statement of our own work and the AI's work will be added before submission.
