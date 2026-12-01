# Mise build plan

Mise is an operations analyst for independent cafés. It joins Square sales with supplier invoices, finds where money is leaking, explains each leak in plain English and lets the owner approve a fix. This plan covers the pitch demo, built to production habits.

Strategy work that shaped this plan lives in `docs/strategy/` (competitors, positioning, startup-design fast track). The short version: Square and Toast now ship free AI for labor and win-back, so Mise leads with the findings that need invoices, keeps every number traceable, and is priced for one-location shops.

## Architecture in one paragraph

Next.js (App Router, TypeScript strict) renders server components that read from Postgres. Postgres is Supabase in production and PGlite (real Postgres compiled to WebAssembly) for local development and tests, so the same SQL, migrations and row-level security run everywhere. Data sources sit behind one `Connector` interface. The findings engine is pure TypeScript over a typed `Dataset` loaded from the database: no network, no AI, deterministic. Claude only receives a computed finding as JSON and returns a short explanation, which is rejected if it contains any number not in the input.

## File structure

```
app/                                Next.js routes
  layout.tsx                        fonts, tokens, metadata
  not-found.tsx                     designed 404
  (app)/layout.tsx                  shell: sidebar on desktop, bottom tabs on mobile
  (app)/page.tsx                    1. Weekly brief (home)
  (app)/findings/[id]/page.tsx      2. Finding detail, "See why", Approve fix
  (app)/money/page.tsx              3. Money tracker
  (app)/connections/page.tsx        4. Connections, invoice upload and matching
  (app)/onboarding/page.tsx         5. Onboarding (free money leak audit)
  (app)/**/loading.tsx, error.tsx   designed loading and error states
  login/page.tsx                    Supabase email sign-in with a 6-digit code typed on the same screen (production only)
  privacy/page.tsx, terms/page.tsx  factual data-use and terms pages (need legal review before real customers)
  robots.ts, icon.svg               deliberate robots (private app: disallow) and app icon
  api/connect/square/start          OAuth start (state cookie)
  api/connect/square/callback       OAuth code exchange
  api/webhooks/square               signed webhooks, including oauth.authorization.revoked
  api/webhooks/twilio               inbound STOP / START handling
  api/cron/sync                     nightly sync (CRON_SECRET)
  api/cron/brief                    weekly brief email (Resend, optional)
src/
  env.ts                            zod env validation, feature flags
  design/tokens.css, tokens.ts      the only place colors and sizes live
  lib/money.ts                      integer cents, formatting with unit and period
  lib/time.ts                       business time zone math (Intl, DST safe)
  lib/crypto.ts                     AES-256-GCM for OAuth tokens
  db/client.ts                      Db interface, PGlite and postgres.js adapters
  db/migrate.ts                     applies supabase/migrations in order
  db/queries/*.ts                   typed queries, all run as the signed-in user (RLS)
  connectors/types.ts               Connector interface
  connectors/registry.ts            square, invoices_csv. QuickBooks, Toast and Shopify are code seams only, with no UI entry point
  connectors/square/*.ts            oauth, client, sync, mapping, webhook
  connectors/invoices/*.ts          CSV parse, column mapping, validation, units, dedupe
  seed/generate.ts                  deterministic 6-month Corner Table Café dataset
  seed/write.ts                     writes a generated dataset to the database
  findings/types.ts                 Finding, Evidence, Confidence, NotEnoughData
  findings/dataset.ts               load Dataset for a business, respecting the sync watermark
  findings/overstaffing.ts          one module per finding type
  findings/supplierCost.ts
  findings/promoLoss.ts
  findings/lapsedRegulars.ts
  findings/waste.ts
  findings/engine.ts                runs all modules, ranks by weekly dollars
  ai/explain.ts                     Claude call (server only), cache, kill switch
  ai/validate.ts                    number and wording validator for AI output
  ai/template.ts                    plain template fallback
  actions/winback.ts                draft, approve, send (stub in demo), consent checks
  actions/attribution.ts            30-day recovery rule, no double counting
  messaging/sms.ts                  Twilio adapter, stubbed when DEMO_MODE or unset
  email/brief.ts                    Resend weekly brief, plain HTML with token colors
  ui/*.tsx                          components (Button, Money, Table, Chart, States)
supabase/
  migrations/0001_init.sql          schema, RLS, grants
  local-shim.sql                    auth schema and roles that Supabase provides (PGlite only)
scripts/
  seed.ts                           npm run seed (reset demo data)
  seed-square-sandbox.ts            npm run seed:square (catalog, customers, recent orders)
  anti-vibe-check.mjs               static design and copy gate (runs in npm test)
  screenshots.mjs                   Playwright 1440 and 390 screenshots plus rendered checks
tests/                              Vitest
docs/strategy/                      market research, positioning, validation plan
docs/research/                      interview guide and synthesis template
```

