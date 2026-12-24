# Mise

Everything in its place. Mise is an operations analyst for independent small businesses: cafés, bakeries, shops, tailors. It reads Square sales, staff hours and supplier invoices, tracks supplies and deliveries, forecasts each day of the coming week with an honest range, suggests the shifts to change, warns before anything runs out, and finds the money leaking between sales and invoices. Every number traces back to the rows behind it.

## Screens

| Path | What it is |
|---|---|
| `/` | Public home page with the early access form. Its pictures are captures of the running app (`scripts/landing-shots.mjs`). |
| `/how-it-works`, `/connects`, `/plans`, `/questions` | The rest of the public site, one topic per page, each ending in the early access form. |
| `/week` | Home. Week ahead forecast: day list with ranges, hours and staffing, what Mise has learned, accuracy, your plans. |
| `/supplies` | What is on hand, deliveries this week, and what runs out before its next drop. Count a supply or mark a delivery received in place. |
| `/leaks` | Ranked money leaks for the last full week. Each opens a finding with its evidence rows. |
| `/money` | Fixes you approved and the money they brought back. |
| `/connections` | Square, supplier invoices (CSV or Excel), their freshness, and the data map of everything Mise learns from (`docs/DATA-MAP.md`). |

Every screen with numbers has a "Download for Excel" button.

## Run it locally

Needs Node 20.9 or newer.

```bash
npm install
cp .env.example .env.local        # DEMO_MODE=true and DATA_BACKEND=pglite need no keys
npm run seed                      # writes the sample café to .mise/pgdata
npm run dev                       # http://localhost:3000
```

Demo mode signs you in as the owner of Corner Table Café, a made-up café with six months of generated sales. The sidebar switches to a second sample, Dugout Cards & Collectibles, a sports card shop with Drops and Inventory screens; its products and players are made up. Its clock is fixed at Monday, November 30, 2026, 8:00 am Chicago time, so the demo is the same every time. Texts are stubbed.

Reset the demo after clicking around (it stops a server on port 3100, reseeds and starts a production build):

```bash
npx next build && bash scripts/demo-reset.sh
```

## Checks

```bash
npm run typecheck
npm test                                                   # unit tests plus the static design gate
BASE_URL=http://127.0.0.1:3100 npm run screenshots         # rendered design gate, desktop and phone
BASE_URL=http://127.0.0.1:3100 node scripts/e2e.mjs        # behavior probes (in its own visitor copy)
BASE_URL=http://127.0.0.1:3100 node scripts/e2e-undo.mjs   # undo, set aside, activity, visitor isolation
BASE_URL=http://127.0.0.1:3100 node scripts/landing-shots.mjs   # refresh homepage captures after UI changes
```

## Deploy on Vercel

1. Import the GitHub repository in Vercel. If it is not in the list, give the Vercel GitHub app access to it (GitHub settings, Applications, Vercel, Repository access).
2. For a demo deployment set `DEMO_MODE=true` and `DATA_BACKEND=pglite`. The build seeds both sample businesses once and saves the result; each server copies it on start, which takes 1 to 2 seconds locally instead of 11. On Vercel the first page after an idle spell took about 11 seconds in one check; pages after that took under 2. Each visitor gets a private copy the moment they change something, and "Start over" throws it away.
3. **Set `SUPABASE_DB_URL` even on the demo deployment, or early access signups cannot be kept.** Without it the form says signups are not open and saves nothing. With it, the build applies `supabase/migrations` and signups go to that database; the sandbox itself still uses its own copies.
   For real businesses set `DEMO_MODE=false`, `DATA_BACKEND=supabase` and the Supabase, Square, `TOKEN_ENCRYPTION_KEY` and `CRON_SECRET` variables in `.env.example`. Migrations apply on each production build, or by hand with `npm run db:migrate`.
4. Cron jobs in `vercel.json` sync Square daily and build the Monday brief.

Optional: `ANTHROPIC_API_KEY` for plain-English explanations (the model never does the math; without a key Mise uses templates), Twilio for win-back texts, Resend for the brief email (off until it has an unsubscribe link and postal address).

## Where the thinking lives

- `PLAN.md`: plan, schema and the math behind each finding.
- `DECISIONS.md`: every judgment call, including the forecast's evidence rules.
- `DESIGN.md`: palette, type, components and what is not allowed.
- `docs/pitch/`: demo script and interview questions.
- `docs/strategy/`: competitors, positioning, pricing assumptions.
