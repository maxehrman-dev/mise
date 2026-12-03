# What Mise needs to know a business

Square alone is not enough. A point of sale knows what sold, when, to whom, and who was on shift. It does not know what anything cost, what is on the shelf, what is arriving tomorrow, what the rent is, what came in through delivery apps, or what work is booked for a tailor next week. Mise needs each of those to answer a different question.

The same list lives in `src/dataMap.ts` and is shown on the public "What it connects to" page and on Connections, so the product and the site never disagree.

## The map

| Area | What Mise can answer with it | What breaks without it | Sources: works today | Sources: entered in Mise | Sources: not connected yet |
|---|---|---|---|---|---|
| Sales | Busy days and hours, what sells, average spend, lapsed regulars | No forecast at all. The one source Mise cannot start without | Square | | Toast, Clover, Shopify POS, Lightspeed |
| Delivery app orders | Share of orders and their fees; whether they change the rush | Delivery-heavy days look quiet; fees stay hidden | | | DoorDash, Uber Eats, Grubhub |
| Staff hours and wages | Over and under staffed hours; what a change saves | Forecast without staffing advice | Square timecards | | 7shifts, Homebase, Gusto |
| Supplier costs | Price rises, waste, money-losing promotions, cost per item | Most leaks are invisible | Invoice files (Excel, CSV) | | Invoices by email, QuickBooks, Xero |
| Supplies and deliveries | On hand, what is coming, what runs out before the next drop | No warning before running out | | Counts, deliveries | Supplier order portals |
| Appointments and jobs | Work due, fittings booked, hours and materials needed (tailors, salons, repair) | Appointment shops look empty to a sales-only forecast | | | Square Appointments, Calendly, Acuity |
| Rent, bills and cash | True profit after fixed costs; weeks of cash left | "Busy" is not the same as "profitable" | | | Bank and card feed, QuickBooks |
| Your plans | What promotions, product drops, pop-ups and closures did last time | Planned events treated as surprises | | Plans on Week | |
| The world outside | Effect of rain, cold, holidays, local events | Every holiday and storm is a surprise | Public holidays | School breaks | Weather (sample data in the sandbox), local events, foot traffic |

## Start with three things

1. Sales from the point of sale. Mise reads the last six months on the first sync, so most businesses get a forecast on day one.
2. Three months of supplier invoices, as Excel or CSV.
3. One count of the supplies reordered most. A second count a few days later teaches Mise how fast each one goes.

## How supplies work

Counts are the owner's. Mise never invents a stock level.

- Used between two counts = earlier count + deliveries marked received in between - later count.
- Daily use = total used / days covered, over the last six weeks. It needs counts at least 6 days apart; until then the screen says it is still learning.
- A stretch where the shelf grew with no delivery recorded is skipped and counted as inconsistent, not averaged in.
- On hand now = last count + received since - daily use x time since.
- When the sales forecast is ready, daily use is scaled by how busy next week looks against the last four weeks (kept between 0.6 and 1.5 times).
- A supply is flagged when it runs out before its next delivery, with the whole-unit amount to add, or when it has under 7 days left and nothing is coming.

This works the same for a café (milk, cups), a bakery (flour, boxes) or a tailor (fabric, thread, buttons).

## What comes next, in order of value

1. Toast and Clover, so Mise is not Square-only.
2. Invoices forwarded by email, so nobody exports spreadsheets.
3. Live weather in the nightly sync (built, not switched on).
4. Appointments, so service businesses get a forecast of booked work rather than walk-in sales.
5. Bank feed for fixed costs and cash runway.
6. Delivery apps.
