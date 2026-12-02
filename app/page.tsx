import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { BrandMark } from "@/ui/BrandMark";
import { env } from "@/env";
import { EarlyAccess } from "./EarlyAccess";
import weekDesktop from "../public/landing/week-desktop.png";
import weekPhone from "../public/landing/week-phone.png";
import connect from "../public/landing/step-connect.png";
import connectPhone from "../public/landing/step-connect-phone.png";
import learned from "../public/landing/learned.png";
import learnedPhone from "../public/landing/learned-phone.png";
import week from "../public/landing/step-week.png";
import weekDaysPhone from "../public/landing/step-week-phone.png";
import fix from "../public/landing/step-fix.png";
import fixPhone from "../public/landing/step-fix-phone.png";
import money from "../public/landing/step-money.png";
import moneyPhone from "../public/landing/step-money-phone.png";
import accuracy from "../public/landing/accuracy.png";

// The public homepage, shaped like a product page: early access is the one
// main action, the sandbox is a small link. Every picture is a capture of the
// running product on the sample café (scripts/landing-shots.mjs). No logos,
// quotes, prices or numbers we cannot show.

export const metadata: Metadata = {
  title: { absolute: "Mise: know how busy next week will be" },
  description: "Mise forecasts each day at your café with an honest range, suggests the shifts to change, and finds the money leaking between your sales and your supplier invoices.",
};

interface Step { id: string; short: string; title: string; body: string[]; wide: StaticImageData; narrow: StaticImageData; alt: string }

const STEPS: Step[] = [
  {
    id: "connect", short: "Connect", title: "Connect Square and your supplier invoices.",
    body: [
      "Mise reads sales, menu items, customers and staff hours from Square every night. It only reads; it never changes anything there.",
      "Supplier invoices come in as Excel or CSV files, with a template to start from.",
    ],
    wide: connect, narrow: connectPhone,
    alt: "The Connections screen: Square connected and synced at 3:00 am, and 312 invoice lines from 4 suppliers.",
  },
  {
    id: "learn", short: "Learn", title: "Mise learns how your café really runs.",
    body: [
      "It works out your weekday rhythm and busy hours, then tests what rain, cold, holidays, promotions and new products actually do to your orders.",
      "A factor counts only when enough days agree. Until then Mise says what it is still waiting for, instead of guessing.",
    ],
    wide: learned, narrow: learnedPhone,
    alt: "What Mise has learned: rain lowers orders 11%, from 23 rainy days. Hot days and promotions show no clear effect. Cold days: 0 of 8 seen.",
  },
  {
    id: "plan", short: "Plan", title: "Plan the week before it starts.",
    body: [
      "Each day gets the orders to expect and a range. Pick a day to see it hour by hour, next to the staff you usually schedule and the staff the range needs.",
      "When the whole range says a shift is over or under staffed, Mise suggests the change. You approve it and make it in Square.",
    ],
    wide: week, narrow: weekDaysPhone,
    alt: "The 7-day forecast and Monday hour by hour: 130 orders expected, between 119 and 151, with orders, usual staff and needed staff for each hour.",
  },
  {
    id: "fix", short: "Fix", title: "Fix what is costing you money.",
    body: [
      "Mise lines up sales, staff hours and invoices to find leaks: overstaffed hours, supplier price rises, promotions that lose money, food thrown out, regulars who stopped coming.",
      "Each leak shows its amount, the rows behind it and one fix. Nothing happens until you approve it.",
    ],
    wide: fix, narrow: fixPhone,
    alt: "A leak: 48 butter croissants bought a day and about 30 sold, costing $104.51 a week. The fix: order 35 a day.",
  },
  {
    id: "track", short: "Track", title: "See what came back.",
    body: [
      "Approved fixes are tracked on one screen. Money counts only when Mise can show it, like a regular who returns within 30 days of a win-back text.",
      "Win-back texts go only to customers who said yes to texts. Every screen downloads as an Excel file.",
    ],
    wide: money, narrow: moneyPhone,
    alt: "Money recovered: $254 in November from 3 regulars who came back after a win-back text.",
  },
];

const RULES = [
  ["No forecast at all", "until it has seen 56 open days, including 8 of every weekday. Until then it shows how far along it is."],
  ["One rainy day proves nothing.", "Rain, cold, holidays and promotions move a forecast only after at least 8 days show the same effect."],
  ["New things are flagged, not guessed.", "A first pop-up or a holiday it has not seen widens the range and says why."],
  ["Ranges come from its own misses,", "measured on weeks the forecast had not seen. It tells you how often it landed inside them."],
] as const;


interface Tier { name: string; line: string; lead?: string; items: string[] }

const TIERS: Tier[] = [
  {
    name: "Free audit", line: "See what your numbers already say.",
    items: ["Connect Square and upload three months of supplier invoices", "Your first ranked leaks, each with the rows behind it", "One time, to see if Mise is worth it for your café"],
  },
  {
    name: "Insights", line: "Know the week before it starts.", lead: "Everything in the audit, every week, plus:",
    items: ["Week-ahead forecast with a range for each day", "Staffing suggestions hour by hour", "Every leak, with evidence", "Monday email brief and Excel downloads"],
  },
  {
    name: "Autopilot", line: "Approve a fix and Mise carries it out.", lead: "Everything in Insights, plus:",
    items: ["Win-back texts to regulars who said yes to texts", "Shift and promotion changes, ready to approve", "Money-back tracker", "A record of every action and who approved it"],
  },
];

