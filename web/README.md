# Close Call — Web App (`web/`)

The website of **Close Call**: Next.js and TypeScript, exported as static files. The styles are plain CSS in `src/app/globals.css`. The look is described in [DESIGN.md](../DESIGN.md).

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

## Pages

| Page | What it shows |
|---|---|
| `/` | The front page: a week you can touch, and what the app does |
| `/week` | The dashboard: what fails, when, and the ways to fix it. Approve here |
| `/ask` | Questions to the AI, in English, Hindi or Hinglish |
| `/money` | Where last month's money went, unusual spending, and what comes back every month |
| `/upload` | Your own CSV file or bank messages, read by plain code |
| `/approvals` | The exact plan you approved, its code and its timer |
| `/rules` | What the AI can and can never do, three real Cedar rules, and the AI switch |
| `/trick` | Eight attacks you can run, and which check stops each one |

## Checks

- `npm test`: the file readers and the sums behind the graph
- `npm run typecheck` — strict TypeScript check
- `npm run build` — production static export (`output: 'export'`, `trailingSlash: true`) into `out/`
