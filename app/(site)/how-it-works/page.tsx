import type { Metadata } from "next";
import Link from "next/link";
import Image, { type StaticImageData } from "next/image";
import { CloseCta } from "../CloseCta";
import { RULES, SETUP } from "../content";
import connect from "../../../public/landing/step-connect.png";
import connectPhone from "../../../public/landing/step-connect-phone.png";
import learned from "../../../public/landing/learned.png";
import learnedPhone from "../../../public/landing/learned-phone.png";
import week from "../../../public/landing/step-week.png";
import weekDaysPhone from "../../../public/landing/step-week-phone.png";
import supplies from "../../../public/landing/step-supplies.png";
import suppliesPhone from "../../../public/landing/step-supplies-phone.png";
import fix from "../../../public/landing/step-fix.png";
import fixPhone from "../../../public/landing/step-fix-phone.png";
import money from "../../../public/landing/step-money.png";
import moneyPhone from "../../../public/landing/step-money-phone.png";
import accuracy from "../../../public/landing/accuracy.png";

export const metadata: Metadata = { title: "How it works", description: "Connect once. Every Monday, Mise shows what the week will look like, what to order and what to change." };

interface Step { id: string; short: string; title: string; body: string[]; wide: StaticImageData; narrow: StaticImageData; alt: string }

const STEPS: Step[] = [
  {
    id: "connect", short: "Connections", title: "Connect your point of sale and supplier invoices.",
    body: [
      "Mise reads sales, items, customers and staff hours from Square every night. It only reads; it never changes anything there.",
      "Supplier invoices come in as Excel or CSV files, with a template to start from.",
    ],
    wide: connect, narrow: connectPhone,
    alt: "The Connections screen: Square connected and synced at 3:00 am, and 312 invoice lines from 4 suppliers.",
  },
  {
    id: "learn", short: "Learning", title: "Mise learns how your business really runs.",
    body: [
      "It works out your weekday rhythm and busy hours, then tests what rain, cold, holidays, promotions and new products actually do to your orders.",
      "A factor counts only after at least 8 days show the same effect. Until then Mise says what it is still waiting for, instead of guessing.",
    ],
    wide: learned, narrow: learnedPhone,
    alt: "What Mise has learned: rain lowers orders 11%, from 23 rainy days. Hot days and promotions show no clear effect. Cold days: 0 of 8 seen.",
  },
  {
    id: "plan", short: "Week", title: "Plan the week before it starts.",
    body: [
      "Each day gets the orders to expect and a range. Pick a day to see it hour by hour, next to the staff you usually schedule, the staff the range needs, and the deliveries due.",
      "When the whole range says a shift is over or under staffed, Mise suggests the change. You approve it and make it in your Square schedule. Mise never edits Square itself.",
    ],
    wide: week, narrow: weekDaysPhone,
    alt: "The 7-day forecast and Monday hour by hour: 130 orders expected, between 119 and 151, with orders, usual staff and needed staff for each hour.",
  },
  {
    id: "stock", short: "Supplies", title: "Never run out between deliveries.",
    body: [
      "Start with the 5 to 10 things you reorder most, and count them once a week. Mise works out how fast each one goes from your counts and what arrived.",
      "It warns you before something runs out ahead of its next drop, says how much to add, and writes the email to your supplier. You send it. Busy weeks use more, so the warning follows the forecast.",
    ],
    wide: supplies, narrow: suppliesPhone,
    alt: "The Supplies screen: oat milk runs out before Friday's delivery, 12 oz cups have about 4 days left with nothing ordered, and this week's deliveries.",
  },
  {
    id: "fix", short: "Leaks", title: "Fix what is costing you money.",
    body: [
      "Mise lines up sales, staff hours and invoices to find leaks: overstaffed hours, supplier price rises, promotions that lose money, stock thrown out, regulars who stopped coming.",
      "Each leak shows its amount, how sure Mise is, the rows behind it and one fix, with the steps to make it. Not worth fixing? Set it aside and it leaves the total.",
    ],
    wide: fix, narrow: fixPhone,
    alt: "A leak: 48 butter croissants bought a day and about 30 sold, costing $104.51 a week. The fix: order 35 a day.",
  },
  {
    id: "track", short: "Money", title: "See what came back.",
    body: [
      "Approving a fix records it. After 14 more days of sales, Mise runs the same check again and shows whether the leak shrank. Money counts only when Mise can show it, like a regular who returns within 30 days of a win-back text.",
      "Win-back texts go only to customers who said yes to texts. Every screen downloads as an Excel file.",
    ],
    wide: money, narrow: moneyPhone,
    alt: "Money recovered: $254 in November from 3 regulars who came back after a win-back text.",
  },
];

