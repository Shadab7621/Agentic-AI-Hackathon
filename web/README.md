# Close Call — Web App (`web/`)

Next.js (App Router + TypeScript + Tailwind CSS) frontend for **Close Call**.

**Core line:** Code decides, AI explains, you approve.

## Run locally (demo mode, no backend required)

```bash
cd web
npm install
npm run dev
```

Open `http://localhost:3000`. All screens work immediately with Riya's invented sample data.

## Connect to Shadab's live API (one setting)

Copy `.env.example` to `.env.local` (or set it in Render Static Site Environment Variables) and add the live HTTPS URL:

```env
NEXT_PUBLIC_API_BASE_URL=https://xxxxxxxx.execute-api.ap-south-1.amazonaws.com
```

Every request automatically includes the random per-visitor `X-Session` header generated in the browser.

## Screens

| Route | Purpose |
|---|---|
| `/` | Main forecast: what fails, when, smallest fix, payment timeline, read-only Q&A |
| `/money` | Budget bar (spent / locked / free), goals, subscriptions, unusual spending, summary |
| `/upload` | Deterministic CSV & pasted bank SMS parser (zero AI) outputting exact `POST /rows` paise rows |
| `/approvals` | Exact action approval gate (SHA-256 hash, 30-min timer, single-use, AI switch, n8n job handoff) |
| `/rules` | Plain-English AI boundaries, Cedar policy snippet, 5-check guard diagram, AI off switch |
| `/trick` | Interactive "Try to trick it" attack runner hitting `POST /attack` |

## Checks

- `npm run typecheck` — strict TypeScript check
- `npm run build` — production static export (`output: 'export'`, `trailingSlash: true`) into `out/`