## Database schema

All money is integer cents (`bigint`). All timestamps are `timestamptz` in UTC; local-time logic uses the business time zone. Every business-owned table has `business_id` and row-level security.

| Table | Purpose | Key columns |
|---|---|---|
| `businesses` | A business | `name`, `timezone`, `data_complete_through` (sync watermark), `settings` jsonb (sales per labor hour target, waste allowance) |
| `locations` | Physical sites | `business_id`, `name`, `external_id` |
| `memberships` | Who can see a business | `business_id`, `user_id`, `role` |
| `connections` | One row per connected source | `provider`, `status` (connected, revoked, error, disconnected), `external_merchant_id`, `last_synced_at`, `last_error` |
| `connection_secrets` | Encrypted OAuth tokens | no grants to signed-in users at all |
| `sync_runs` | Every sync | `status` (running, succeeded, partial, failed, cancelled), `counts`, `error`, `watermark` |
| `catalog_items` | Menu items | `external_id`, `name`, `category`, `current_price_cents`, `is_deleted` |
| `customers` | Customers | `display_name`, `phone_e164`, `sms_consent` (granted, none, revoked), `sms_consent_at`, `sms_consent_source` |
| `orders` | Completed and canceled orders | `location_id`, `closed_at`, `state`, `customer_id`, `tax_cents`, `tip_cents` |
| `order_line_items` | What sold | `catalog_item_id`, `name_at_sale`, `quantity`, `base_price_cents`, `gross_cents`, `discount_cents`, `discount_name`, `net_cents` |
| `refunds` | Returns, linked to the original line | `line_item_id`, `quantity`, `amount_cents`, `refunded_at` |
| `team_members`, `shifts` | Labor | `start_at`, `end_at`, `hourly_wage_cents` |
| `suppliers` | Who invoices you | `name` |
| `invoice_uploads` | One per CSV file | `file_sha256` (unique per business, blocks duplicates), `row_count`, `column_map` |
| `invoice_lines` | Every invoice row | `invoice_number`, `invoice_date`, `supplier_sku`, `description`, `quantity_milli`, `unit`, `pack_count`, `pack_size_milli`, `pack_unit`, `line_total_cents`, `fingerprint` (unique, blocks duplicate rows across files) |
| `ingredient_mappings` | Invoice item to menu item | `supplier_sku`, `catalog_item_id`, `kind` (ingredient, finished_good, not_menu), `usage_milli`, `usage_unit`, `perishable` |
| `actions` | Fixes the owner approved | `kind`, `finding_key`, `finding_snapshot`, `status`, `approved_by`, `approved_at` |
| `action_messages` | Each win-back text | `customer_id`, `body`, `status` (stubbed, sent, failed, skipped), `skip_reason` |
| `recoveries` | Money recovered | `action_id`, `customer_id`, `order_id` (unique: a dollar is counted once), `amount_cents` |
| `explanations` | Cached AI explanations | `finding_hash`, `text`, `source` (ai, template) |
| `rate_limits` | Fixed-window counters for public endpoints | `key`, `window_start`, `count` |
| `audit_log` | Append-only record | `actor`, `event`, `details`, `created_at`; insert-only for users |

RLS: a `security definer` function `is_member(business_id)` checks `memberships` for `auth.uid()`. Every table's policies call it. `audit_log` has insert and select policies only. `connection_secrets` has RLS on and no policies, so only the server's system role can read it. A test signs in as business A and proves it cannot read a single row of business B in every table.

## Money rules

