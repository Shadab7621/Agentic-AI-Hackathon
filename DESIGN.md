# Short Month — Design System (`DESIGN.md`)

**Core line:** Code decides, AI explains, you approve.
**Visual direction:** Swiss financial ledger meets printed editorial statement.

This interface intentionally avoids every cliché of an AI-generated fintech dashboard: no dark-mode neon gradients, no purple/indigo glass cards, no floating chat bubbles dominating the viewport, and no cartoon illustrations. It inherits the exact visual language of the project diagrams ([architecture.html](docs/architecture.html) and [guard.html](docs/guard.html)) so the product and its engineering artifacts feel cut from the same sheet of paper.

---

## 1. Aesthetic principles

1. **Clarity in 10 seconds on a phone.** Before any chart or sidebar, the main screen states three plain facts in large, calm type: *what fails*, *when*, and *the smallest fix*.
2. **Paper, ink, and one warning colour.** Colour carries strict semantic meaning—never decoration.
3. **Tabular precision.** Every rupee amount uses `tabular-nums` and right-alignment inside rows so columns add up visually.
4. **Honest boundaries.** Things controlled by deterministic code (Guard, balance engine, Cedar rules) look crisp and grounded. Things involving AI carry a subtle cobalt tag (`AI`) and can be switched off globally without breaking the plan.
5. **Untrusted text looks untrusted.** Merchant names from bank statements and SMS are always rendered as plain text (never HTML) and visually framed as raw record strings where relevant.

---

## 2. Colour palette

| Token | Hex | Role |
|---|---|---|
| `--color-paper` | `#f5f5f5` | Page canvas (matches `docs/architecture.html`) |
| `--color-surface` | `#ffffff` | Cards, ledger tables, primary action panels |
| `--color-surface-subtle` | `#eeede9` | Recessed rows, locked budget segments, disabled states |
| `--color-ink` | `#2d3142` | Primary text, headings, primary figures |
| `--color-muted` | `#4f5d75` | Secondary labels, dates, supporting prose |
| `--color-faint` | `#748096` | Micro-captions, placeholders, inactive dividers |
| `--color-border` | `rgba(45, 49, 66, 0.14)` | Crisp 1px structural hairlines |
| `--color-border-strong` | `rgba(45, 49, 66, 0.28)` | Active focus rings, ledger totals |
| `--color-accent` | `#bf4520` | **Burnt tangerine** — failing payments, shortfalls, approvals, Rust guard, refusals |
| `--color-accent-soft` | `#fbf0ec` | Subtle tint for failure callouts and refusal banners |
| `--color-accent-border` | `rgba(191, 69, 32, 0.32)` | Border on failure / approval cards |
| `--color-safe` | `#1f6e4a` | **Ledger green** — safe balance after fix, passed checks, `data_check: ok` |
| `--color-safe-soft` | `#edf6f1` | Subtle tint for pass/safe pills |
| `--color-ai` | `#2e5aa8` | **Cobalt** — reserved strictly for AI-labeled explanations and model indicators |
| `--color-ai-soft` | `#eef3fb` | Soft background for `AI` badge and model note strips |

Contrast ratios meet WCAG AA (`#2d3142` on `#f5f5f5` ≈ 11.4:1; `#bf4520` on `#ffffff` ≈ 5.1:1; `#4f5d75` on `#ffffff` ≈ 6.7:1).

---

## 3. Typography

Loaded via `next/font/google`:

- **Display / Editorial headlines:** `Instrument Serif` (regular & italic) — used for the hero verdict sentence, page titles, and calm human explanations. Gives warmth and authority without shouting.
- **UI & Body:** `Geist` (`400`, `500`, `600`) — crisp grotesque sans for controls, labels, tables, and body text.
- **Numbers, Dates, Policy, Hash, Micro-labels:** `Geist Mono` (`400`, `500`, `600`) — used for uppercase eyebrows (`0.6875rem`, `tracking: 0.14em`), rupee figures (`tabular-nums`), ISO dates, Cedar rules, SHA-256 action hashes, and session IDs.

