import type { Metadata } from "next";
import Link from "next/link";
import { CloseCta } from "../CloseCta";
import { TIERS } from "../content";

export const metadata: Metadata = { title: "Plans", description: "Three ways to use Mise: a free audit, weekly Insights, and Autopilot." };

export default function Plans() {
  return (
    <>
      <section className="landing-section" aria-labelledby="plans-h">
        <div className="landing-inner stack-xl">
          <div className="stack-md page-intro">
            <h1 id="plans-h" className="landing-h1">Three ways to use Mise</h1>
            <p className="landing-lede">Start with the free audit. Move up when the weekly plan and the fixes are worth it to you.</p>
            <p className="muted">Early access pricing: the audit is free, and Insights and Autopilot are free while you are on the early access list. We will confirm pricing before charging anything.</p>
          </div>
          <ol className="tiers" role="list">
            {TIERS.map((t, i) => (
              <li key={t.name} className="tier">
                <span className="step-n" aria-hidden="true">{i + 1}</span>
                <h2 className="how-title">{t.name}</h2>
                <p>{t.line}</p>
                {t.lead ? <p className="small muted">{t.lead}</p> : null}
                <ul className="tier-list">
                  {t.items.map((item) => <li key={item}>{item}</li>)}
                </ul>
                <Link href={t.more.href} className="btn-link tier-more">{t.more.label}</Link>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <CloseCta id="plans" />
    </>
  );
}