- Net sales = line item gross minus line discounts, minus refunds. Tax, tips and service charges are never revenue.
- Canceled (voided) orders are excluded entirely.
- Refunds are attributed to the original sale's date and line item, so item-level analysis stays correct even when a refund comes weeks later.
- Intermediate unit costs (for example cents per fluid ounce) are kept as exact fractions of integers and rounded to whole cents once, at the final figure.

## The findings

Every module exports the same shape: `id`, `minimumData` check, `compute(dataset, asOf) -> Finding | NotEnoughData | null`. A `Finding` carries: weekly impact in cents, impact kind (`cost` or `sales`), period label, confidence (high, medium, low) with the reason, a one-line assumptions statement, the suggested fix, chart series and the evidence rows (ids of the exact orders, line items, shifts and invoice lines used).

"This week" in the demo is the last complete Monday to Sunday week in the business time zone: 23 to 29 November 2026. The demo clock is fixed at Monday 30 November 2026, 8:00 am Central.

### 1. Overstaffed hours
- **Inputs:** shifts with wages, completed orders, last 8 complete weeks.
- **Minimum data:** 4 complete weeks of both orders and shifts.
- **Calculation:** for each weekday and local hour, average net sales per open day and average staff on the clock. Required staff = max(1, ceil(average sales / sales-per-labor-hour target)). The target defaults to $90 an hour and is a business setting. Excess = staff on clock minus required. Contiguous hours on the same weekday with at least one excess person form a block. Weekly cost of a block = wage cost of everyone on the clock in that block, per week, times excess divided by staff on clock. Blocks under $25 a week are ignored.
- **Planted:** Tuesdays 2 pm to 5 pm, three baristas scheduled where one covers the sales. Expected: 2 excess people for 3 hours at an average wage of $17.83 = **$107.00 a week**.
- **Fix:** move two people off the Tuesday 2 pm to 5 pm block (approve creates a schedule change note; Mise never edits Square shifts in the demo).

### 2. Supplier cost increase not passed through to price
- **Inputs:** invoice lines mapped as ingredients with usage per menu item, line items for those menu items.
- **Minimum data:** at least 2 invoices before and 2 after a price change for the same SKU, and 4 weeks of sales after it.
- **Calculation:** per SKU, cost per base unit (fluid ounce, ounce, each) from `line_total / (quantity x pack_count x pack_size)`, exact fractions. A price change is a sustained move of 5% or more held for at least 2 invoices. Cost added per menu unit = usage x (new cost per base unit minus old). Price change per menu unit = average net unit price after minus before (from line items, so discounts count). Weekly impact = (cost added minus price added) x average weekly units over the last 4 weeks.
- **Planted:** oat milk case of 6 x 32 fl oz goes from $30.00 to $33.60 (+12%) from 1 September; Oat Milk Latte uses 10 fl oz and stays at $6.00. Cost added per latte: 10 x 360 / 192 = 18.75 cents. Expected weekly impact is 18.75 cents x the weekly oat latte count, checked in the test against an independent count from raw rows.
- **Fix:** raise the Oat Milk Latte price by the cost added, rounded up to the next 25 cents (Mise drafts the change; the owner applies it in Square).

### 3. Promo that lost money
- **Inputs:** line items with a discount name, ingredient costs for those items from finished-goods invoices.
- **Minimum data:** 2 weeks of promo and 2 weeks of baseline before it, with costs for at least 80% of promo units.
- **Calculation:** baseline = the same number of weeks immediately before the promo. For each period, per open day: units, net revenue, cost of goods (units x latest unit cost), gross margin. Weekly loss = (baseline margin per open day minus promo margin per open day) x 7. Units change = promo units per open day over baseline, as a percent.
- **Planted:** "20% off pastries" from 2 November (still running); pastry demand rises only 3%.
- **Fix:** end the promo (approve records the decision and the date).

### 4. Lapsed regulars
- **Inputs:** orders with customers, 13 weeks of history.
- **Minimum data:** 13 weeks of orders with customer ids.
- **Calculation:** a regular visited in at least 6 of the 8 weeks in the reference window (13 to 5 weeks before the brief date). Lapsed = no visit in the last 35 days. Weekly impact = sum of each lapsed regular's net spend in the 8 weeks before their last visit, divided by 8. Impact kind is `sales`, so it is shown separately and never added to the cost headline.
- **Planted:** 14 regulars who stopped in mid-October.
- **Fix:** the win-back flow (stage 4).