const FAQ: Array<[string, string]> = [
  ["Which point of sale does Mise work with?", "Square today. Tell us yours when you sign up; it decides what we connect next."],
  ["Can Mise change anything in Square?", "No. Mise only reads. When it suggests a change, you approve it and make it yourself."],
  ["How soon does the forecast work?", "It needs 56 open days of sales, including 8 of each weekday. Mise reads your last six months of Square history on the first sync, so most cafés get a forecast on day one."],
  ["What happens to my data?", "It is used only to run Mise for your café. It is never sold and never used to train AI models."],
  ["What is the sandbox?", "Corner Table Café, a made-up café with six months of generated sales. Click anything; nothing there is real."],
];

export default function Home() {
  // DEMO_MODE deploys carry a sandbox: the sample café opens without an account.
  const demo = env().DEMO_MODE;
  const faq = demo ? FAQ : FAQ.filter(([q]) => q !== "What is the sandbox?");
  return (
    <div className="landing">
      <header className="landing-top">
        <div className="landing-bar">
          <Link href="/" className="brand"><BrandMark />Mise</Link>
          <nav className="landing-links only-wide" aria-label="Homepage">
            <a href="#how">How it works</a>
            <a href="#plans">Plans</a>
            <a href="#faq">Questions</a>
          </nav>
          <span className="landing-actions">
            {demo ? <Link href="/week" className="sandbox-link">Try the sandbox</Link> : <Link href="/login" className="sandbox-link">Sign in</Link>}
            <a href="#join" className="btn btn-secondary">Get early access</a>
          </span>
        </div>
      </header>

      <main id="main">
        <section className="landing-hero" aria-labelledby="hero-h">
          <div className="landing-copy" id="join">
            <p className="eyebrow">For independent cafés. Early access.</p>
            <h1 id="hero-h">Know how busy next week will be, and staff for it.</h1>
            <p className="landing-lede">
              Mise reads your Square sales, staff hours and supplier invoices, forecasts every day with an honest range,
              and tells you which shifts to change and where money is leaking.
            </p>
            <EarlyAccess id="hero" />
            {demo ? <p className="small">Want to look first? <Link href="/week">Open the sandbox café</Link>, no sign-up.</p> : null}
          </div>

          <div className="showcase">
            <figure className="display">
              <Image src={weekDesktop} alt="The Week ahead screen: 1,045 orders expected for November 30 to December 6, two staffing changes to approve, and a 7-day forecast with a range for each day." priority sizes="(max-width: 760px) 100vw, 72rem" />
            </figure>
            <figure className="phone">
              <Image src={weekPhone} alt="The same Week ahead screen on a phone." sizes="15rem" />
            </figure>
          </div>
          <p className="works-with small muted">Works with Square. Supplier invoices from Excel or CSV. Weather and public holidays built in. Every screen downloads to Excel.</p>
        </section>

        <section className="how" id="how" aria-labelledby="how-h">
          <div className="landing-inner how-inner">
            <div className="how-head">
              <h2 id="how-h" className="landing-h2">How Mise works</h2>
              <p className="landing-lede">Connect once. Every Monday, Mise shows what the week will look like and what to change.</p>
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
                    <span className="step-n step-n-lg" aria-hidden="true">{i + 1}</span>
                    <h3 className="how-title">{s.title}</h3>
                    {s.body.map((p) => <p key={p}>{p}</p>)}
                    {s.id === "learn" ? <a className="btn-link" href="#rules">The rules it follows</a> : null}
                  </div>
                  <figure className="how-shot">
                    <Image className="only-wide" src={s.wide} alt={s.alt} sizes="(max-width: 900px) 100vw, 42rem" />
                    <Image className="only-narrow" src={s.narrow} alt={s.alt} sizes="20rem" />
                  </figure>
                </li>
              ))}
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

        <section className="landing-section" id="plans" aria-labelledby="plans-h">
          <div className="landing-inner stack-xl">
            <div className="stack-md">
              <h2 id="plans-h" className="landing-h2">Three ways to use Mise</h2>
              <p className="landing-lede">Start with the free audit. Move up when the week-ahead forecast and the fixes are worth it to you.</p>
            </div>
            <ol className="tiers" role="list">
              {TIERS.map((t, i) => (
                <li key={t.name} className="tier">
                  <span className="step-n" aria-hidden="true">{i + 1}</span>
                  <h3 className="how-title">{t.name}</h3>
                  <p>{t.line}</p>
                  {t.lead ? <p className="small muted">{t.lead}</p> : null}
                  <ul className="tier-list">
                    {t.items.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="landing-section faq-section" id="faq" aria-labelledby="faq-h">
          <div className="landing-inner faq-grid">
            <h2 id="faq-h" className="landing-h2">Questions</h2>
            <div className="group">
              {faq.map(([q, a]) => (
                <details key={q} className="faq">
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section landing-close" aria-labelledby="close-h">
          <div className="landing-inner stack-md close-inner">
            <h2 id="close-h" className="landing-h2">Get early access</h2>
            <p>We are opening Mise to a small group of cafés first. Leave your email and we will write when your spot opens.</p>
            <EarlyAccess id="close" tone="secondary" />
          </div>
        </section>
      </main>

      <footer className="landing-foot">
        <span className="row"><BrandMark size={20} /><span>Mise. Everything in its place.</span></span>
        <span className="foot-links">
          {demo ? <Link href="/week">Sandbox</Link> : <Link href="/login">Sign in</Link>}
          <Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link>
        </span>
      </footer>
    </div>
  );
}
