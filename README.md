# Mise

Everything in its place. Mise is an operations analyst for independent cafés. It reads Square sales, staff hours and supplier invoices, forecasts each day of the coming week with an honest range, suggests the shifts to change, and finds the money leaking between sales and invoices. Every number traces back to the rows behind it.

## Screens

| Path | What it is |
|---|---|
| `/` | Public product page with the early access form. Its pictures are captures of the running app (`scripts/landing-shots.mjs`). |
| `/week` | Home. Week ahead forecast: day list with ranges, hours and staffing, what Mise has learned, accuracy, your plans. |
| `/leaks` | Ranked money leaks for the last full week. Each opens a finding with its evidence rows. |
| `/money` | Fixes you approved and the money they brought back. |
| `/connections` | Square, supplier invoices (CSV or Excel) and their freshness. |

Every screen with numbers has a "Download for Excel" button.

## Run it locally

Needs Node 20.9 or newer.

```bash
npm install
cp .env.example .env.local        # DEMO_MODE=true and DATA_BACKEND=pglite need no keys
npm run seed                      # writes the sample café to .mise/pgdata
npm run dev                       # http://localhost:3000
```

Demo mode signs you in as the owner of Corner Table Café, a made-up café with six months of generated sales. Its clock is fixed at Monday, November 30, 2026, 8:00 am Chicago time, so the demo is the same every time. Texts are stubbed.

Reset the demo after clicking around (it stops a server on port 3100, reseeds and starts a production build):

```bash
npx next build && bash scripts/demo-reset.sh
```

## Checks

```bash
npm run typecheck
npm test                                                   # unit tests plus the static design gate
BASE_URL=http://127.0.0.1:3100 npm run screenshots         # rendered design gate, desktop and phone
BASE_URL=http://127.0.0.1:3100 node scripts/e2e.mjs        # behavior probes (changes demo data; reseed after)
BASE_URL=http://127.0.0.1:3100 node scripts/landing-shots.mjs   # refresh homepage captures after UI changes
```

## Deploy on Vercel

1. Import the GitHub repository in Vercel. If it is not in the list, give the Vercel GitHub app access to it (GitHub settings, Applications, Vercel, Repository access).
2. For a demo deployment set `DEMO_MODE=true` and `DATA_BACKEND=pglite`. The sample café is seeded on first request into `/tmp`.
3. For real cafés set `DEMO_MODE=false`, `DATA_BACKEND=supabase` and the Supabase, Square, `TOKEN_ENCRYPTION_KEY` and `CRON_SECRET` variables in `.env.example`. Apply `supabase/migrations` with `npm run db:migrate`.
4. Cron jobs in `vercel.json` sync Square daily and build the Monday brief.

Optional: `ANTHROPIC_API_KEY` for plain-English explanations (the model never does the math; without a key Mise uses templates), Twilio for win-back texts, Resend for the brief email (off until it has an unsubscribe link and postal address).

## Where the thinking lives

- `PLAN.md`: plan, schema and the math behind each finding.
- `DECISIONS.md`: every judgment call, including the forecast's evidence rules.
- `DESIGN.md`: palette, type, components and what is not allowed.
- `docs/strategy/`: competitors, positioning, pricing assumptions.
