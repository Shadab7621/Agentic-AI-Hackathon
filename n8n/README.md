# n8n Automation — Approved Reminder Job

This workflow takes **one** approved job from Close Call's Rust Approval Gate and creates either a Google Calendar reminder or a Gmail draft (never sending email or touching bank accounts).

**No passwords, tokens, or webhook URLs are stored in this repo.**

## Files

- `closecall-reminder.json` — Importable n8n workflow
- `sample-job.json` — Exact sample payload matching the team contract

## Contract

**Input JSON (`POST` to webhook):**

```json
{ "action_id": "a1", "type": "calendar_reminder", "title": "Pause gym autopay in your UPI app", "date": "2027-01-02" }
```

**Output JSON:**

```json
{ "action_id": "a1", "result": "done" }
```

or `{ "action_id": "a1", "result": "failed" }` if validation or Google Calendar/Gmail fails.

## Setup on n8n Cloud Trial

1. Open your n8n Cloud workspace and click **Workflows → Import from File**.
2. Select `n8n/closecall-reminder.json`.
3. Click **Create Google Calendar Reminder** and connect your **spare Google demo account** (OAuth credential stays inside n8n Cloud, never in Git).
4. Optionally connect the same spare Google account on **Create Gmail Draft**.
5. In **Receive Approved Job**, set **Authentication** to **Header Auth** and create a credential: a header name (we use `X-Webhook-Secret`) and a long random value. n8n then refuses every call without it.
6. Click **Listen for test event** on **Receive Approved Job**, then POST `n8n/sample-job.json` to the test URL:
   ```powershell
   Invoke-RestMethod -Method Post -Uri "<YOUR_N8N_TEST_URL>" -Headers @{ "X-Webhook-Secret" = "<YOUR_KEY>" } -ContentType "application/json" -InFile "n8n/sample-job.json"
   ```
7. Verify:
   - A Google Calendar event appears on `2027-01-02` (`09:00–09:15 IST`) titled **Pause gym autopay in your UPI app**.
   - The HTTP response is `{ "action_id": "a1", "result": "done" }`.
8. Toggle the workflow **Active** and share the production webhook URL privately with Shadab (do **not** commit it to the repo).

## How Close Call uses it

The server reads the address, the header name and the key from one AWS Secrets Manager secret called `closecall-n8n`, with the keys `url`, `name` and `value`. It calls n8n once for an approved plan (`POST /actions/{id}/remind`), never tries twice, and stops at 10 reminders a day for one visitor and 50 for everybody, because every call is one n8n run.

On your own computer the server uses a pretend n8n, so testing costs no runs.