export default function HowItWorks() {
  return (
    <>
      <section className="how" aria-labelledby="how-h">
        <div className="landing-inner how-inner">
          <div className="how-head">
            <h1 id="how-h" className="landing-h1">How Mise works</h1>
            <p className="landing-lede">Connect once. Every Monday, Mise shows what the week will look like, what to order and what to change.</p>
            <ol className="step-nav" aria-label="Steps">
              {STEPS.map((s, i) => (
                <li key={s.id}><a href={`#step-${s.id}`}><span className="step-n">{i + 1}</span>{s.short}</a></li>
              ))}
            </ol>
          </div>

          <ol className="steps-list">
            {STEPS.map((s, i) => (
              <li key={s.id} id={`step-${s.id}`} className="how-step">
                <div className="how-text">
                  <span className="step-n" aria-hidden="true">{i + 1}</span>
                  <h2 className="how-title">{s.title}</h2>
                  {s.body.map((p) => <p key={p}>{p}</p>)}
                  {s.id === "connect" ? <a className="btn-link" href="/export/invoice-template.xlsx" download>Download the invoice template</a> : null}
                  {s.id === "learn" ? <a className="btn-link" href="#rules">The rules it follows</a> : null}
                </div>
                <figure className="how-shot">
                  <Image className="only-wide" src={s.wide} alt={s.alt} sizes="(max-width: 900px) 100vw, 42rem" />
                  <Image className="only-narrow" src={s.narrow} alt={s.alt} sizes="20rem" />
                  <figcaption className="small muted">Sample data</figcaption>
                </figure>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="landing-section" id="start" aria-labelledby="start-h">
        <div className="landing-inner setup-grid">
          <div className="stack-md">
            <h2 id="start-h" className="landing-h2">Setting up</h2>
            <p>Do the first two and Mise has enough to look for leaks. The rest can wait for a quiet afternoon.</p>
            <Link href="/connects" className="btn-link">What it connects to</Link>
          </div>
          <ol className="rules rules-light">
            {SETUP.map(([lead, rest]) => <li key={lead}><span><span className="strong">{lead}</span> {rest}</span></li>)}
          </ol>
        </div>
      </section>

      <section className="landing-band" id="rules" aria-labelledby="rules-h">
        <div className="landing-inner band-grid">
          <div className="stack-md">
            <h2 id="rules-h" className="landing-h2">It waits until it knows.</h2>
            <p>A forecast that guesses is worse than none. Mise holds back until your own numbers back it up, and shows how often it has been right.</p>
            <ol className="rules">
              {RULES.map(([lead, rest]) => (
                <li key={lead}><span><span className="strong">{lead}</span> {rest}</span></li>
              ))}
            </ol>
          </div>
          <figure className="shot-frame">
            <Image src={accuracy} alt="How close Mise has been: 72% of days landed inside the range, with an average miss of 9%, checked on the last 53 days." sizes="(max-width: 900px) 100vw, 26rem" />
          </figure>
        </div>
      </section>

      <CloseCta id="how" />
    </>
  );
}
