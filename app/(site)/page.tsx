import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { env } from "@/env";
import { EarlyAccess } from "./EarlyAccess";
import { HashRedirect } from "./HashRedirect";
import weekDesktop from "../../public/landing/week-desktop.png";
import weekPhone from "../../public/landing/week-phone.png";

// Home: what Mise is, one picture of it, and where to read more. Kept to about
// two screens; each topic has its own page. Every picture is a capture of the
// running product (scripts/landing-shots.mjs).

export const metadata: Metadata = {
  title: { absolute: "Mise: know what next week needs" },
  description: "Mise plans the week ahead for independent small businesses: how busy each day will be, who to schedule, what to order before it runs out, and where money is leaking.",
};

// Named after the screens in the app, so the words match what you see inside.
const DOES = [
  { screen: "Week", title: "Plan the week", body: "Orders to expect each day, with an honest range, and the shifts to change.", href: "/how-it-works#step-plan" },
  { screen: "Supplies", title: "Never run out", body: "What is on the shelf, what is coming, and what runs out before the next delivery.", href: "/how-it-works#step-stock" },
  { screen: "Leaks", title: "Find the leaks", body: "Price rises, waste, overstaffed hours and regulars who stopped coming, with the rows behind each.", href: "/how-it-works#step-fix" },
  { screen: "Money", title: "See what came back", body: "Every fix you approve is tracked, and money counts only when Mise can show it.", href: "/how-it-works#step-track" },
];

export default function Home() {
  const demo = env().DEMO_MODE;
  return (
    <>
      <HashRedirect />
      <section className="landing-hero" aria-labelledby="hero-h">
        <div className="landing-copy" id="join">
          <p className="eyebrow">For independent cafés and shops on Square. Early access.</p>
          <h1 id="hero-h">Know what next week needs before it starts.</h1>
          <p className="landing-lede">
            Mise reads your sales, staff hours, supplier invoices and deliveries, forecasts every day with an honest range,
            and tells you who to schedule, what to order and where money is leaking.
          </p>
          <EarlyAccess id="hero" />
          {demo ? <p className="small">Want to look first? <Link href="/week">Open the sandbox</Link>: a sample café and a sample card shop, each with six months of made-up data.</p> : null}
        </div>

        <div className="showcase">
          <figure className="display">
            <Image src={weekDesktop} alt="The Week ahead screen: 1,045 orders expected for November 30 to December 6, two staffing changes to approve, and a 7-day forecast with a range for each day." priority sizes="(max-width: 760px) 100vw, 72rem" />
          </figure>
          <figure className="phone">
            <Image src={weekPhone} alt="The same Week ahead screen on a phone." sizes="15rem" />
          </figure>
          <p className="small muted shot-note">Real screens from the sandbox, with sample data.</p>
        </div>
      </section>

      <section className="landing-section" aria-labelledby="does-h">
        <div className="landing-inner stack-xl does-inner">
          <h2 id="does-h" className="landing-h2">What you get each week</h2>
          <ul className="does" role="list">
            {DOES.map((d) => (
              <li key={d.title}>
                <Link href={d.href} className="does-card">
                  <span className="small strong does-screen">{d.screen}</span>
                  <span className="how-title">{d.title}</span>
                  <span>{d.body}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="small muted">
            Built for cafés, bakeries, shops and tailors. Reads Square today, plus your invoices, counts and deliveries. <Link href="/connects">See everything it connects to</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
