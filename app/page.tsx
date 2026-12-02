import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BrandMark } from "@/ui/BrandMark";
import { env } from "@/env";
import weekDesktop from "../public/landing/week-desktop.png";
import weekPhone from "../public/landing/week-phone.png";
import learned from "../public/landing/learned.png";
import leaks from "../public/landing/leaks-desktop.png";
import leaksPhone from "../public/landing/leaks-phone.png";

// The public homepage. Every picture is a capture of the running product on the
// sample café (scripts/landing-shots.mjs). No logos, quotes or numbers we cannot show.

export const metadata: Metadata = {
  title: { absolute: "Mise: know how busy next week will be" },
  description: "Mise forecasts each day at your café with an honest range, suggests the shifts to change, and finds the money leaking between your sales and your supplier invoices.",
};

const RULES = [
  ["No forecast at all", "until it has seen 56 open days, including 8 of every weekday. Until then it shows how far along it is."],
  ["One rainy day proves nothing.", "Rain, cold, holidays and promotions move a forecast only after at least 8 days show the same effect."],
  ["New things are flagged, not guessed.", "A first pop-up or a holiday it has not seen widens the range and says why."],
  ["Ranges come from its own misses,", "measured on weeks the forecast had not seen. It tells you how often it landed inside them."],
] as const;

export default function Home() {
  // With DEMO_MODE the sample café opens without an account. Without it, the way in is sign-in.
  const demo = env().DEMO_MODE;
  const cta = demo ? { href: "/week", label: "Open the sample café" } : { href: "/login", label: "Sign in to your café" };
  return (
    <div className="landing">
      <header className="landing-bar">
        <Link href="/" className="brand"><BrandMark />Mise</Link>
        <nav className="landing-links" aria-label="Homepage">
          <a href="#how">How it decides</a>
          {demo ? null : <Link href="/login">Sign in</Link>}
        </nav>
      </header>

      <main id="main">
        <section className="landing-hero" aria-labelledby="hero-h">
          <div className="landing-copy">
            <h1 id="hero-h">Know how busy next week will be, and staff for it.</h1>
            <p className="landing-lede">
              Mise is an operations analyst for independent cafés. It reads your Square sales, staff hours and supplier invoices,
              forecasts every day with an honest range, and tells you which shifts to change and where money is leaking.
            </p>
            <div className="row">
              <Link className="btn btn-primary" href={cta.href}>{cta.label}</Link>
              <a className="btn btn-text" href="#how">See how it decides</a>
            </div>
            <p className="small muted">The pictures are Corner Table Café, a made-up café with six months of generated sales.</p>
          </div>

          <div className="showcase">
            <figure className="display">
              <Image src={weekDesktop} alt="The Week ahead screen: 1,045 orders expected for November 30 to December 6, two staffing changes to approve, and a 7-day forecast with a range for each day." priority sizes="(max-width: 760px) 100vw, 72rem" />
            </figure>
            <figure className="phone">
              <Image src={weekPhone} alt="The same Week ahead screen on a phone." sizes="15rem" />
            </figure>
          </div>
        </section>

        <section className="landing-band" id="how" aria-labelledby="how-h">
          <div className="landing-inner band-grid">
            <div className="stack-md">
              <h2 id="how-h" className="landing-h2">It waits until it knows.</h2>
              <p>A forecast that guesses is worse than none. Mise holds back until your own numbers back it up, and tells you what it is still waiting for.</p>
              <ol className="rules">
                {RULES.map(([lead, rest]) => (
                  <li key={lead}><span><span className="strong">{lead}</span> {rest}</span></li>
                ))}
              </ol>
            </div>
            <figure className="shot-frame only-wide">
              <Image src={learned} alt="What Mise has learned: rain lowers orders 11%, learned from 23 rainy days. Hot days and promotions show no clear effect. Cold days: 0 of 8 seen. Traffic and tourism are not connected." sizes="(max-width: 900px) 100vw, 36rem" />
            </figure>
          </div>
        </section>

        <section className="landing-section" aria-labelledby="money-h">
          <div className="landing-inner money-grid">
            <figure className="display display-flat only-wide">
              <Image src={leaks} alt="The Leaks screen: $616 a week across four leaks, led by a pastry promotion that loses $362 a week." sizes="(max-width: 900px) 100vw, 44rem" />
            </figure>
            <figure className="phone phone-inline only-narrow">
              <Image src={leaksPhone} alt="The Leaks screen on a phone: $616 a week across four leaks." sizes="18rem" />
            </figure>
            <div className="stack-md">
              <h2 id="money-h" className="landing-h2">Then it finds the money.</h2>
              <ul className="ticks">
                <li>Every number opens to the sales rows, shifts and invoice lines behind it.</li>
                <li>You approve each fix. Mise never changes Square or texts a customer on its own.</li>
                <li>Win-back texts go only to customers who said yes to texts.</li>
                <li>Download any screen as an Excel file, and bring supplier invoices in from Excel.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="landing-band landing-close" aria-labelledby="close-h">
          <div className="landing-inner stack-md">
            <h2 id="close-h" className="landing-h2">{demo ? "See a full week of café numbers." : "Start with the week ahead."}</h2>
            <p>{demo ? "Open the sample café and click through the forecast, the leaks and the rows behind them. No sign-up." : "Sign in, connect Square, and Mise starts learning your café the same day."}</p>
            <div className="row"><Link className="btn btn-outline-light" href={cta.href}>{cta.label}</Link></div>
          </div>
        </section>
      </main>

      <footer className="landing-foot">
        <span className="row"><BrandMark size={20} /><span>Mise. Everything in its place.</span></span>
        <span className="foot-links"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></span>
      </footer>
    </div>
  );
}