### 5. Waste from over-ordering
- **Inputs:** finished-goods invoice lines marked perishable, units sold of the mapped item.
- **Minimum data:** 2 weeks of invoices and sales for the item.
- **Calculation:** last 4 weeks, per item: purchased units, sold units (net of refunds), waste = purchased minus sold. Allowance = 15% of purchased (business setting; daily demand swings make 10 to 15% normal for pastries). Flag items where waste is above 25% of purchased. Weekly cost = (waste minus allowance) x unit cost / 4.
- **Planted:** 48 butter croissants bought per open day, about 31 sold.
- **Fix:** lower the standing croissant order to the 4-week average sold plus the allowance.

### Ranking and the headline
Findings are ranked by weekly impact. The headline is "N things cost you $X last week", summing only `cost` findings. Lapsed regulars appear in the list with "$Y a week in sales" and a line under the headline.

## Trust rules wired into the engine
- No finding is produced from a business whose latest sync is partial or failed past the watermark: the dataset only includes orders up to `data_complete_through`.
- Data older than 48 hours shows a stale banner at the top of the brief.
- Each finding's evidence lists row ids; "See why" renders those rows.
- Recovered money for win-back counts only orders within 30 days of the message, first message wins, each order once (unique constraint).

## Build stages and their checks

| Stage | Done when |
|---|---|
| 1. Data and connection | Migrations apply on PGlite; RLS isolation test passes; seed generates 6 months with all 5 plants; invoice import validates, maps columns, converts units, blocks duplicates and lists unmatched rows; Square mapping and webhook verification unit-tested with fixture payloads; sync is idempotent (run twice, same counts) |
| 2. Findings engine | Each finding test asserts the exact cents against seed data and an independent recomputation; edge-case tests pass (2-week business, two locations, closed day, renamed and deleted item, late refund, unit mismatch, disconnect mid-sync) |
| 3. Brief and screens | All five screens render from real queries with loading, empty, error and stale states; AI validator tests pass (rejects any added number); anti-vibe gate passes |
| 4. Win-back | Draft, edit, approve, stubbed send, consent skip with reason, STOP handling, audit log, 30-day attribution and no double counting all tested |
| 5. Polish | Playwright screenshots at 1440 and 390 for every screen; rendered checks pass (one primary button, contrast, no overflow, fonts, no banned copy); design skills reviews run and fixes applied |

## Anti-vibe rules (from the anti-vibe-check skill, applied throughout)

Static gate (`scripts/anti-vibe-check.mjs`, part of `npm test`): no raw colors outside tokens, no gradients, shadows, blur or keyframe animations, one radius, five type sizes, 8px spacing scale, no colored left borders, no Inter or Geist, no off-palette color names, no emoji or sparkle icons, no em dashes, no banned words, no "coming soon", no Google-hosted fonts, no native alert or confirm, no raw HTML injection, no console.log in app code, no vague button labels, no unsupported claims, no server secrets in client components, no Tailwind, shadcn or default icon kits. <!-- anti-vibe-ignore: this line lists banned patterns -->

Rendered gate (`scripts/screenshots.mjs`, every screen at 390 and 1440): exactly one H1, at most one filled primary button, at most 3 accent-colored elements, measured text contrast of at least 4.5:1, no horizontal overflow, body text at least 16px, touch targets at least 44px on mobile, only Newsreader and IBM Plex Sans, no computed shadows, no em dashes or banned words in rendered text, no console errors, no requests to Google font domains, a unique page title.

Behavior: every async button has pending, success and error states; approvals are idempotent (disabled while pending plus a unique constraint); every screen has loading, empty, error and stale states; errors are plain sentences with a next step and never show SQL or stack traces.

Security: RLS on every table with a two-business test; OAuth tokens encrypted and never sent to the browser; webhook signatures verified; `next=` redirects checked against an allowlist; rate limits on OAuth, webhooks, uploads and AI; CSV uploads capped at 2 MB and parsed as text only; security headers with `frame-ancestors 'none'`; no tokens or personal data in logs.

Every stage also runs `npm run typecheck`, `npm test` (includes the anti-vibe gate) and `npm run build`.
