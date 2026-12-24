# Decisions

Every ambiguity found in the build brief, the decision made, and why. Where a logic rule does not apply yet, the reason is here.

## Repository and process

1. **Separate repository.** Mise lives in its own git repository with no PAM history or files. The GitHub integration in the build session could not create a repository, so the owner creates an empty private `mise` repository and the code is pushed there.
2. **Strategy before code.** The owner asked for every relevant skill. startup-competitors, startup-positioning and startup-design (fast track) ran first and changed the plan: Square and Toast now ship free AI for labor and win-back, so the pitch leads with the cross-source findings. Results are in `docs/strategy/`.
3. **Positioning attributes** (confirmed by the owner): cross-source findings, traceable numbers, priced for small shops. The ranked brief and the honest recovery rule are features, not positioning claims.
4. **Pricing** (assumption until tested): free audit, Insights $49 and Autopilot $129 per location per month. See `docs/strategy/competitors/pricing-landscape.md`.
5. **Anti-vibe gate.** The anti-vibe-check skill was not loadable in the build session, so its checkable rules were built into `scripts/anti-vibe-check.mjs` (run by `npm test`) and the Playwright rendered checks. The skill's PAM-specific section does not apply to Mise. Where the skill and the Mise brief disagree, the brief wins: no shadows at all (the skill allows them on menus), and no dark mode (see 50).

## Stack

6. **Postgres everywhere.** Supabase Postgres in production; PGlite (Postgres compiled to WebAssembly) for local development, tests and screenshots. The same migrations and row-level security run in both, so the RLS isolation test exercises real Postgres policies.
7. **Database driver.** Server code talks SQL through `postgres` (postgres.js) using `SUPABASE_DB_URL` (the pooled connection string). `@supabase/supabase-js` and `@supabase/ssr` handle auth only. Reason: one SQL code path that is identical in tests and production. This adds one env var, `SUPABASE_DB_URL`, beyond the three named in the brief.
8. **RLS is enforced for app queries.** Each request runs in a transaction that sets `request.jwt.claims` and `set local role authenticated`, exactly as Supabase's API does. Sync jobs, webhooks and the seed script run as the system role, which bypasses RLS by design.
9. **Local data backend.** `DATA_BACKEND=pglite` (allowed only when `DEMO_MODE=true`) stores data in `.mise/pgdata` so the app runs with no keys at all. With `DATA_BACKEND=supabase` (the default), missing Supabase variables stop startup with a message naming each one.
10. **No Tailwind or component kit.** Plain CSS with tokens, so nothing carries a default look.
11. **Fonts are self-hosted** through `@fontsource` packages. No request goes to Google.
12. **Claude model.** `claude-opus-5-5` at low effort, overridable with `ANTHROPIC_MODEL`. Explanations are cached per finding, so each distinct finding is explained once. `AI_EXPLANATIONS=off` is a kill switch.

## Square

