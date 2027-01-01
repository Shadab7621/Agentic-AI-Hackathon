# n8n Automation — Approved Reminder Job

This workflow takes **one** approved job from Short Month's Rust Approval Gate and creates either a Google Calendar reminder or a Gmail draft (never sending email or touching bank accounts).

**No passwords, tokens, or webhook URLs are stored in this repo.**

## Files

- `short-month-reminder.json` — Importable n8n workflow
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
2. Select `n8n/short-month-reminder.json`.
3. Click **Create Google Calendar Reminder** and connect your **spare Google demo account** (OAuth credential stays inside n8n Cloud, never in Git).
4. Optionally connect the same spare Google account on **Create Gmail Draft**.
5. Click **Listen for test event** on **Receive Approved Job**, then POST `n8n/sample-job.json` to the test URL:
   ```powershell
   Invoke-RestMethod -Method Post -Uri "<YOUR_N8N_TEST_URL>" -ContentType "application/json" -InFile "n8n/sample-job.json"
   ```
6. Verify:
   - A Google Calendar event appears on `2027-01-02` (`09:00–09:15 IST`) titled **Pause gym autopay in your UPI app**.
   - The HTTP response is `{ "action_id": "a1", "result": "done" }`.
7. Toggle the workflow **Active** and share the production webhook URL privately with Shadab (do **not** commit it to the repo).
