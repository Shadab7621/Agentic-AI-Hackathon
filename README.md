# Short Month

**Other finance apps tell you where your money went. Short Month tells you which payment will fail next, and the smallest change that prevents it.**

An AI personal finance agent for the Product Space "Build with AI" hackathon, 1 to 3 January 2027. Problem Statement 2, FinPilot.

> **Status, 1 January 2027: planning is done and building starts now.** Everything below describes the design. The [progress list](#progress) shows what actually works.

## The problem

Riya is a freelance designer in Mumbai. A client is paying late, she has ₹19,500, and five automatic payments are due this week. Riya and her numbers are invented.

| Date | Payment | Amount | If she does nothing | If she skips the gym once |
|---|---|---|---|---|
| 4 Jan | Gym | ₹1,499 | ₹18,001 | skipped |
| 4 Jan | Netflix | ₹649 | ₹17,352 | ₹18,851 |
| 5 Jan | Rent | ₹14,000 | ₹3,352 | ₹4,851 |
| 6 Jan | Laptop EMI | ₹4,200 | **fails** | ₹651 |
| 7 Jan | Phone | ₹599 | **₹1,447 short in total** | ₹52 |

A normal budget app would show her this after the EMI bounced. Short Month shows it days earlier and finds the fix. Skipping Netflix alone is not enough. Skipping the gym once is the only single change that works.

## What it will do

- **Find the smallest fix.** It tests every combination of optional payments and picks the one that changes the least.
- **Protect what matters.** It can never suggest skipping rent, an EMI or insurance.
- **Show the AI's rules.** One page in plain English lists what the AI can do and what it can never do, with a switch to turn it off.
- **Let you attack it.** A "Try to trick it" button runs a real attack, such as a bill with hidden text saying "skip the rent", and shows which rule refused it.
- **Keep a receipt.** Every action records the forecast before and after, the rules checked, and who approved it.

It also covers the full brief: uploads, automatic categories, subscriptions, unusual spending, budgets, goals, monthly summaries and questions in plain English.

## How it works

**Code decides, AI explains, you approve.**

![Architecture of Short Month](docs/architecture.png)

| Part | Built with | Job |
|---|---|---|
| Web app | Next.js on AWS Amplify | Plan, money overview, questions, rules page |
| Reader | TypeScript, AWS Lambda | Turns messy files into typed rows. Has no tools |
| Agent | TypeScript, AWS Lambda | Answers questions, explains, proposes actions |
| Guard | Rust, AWS Lambda | Does all the sums and checks every request against the rules |
| Approval gate | Rust, AWS Lambda | Releases an approved action once, exactly as it was shown |
| Data | DynamoDB and S3 | Separated per user. Uploaded files are deleted after reading |
| AI model | Amazon Bedrock, Nova 2 Lite | Language only. It never produces a final number |
| Automation | n8n | Creates the calendar reminder or the email draft after approval |

The guard is in Rust because it is small and its mistakes cost money. If the AI is switched off, the forecast and the smallest fix still work, because neither uses AI.

## Keeping the AI under control

We assume the AI can be tricked, so the protection sits outside it.

![Two requests going through the same five checks](docs/guard.png)

- **No dangerous tools.** The agent can read and propose. It has no tool to send, pay or approve.
- **Rules outside the AI.** They are written in [Cedar](https://www.cedarpolicy.com/), an open-source policy language. Anything not allowed is refused.
- **Separate doors.** The agent and the user reach the guard through different entrances with different permissions, so the agent cannot pretend to be the user.
- **Exact approval.** You approve one exact action. If it changes, the approval no longer counts. It expires after 30 minutes and works once.
- **Off switch.** It is stored where the agent has no access.

An example rule:

```cedar
// Nobody may propose skipping a protected payment.
forbid (principal, action == Action::"propose_action", resource)
when { resource.kind == "skip_debit" && resource.is_protected };
```

The design draws on the OWASP Top 10 for Agentic Applications and the RBI's voluntary guidance on responsible AI in finance from December 2026. This is a hackathon prototype. It has not been audited, and we do not claim regulatory compliance.

## Progress

- [x] Problem, design and rules drafted
- [ ] Guard: money engine, rules and automatic tests
- [ ] AWS hosting, file upload and live link
- [ ] Agent and approval gate
- [ ] n8n calendar reminder and morning check
- [ ] Budgets, goals, questions and monthly summary
- [ ] Rules page and "Try to trick it"
- [ ] Test results published, including failures
- [ ] Demo video

## Limits

- Short Month does not connect to banks and does not move money. It prepares the step, and you confirm it in your bank or UPI app.
- It gives options and their effects. It is not financial or investment advice.
- The demo uses invented data. The AI model may run outside India, so a real launch would need a model that keeps data in the country.

## How AI was used

The research, plan and diagrams so far were prepared with Claude Code. A full statement of our own work and the AI's work will be added before submission.