13. **Backdated history cannot be created in Square Sandbox.** Square sets order timestamps on creation, so six months of history cannot be written to the Sandbox. The seed writes the six-month history directly to Postgres (source `seed`). `npm run seed:square` pushes the catalog, customers and team members plus a small set of current orders to the Sandbox, so "Connect Square" has real data to pull.
14. **OAuth only in product code.** The app uses the Square OAuth code flow. The Sandbox seed script, which is not a product code path, uses a Sandbox personal access token (`SQUARE_SANDBOX_SEED_TOKEN`).
15. **Scopes:** `MERCHANT_PROFILE_READ ORDERS_READ ITEMS_READ CUSTOMERS_READ EMPLOYEES_READ TIMECARDS_READ`. Read-only: Mise never changes anything in Square.
16. **Labor data** uses the Timecards API (`labor.searchTimecards`), the current replacement for the deprecated Shifts API.
17. **Token storage.** Access and refresh tokens are encrypted with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`) in `connection_secrets`, a table no signed-in user can read. Tokens are refreshed when fewer than 7 days remain.
18. **Revocation.** `oauth.authorization.revoked` marks the connection revoked, deletes its secrets, cancels any running sync, writes an audit entry and shows a banner on the brief and Connections.
19. **Nightly sync** runs at 09:00 UTC through Vercel Cron, authenticated with `CRON_SECRET` (an added env var). Each run is incremental from the last successful watermark with a 3-day overlap, so late refunds and edits are picked up.
20. **Idempotency.** Every synced row has a unique `(business_id, source, external_id)` and is upserted, so running a sync twice never duplicates.
21. **Partial syncs.** A sync advances `businesses.data_complete_through` only when it finishes. The findings engine reads orders only up to that watermark, so a partial or failed sync never produces findings from incomplete data. If the owner disconnects mid-sync, the run stops at the next page, is marked cancelled, and the watermark stays where it was.

## Money and math

22. **Integer cents everywhere.** Money columns are `bigint` cents. TypeScript uses integer `number` cents (safe to $90 trillion). No floats touch money.
23. **Net sales** = line gross minus line discounts minus refunds. Tax, tips and service charges are stored but never counted as revenue.
24. **Voids.** Square orders in state `CANCELED` are stored for traceability and excluded from every calculation.
25. **Refunds** are attributed to the original sale's line item and date. A refund issued weeks later reduces the original week's net sales for that item. Reason: findings are about what sold and at what margin. Mise does not do accounting, so refund-date reporting is not needed.
26. **Discounts.** Line-level discounts reduce that line's net. Order-level discounts are spread across lines in proportion to gross, with the rounding remainder on the largest line, so lines always sum to the order.
27. **Unit costs** are kept as exact integer fractions (for example 360 cents per 192 fl oz) and rounded to whole cents once, at the final figure, using round half up.
28. **Time zone.** All local-time logic (hours, weekdays, "this week") uses the business's IANA time zone through `Intl.DateTimeFormat`, so daylight saving changes are handled. The seed spans the 1 November 2026 change, and a test checks hour bucketing across it.
29. **"This week"** is the last complete Monday to Sunday week in the business time zone. The demo clock is fixed at Monday 30 November 2026, 8:00 am Central, so the demo looks the same every time it runs.

## Findings

30. **Sales per labor hour target** for overstaffing defaults to $90 and is a business setting. It is stated in the finding's assumption line.
31. **Lapsed regulars is sales, not cost.** The brief's headline ("3 things cost you $X") sums only cost findings. Lost sales from regulars who stopped coming are shown as their own line. Adding lost revenue to lost margin would overstate the number.
32. **Closed days.** Per-day averages count open days only (days with any completed order). A holiday closure (the seed closes on 4 July and Thanksgiving) never shows up as a loss.
33. **Renamed items** are tracked by catalog id, so a rename does not split history. **Deleted items** keep their history and show their last known name with "(no longer on the menu)".
34. **Promo baseline** is the same number of weeks immediately before the promo, compared per open day. Seasonal drift is a stated assumption on the finding.
35. **Waste allowance** is 15% of purchased units (a business setting); items are flagged above 25%. With realistic day-to-day demand swings, a well-run café wastes 10 to 15% of a pastry it orders at expected demand plus 5%, so a lower bar would flag honest items.
36. **Minimum data.** Every finding states what it needs. Below that, the brief shows "Not enough data yet" with what is missing and when it will be ready, never a guess.
37. **Confidence** is high, medium or low, from the amount of data and how stable it is, with the reason shown.
38. **Unit conversion.** Invoice units convert to the menu's usage unit through a fixed table (case to each via pack count; fl oz, cup, quart, half gallon, gallon; oz, lb, kg, g). Volume never converts to weight. Rows that cannot convert are listed for the owner, never dropped.
39. **Unmatched invoice rows** are listed on Connections for manual matching. Non-menu items (cleaning supplies, lids) can be marked "Not a menu item" and stop appearing.
40. **Duplicate uploads** are blocked twice: by the file's SHA-256 and by a per-row fingerprint (supplier, invoice number, SKU, quantity, total), so the same invoice in a renamed file is also caught.

## Actions and safety

41. **Nothing changes without approval.** Approving a price change, schedule change or promo end records the decision and the exact instruction. Mise does not write to Square in this version, because the read-only scopes keep the risk at zero. The owner applies the change in Square. The win-back text is the one action Mise performs, and only after approval.
42. **Win-back consent.** Texts go only to customers whose `sms_consent` is `granted` with a recorded source and date. Customers without consent, with revoked consent or with no phone number are listed with the reason they were skipped.
43. **Opt-out.** Inbound STOP, STOPALL, UNSUBSCRIBE, END, QUIT, CANCEL or OPT OUT, in any letter case, revokes consent immediately. START restores it. Every message ends with "Reply STOP to opt out."
44. **Quiet hours.** Texts send only between 8 am and 9 pm in the business time zone (TCPA guidance). Approvals outside that window are queued until 8 am. In demo mode the stub records the time it would have sent.
45. **Twilio in demo mode.** With `DEMO_MODE=true`, or when Twilio variables are missing, sends are stubbed: recorded as `stubbed` and never sent. US business texting needs A2P 10DLC registration, so a missing registration is treated as "not live", never assumed.
46. **Recovery attribution.** A customer counts as recovered only if they visit within 30 days of the message. Their recovered amount is the net sales of their orders in that window. The first message wins if several were sent. Each order can be attributed once (unique constraint), so no dollar is counted twice.
47. **Audit log.** Every approval, send, skip, opt-out, connection change and invoice import writes who, when and what. Signed-in users can insert and read; nobody can update or delete.
48. **Double submit.** Approval buttons disable while pending, and a unique constraint on `(business_id, finding_key)` for open actions makes a second approval a no-op.

## Product and design

49. **Demo identity.** In demo mode the app signs in as a fixed demo owner of Corner Table Café. A "Sample data" label is shown in the shell. In production, sign-in uses a 6-digit email code typed on the same screen (link-only verification loses signups).
50. **No dark mode.** The brief locks a light linen palette with slate panels. A half-built dark mode is a tell, so the app declares `color-scheme: light` and ships one designed theme.
51. **Accent budget.** Forest appears on at most three elements per screen: the logo mark, the one primary button and the active navigation item. In-list links use ink with an underline.
52. **Planned integrations** (QuickBooks, Toast, Shopify, Stripe, PostHog, Sentry) exist only as code seams. The UI shows no entry point for anything not built.
53. **Type scale.** 13, 16, 20, 32 and 56 px. Body never goes below 16px.
54. **Charts** follow the dataviz skill: thin marks, one series in forest, comparison in muted, a legend when there are two series, direct labels on the key value, no dual axes, tooltips that are never the only way to read a value (the table under each chart has every number). The categorical lightness and chroma checks fail for the locked palette (forest is dark and low-chroma). This is accepted because charts never show more than two series, and identity is always carried by labels and mark type as well as color. CVD and normal-vision separation both pass.
55. **Legal pages.** Privacy and Terms describe what this build actually does with data. They need review by a lawyer before real customers use Mise. COPPA does not apply: Mise is for business owners and collects no ages.
56. **Accounts for services.** The Anthropic API, Square, Twilio and Stripe require the account holder to be 18 or older, so a parent may need to create those accounts.

## From the anti-vibe-check audit

57. **Signed-in pages render per request.** `getSession` calls `connection()`, because in demo mode no cookie is read and Next.js would otherwise pre-render the brief once at build time.
58. **Finding keys are stable.** They use names and codes (supplier name plus item code), never database-generated ids, so a finding's URL survives a reseed or resync.
59. **A finding that disappears after its fix was approved** shows its approved status, not a 404. Lapsed regulars stay in the finding after they are texted and are only left out of the send list.
60. **Every client action shows a plain error when the network fails**, saying nothing was saved.
61. **Not-found finding URLs render the designed 404 page with HTTP status 200.** The loading screen streams first, so the status cannot change. Next.js adds `noindex`, and Mise is a private app, so this is accepted.
62. **The weekly brief email needs a one-click unsubscribe link and the business's postal address before it is turned on** (CAN-SPAM). It stays off until then.

### Forecast, Excel and redesign

63. **No forecast before 56 open days, including 8 of every weekday.** Until then the Week screen shows a progress ring and the date it expects to be ready. Nothing is shown rather than a guess.
64. **A factor moves the forecast only with evidence:** at least 8 days, a median effect of at least 5%, and a two-sided exact sign test under 5%. Otherwise it is listed as "learning" or "no clear effect" and ignored.
65. **A holiday is used only if its one observation falls outside the 5 to 95% spread of ordinary days.** Juneteenth in the sample looks like a normal day and is not adjusted.
66. **Launches and promotions are judged against a placebo band**: how much ordinary 4-week windows differ from the 4 weeks before them, plus at least 3%.
67. **Something new (a first collab, an unseen holiday) is flagged, never guessed.** The range on that day is 15% wider and the screen says why.
68. **Ranges come from the forecast's own past misses**, measured by backtesting 16 weeks with only the data available at the time. The band (5% to 95%) comes from weeks older than 56 days; the accuracy shown ("72% of days inside the range") comes from the last 8 weeks, which the band did not see.
69. **A staffing change is suggested only when the whole range agrees**: add people only if the quiet end still needs them, cut only if the busy end still does not. Approving records `schedule_change` actions with the exact instruction; Mise never edits the Square schedule.
70. **Weather comes from Open-Meteo** (free, no key). Rainy means at least 2 mm. Actual weather replaces the forecast for the same day. Traffic and tourism have no source yet and are shown as "Not connected", not hidden or faked.
71. **Excel is native both ways.** Exports are typed cells (money as dollars, dates as dates, frozen header, filter), and no formulas are written. Imports read each formula's saved result, never the formula, and go through the same importer as CSV.
72. **Look: Apple layout patterns in the existing palette.** Large titles, grouped inset lists, a Weather-style day list with range bars on one shared scale, and progress rings (one ring, one meaning). Linen, slate and forest stay; no new colors.
73. **Four tabs: Week, Leaks, Money, Connections.** The forecast is the home screen at `/week`; the old brief is `/leaks`. Tabs carry a drawn icon and a label.
74. **The public homepage at `/` is the first thing a visitor sees, and it walks through how Mise works in five steps** (connect, learn, plan, fix, track), each beside a capture of that screen, with phone-sized captures on phones. It shows only captures of the running product (`scripts/landing-shots.mjs`). No logos, quotes, customer counts or invented results. Its main button opens the sample café when `DEMO_MODE` is on, and sign-in otherwise.
75. **Owners enter their own plans** (promotions, pop-ups, new products, events, school breaks, closures) on the Week screen. A closure forecasts zero; anything else is measured once it has run, not assumed.
76. **The homepage is a product page, and early access is its one main action.** The form is one email field and one button; nothing else is required. After joining, one optional tap says which point of sale the café uses, which decides what Mise connects after Square. The sandbox is a small link in the bar and under the form, not a second big button. Signups go to a `waitlist` table that only the server can read or write; joining twice is not an error and does not reveal whether an email was already there. Limits: 10 tries per network per hour, plus a hidden field that bots fill in.
77. **Tiers without prices.** The page shows the three ways to use Mise (free audit, Insights, Autopilot) and what each includes, but no prices until they are set. No tier is singled out as the one to pick.

78. **Mise is for independent small businesses, not only cafés.** Anything that sells through a point of sale and buys supplies fits: cafés, bakeries, shops, tailors. The sample business stays a café because that is the data we generated; the copy outside it says "your business".
79. **Supplies and deliveries are their own tab, worked out from counts.** Owners list what they reorder, record the deliveries they expect, and count now and then. Use per day comes from counts and received deliveries over the last 42 days (at least 6 days of evidence, else "learning"); windows where the shelf grew with no delivery recorded are skipped, not guessed. A supply is "short" when it runs out before its next delivery, with the shortfall rounded up to whole units, and "order" when under 7 days are left with nothing coming. Busy weeks scale use by the forecast against the last four weeks, held between 0.6 and 1.5. Mise never orders from a supplier; it says what to order.
80. **A written data map says what Mise needs beyond the point of sale** (`src/dataMap.ts`, `docs/DATA-MAP.md`): sales, delivery apps, staff, costs, supplies, bookings, fixed costs, plans and the outside world, each with the questions it answers, what goes wrong without it, and whether its source is live, entered in Mise, or not yet built. The Connections screen and the public "What it connects to" page both render it, so the product never claims a source that is not there.
81. **The public site is five short pages, not one long scroll:** home (hero, early access, one capture, four cards), How it works (six steps, now with Stock), What it connects to, Plans and Questions. Each topic page ends with the early access form, and the bar's "Get early access" jumps to it. Below 1000px the page links become a tab row under the bar.
82. **Each business type gets its own screens on one engine.** `src/verticals.ts` lists the types (café, restaurant or bar, shop, card shop, repair or service, salon), the modules each one shows, its goals, and its setup plan. A card shop gets Drops and Inventory and skips the waste check; a café gets Supplies. The sidebar is built from the type, so nothing irrelevant shows.
83. **A second sample business: Dugout Cards & Collectibles.** Six months of generated sports card sales, releases, singles and sealed boxes, with a weekly market price for every made-up player and product. Products and players are invented so no screen shows a fake price for a real card. Planted stories (Apex Chrome sold out in days, Gridiron Prestige over-ordered, Keystone raising toploaders, Tuesday midday overstaffing, stale tags on rising players) are found from the data, and tests recount each one from raw rows.
84. **Drops recommends cases from how past releases went here.** Demand per preorder comes from same-tier past releases, adjusted by the headline player's 12-week trend (held between 0.7 and 1.3). If boxes are expected to be worth less than cost after 6 weeks, only 2 weeks of sales count. Approving records the decision and the instruction; Mise never places the order. Release days are a learned forecast factor, not a guess.
85. **Onboarding is six questions, then a plan.** Type, basics, how you sell, how you buy, team, and up to two goals, each with a smart default. The plan orders what to connect first, says what each piece answers, and marks anything not built as "not connected yet" with what works meanwhile. Answers on a sample business are never saved; a database function refuses it.
86. **Sandbox changes follow the visitor across server instances.** The hosted sandbox runs one database per serverless instance, so a change saved on one was missing on the next. Each visitor's sandbox changes (approvals, plans, counts, deliveries, drops) are kept as a short list in an httpOnly cookie, and an instance that has not seen an entry replays it through the same action, with the same validation, before rendering. Replays are idempotent: new rows carry the id from the first save and seeded rows have stable ids. Real accounts use one shared database and never read the cookie. Invoice uploads are too large for it and stay on the instance that took them.
87. **Numbers on screen multiply out.** A yearly figure is the shown weekly figure times 52; hourly forecasts add up to the day's total; the promo check counts open days; staffing changes are whole dollars for that day, and Leaks says its figure is an 8-week average.
88. **The sandbox is built once, not on every cold start.** The build seeds both sample businesses into a compressed snapshot. A server opens it in about 1.5 seconds locally instead of seeding for 11. On Vercel a cold first page still took about 11 seconds in one check, and under 2 after that. A visitor who changes something gets a private copy, so two people trying it at once never see each other's changes. Copies live on disk and at most two are kept; an evicted visitor's changes are replayed from their cookie.
89. **Early access signups never go to a throwaway database.** On a demo deployment they need `SUPABASE_DB_URL`. Without it the form says the email was not saved, because a false "You are on the list" is worse than a closed form.
90. **Approvals can be undone; sent texts cannot.** Undo cancels the approval and keeps both events in Activity. Win-back texts have no undo because they have been sent.
91. **Setting a leak aside lasts 60 days.** It leaves the list and the weekly total. Prices, staff and stock change, so a leak that is still there after 60 days comes back.
92. **After a fix, Mise reruns the same check and reports what it finds.** After 14 more days of sales Money says what the leak costs now against when it was approved, or that it no longer shows. It does not claim the fix caused the change and adds nothing to "Recovered".
93. **Steps name the Square screen.** They follow Square's help pages (items: article 8335, scheduling: 7155). Menu names differ a little by region and plan.
94. **Mise writes the supplier email; the owner sends it.** The button opens the owner's own email app with the amount filled in. Sample contacts use `.example` addresses and 555-01 numbers.
95. **Weather for real businesses is still not connected, and the site says so.** Open-Meteo's free service is for non-commercial use, so it needs a paid plan or a switch to the US National Weather Service, whose forecasts are free but whose history is harder to use. That is a cost and coverage choice to make before the first real customer.

## Logic rules that do not fully apply yet

- **Several locations:** the engine computes labor and waste per location and supplier cost per business, and a test covers a two-location business. The demo café has one location.
- **Email brief:** built behind `RESEND_API_KEY`; the domain and sender (`BRIEF_FROM_EMAIL`) must be verified in Resend before real sends.
- **Stripe, PostHog, Sentry, QuickBooks, Toast, Shopify:** not built, by instruction. The `Connector` interface and env validation leave seams for them.
