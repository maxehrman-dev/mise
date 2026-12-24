import type { Metadata } from "next";
import Link from "next/link";
import { env } from "@/env";
import { DATA_MAP, START_WITH } from "@/dataMap";
import { DataMapKey, DataMapList } from "@/ui/DataMapList";
import { CloseCta } from "../CloseCta";

export const metadata: Metadata = { title: "What it connects to", description: "Everything Mise learns from: sales, delivery apps, staff hours, supplier costs, supplies and deliveries, appointments, bills, your plans and the world outside." };

export default function Connects() {
  const demo = env().DEMO_MODE;
  return (
    <>
      <section className="landing-section" aria-labelledby="connects-h">
        <div className="landing-inner stack-xl">
          <div className="stack-md page-intro">
            <h1 id="connects-h" className="landing-h1">What Mise connects to</h1>
            <p className="landing-lede">
              A point of sale knows what sold. It does not know what anything cost, what is on the shelf, what arrives tomorrow,
              what is booked for next week or what the rent is. Mise uses each of those to answer a different question.
            </p>
            <p><span className="strong">Today that means Square, invoice files, and what you enter yourself.</span> The rest is marked not connected yet.{demo ? <> <Link href="/connections">See Connections in the sandbox</Link>.</> : null}</p>
          </div>

          <div className="stack">
            <DataMapList areas={DATA_MAP} detail />
            <DataMapKey />
          </div>

          <div className="start-with stack-md">
            <h2 className="landing-h2">Start with three things</h2>
            <ol className="rules rules-light">
              {START_WITH.map((s) => <li key={s}><span>{s}</span></li>)}
            </ol>
            <p><span className="strong">What you need to start:</span> 56 open days of sales history (about 2 months) and 3 months of supplier invoices.</p>
            <p className="small muted">Everything else adds answers as it is connected. Mise says which ones it is still missing instead of filling the gap with a guess.</p>
          </div>
        </div>
      </section>

      <CloseCta id="connects" />
    </>
  );
}