Type scale:
- Hero verdict (`<h1>`): `clamp(1.9rem, 4.5vw, 2.75rem)`, `Instrument Serif`, line-height `1.08`, tracking `-0.02em`
- Section title (`<h2>`): `1.375rem`–`1.625rem`, `Instrument Serif`, line-height `1.2`
- Large figure: `clamp(1.75rem, 3.5vw, 2.25rem)`, `Geist Mono` `500`, `tabular-nums`, tracking `-0.03em`
- Eyebrow / micro-label: `0.6875rem` (`11px`), `Geist Mono` `500`, uppercase, `letter-spacing: 0.14em`
- Body copy: `0.9375rem` (`15px`), `Geist`, line-height `1.55`

---

## 4. Layout & responsive shell

- **Mobile-first (`390px` baseline):** Single-column reading flow, generous `16px` horizontal padding, bottom sticky navigation bar with 5 compact destinations (`Plan`, `Money`, `Upload`, `Approve`, `Rules`). Zero horizontal page overflow.
- **Desktop (`1024px+`):** Centered ledger container (`max-width: 1080px`) with a clean hairline top masthead containing:
  - Wordmark (`Short Month` in Instrument Serif + `FINPILOT` mono tag)
  - Minimal single-row nav (`Plan`, `Money`, `Upload`, `Approve`, `Rules`, `Try to trick it`)
  - Global **AI switch** pill (`AI: On` / `AI: Off`) always visible in one glance
- **Surface depth:** Flat paper with crisp `1px` borders (`rounded-[6px]` for cards, `rounded-[4px]` for buttons/inputs, `rounded-full` only for status pills). No heavy drop shadows except the faint sticky-bar edge on mobile.

---

## 5. Key UI components

- **Verdict Hero Card (Main screen):** Crisp white sheet with a `3px` burnt-tangerine left rule when `status === "at_risk"` (or ledger green when `safe`). Shows:
  1. Eyebrow: `AS OF 1 JAN 2027 · BALANCE ₹19,500` + `DATA CHECK: OK · ₹0 GAP`
  2. Serif headline: *"Laptop EMI fails on 6 Jan unless you act."*
  3. Three compact metric strips: `First failure`, `Total short`, `Could cost > ₹1,200`
  4. Smallest-fix callout box (`Skip Gym once → ₹52 left`) alongside `Safer option (Gym + Netflix → ₹701 left)` and primary button to `/approvals`.
- **Payment Ledger Timeline:** Vertical hairline ledger (not a busy chart) listing each upcoming debit with date, plain-text name, `Protected` vs `Optional` tag, amount, and live running balance that immediately updates when the user previews a fix.
- **Guard Check Track (5 steps):** Horizontal on desktop / vertical stack on mobile, styled directly after `docs/guard.png`: `Who is asking` → `AI switch` → `Rulebook` → `Money engine` → `Riya`. States: `PASS` (green), `FAIL` (burnt tangerine), `NOT REACHED` (dashed muted).
- **Segmented Budget Bar (Money page):** Stacked 10px bar showing **Spent** (ink `#2d3142`), **Locked** (hatched muted `#9aa5b8` for upcoming protected debits), and **Free** (safe tint `#c8e4d4` or `#eeede9`).
- **Action Receipt Card (Approvals page):** Dotted top/bottom ticket perforation, exact action title, SHA-256 hash prefix, 30-minute expiry countdown, single-use badge, and explicit two-step flow (`Approve` → `"It's paused"`).

---

## 6. Copy & safety language rules

Required phrasing across every screen:
- Charges: **"This could cost you more than ₹1,200"** — never promise an exact fee.
- Cash alternative: **"Keep the money in this account"** — never say "pay the EMI early".
- User action: **"Pause it in your UPI app"** — never claim the app pauses or moves money itself.
- Untrusted strings: Render every bank description / merchant name as plain React text nodes (never `dangerouslySetInnerHTML`).
- Data source transparency: When `NEXT_PUBLIC_API_BASE_URL` is unset, show a quiet mono footer tag: `DEMO MODE · LOCAL SAMPLE DATA` (so no judge is ever confused about whether it's live AWS or local mock).

---

## 7. Motion & interaction

- Subtle, utilitarian transitions (`150ms ease`) for fix toggle previews, AI switch flips, and guard-check step highlights.
- Respect `prefers-reduced-motion`.
- No confetti, no bouncing loaders, no pulsing marketing blobs.
