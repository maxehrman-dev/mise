import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { db } from "@/db";
import { getBrief, findingId } from "@/brief/service";
import { formatWhole } from "@/lib/money";

export const metadata: Metadata = { title: "Free money leak audit" };

export default async function OnboardingPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const state = await (await db()).asUser(session.userId, async (sql) => {
    const [r] = await sql.query<{ square: boolean; invoices: number; unmatched: number }>(
      `select exists(select 1 from connections where business_id = $1 and provider = 'square' and status = 'connected') as square,
              (select count(*)::int from invoice_lines where business_id = $1) as invoices,
              (select count(distinct l.supplier_sku)::int from invoice_lines l where l.business_id = $1 and not exists
                (select 1 from ingredient_mappings m where m.business_id = l.business_id and m.supplier_id = l.supplier_id and m.supplier_sku = l.supplier_sku)) as unmatched`,
      [session.businessId]);
    return r!;
  });
  const brief = state.square ? await getBrief(session) : null;
  const first = brief?.costFindings[0] ?? brief?.findings[0];
  const steps = [
    { title: "Connect Square", body: "Mise reads your sales, menu, customers and staff hours. It never changes anything in Square.", done: state.square, href: "/connections", cta: "Connect Square" },
    { title: "Upload supplier invoices", body: "A CSV export from each supplier. Three months is enough to spot price changes.", done: state.invoices > 0, href: "/connections", cta: "Upload invoices" },
    { title: "See your first leak", body: first ? `${first.impactKind === "cost" ? "\u2212" : ""}${formatWhole(first.impactCents)} a week: ${first.title}` : "Mise ranks what is costing you money, with the rows behind every number.", done: Boolean(first), href: first ? `/findings/${findingId(first.key)}` : "/leaks", cta: "Open leaks" },
  ];
  const next = steps.findIndex((s) => !s.done);

  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>Your free money leak audit</h1>
        <p className="lede">Three steps, about 10 minutes. You see a real dollar amount at the end, or Mise tells you nothing is leaking.</p>
      </header>
      <ol className="steps">
        {steps.map((s, i) => (
          <li className="step" key={s.title}>
            <span className="step-n" aria-hidden="true">{i + 1}</span>
            <div className="stack-tight">
              <span className="strong">{s.title}{s.done ? <span className="tag small">Done</span> : null}</span>
              <span className="small muted">{s.body}</span>
            </div>
            {i === next || (next === -1 && i === steps.length - 1)
              ? <Link className="btn btn-primary" href={s.href}>{next === -1 ? "Open the leak" : s.cta}</Link>
              : s.done ? null : <span className="small muted">After step {i}</span>}
          </li>
        ))}
      </ol>
      {state.unmatched ? <p className="small muted">{state.unmatched} invoice items still need matching on <Link href="/connections">Connections</Link>. Mise lists them instead of guessing.</p> : null}
    </div>
  );
}
