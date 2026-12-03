import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { db } from "@/db";
import { buildSetupPlan, parseProfile, vertical } from "@/verticals";
import { loadPlanState } from "./state";
import { Wizard } from "./Wizard";

export const metadata: Metadata = { title: "Set up Mise" };

export default async function OnboardingPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const state = await (await db()).asUser(session.userId, (sql) => loadPlanState(sql, session.businessId));
  // Saved answers go straight to the plan. Otherwise start from smart defaults for this business.
  const initial = session.profile ? parseProfile(session.profile as unknown as Record<string, unknown>)
    : parseProfile({ kind: session.kind, name: session.isSample ? "" : session.businessName, pos: "square", staff: "small", scheduler: "pos",
      goals: vertical(session.kind).goals.slice(0, 2).map((g) => g.id) });
  const plan = session.profile ? buildSetupPlan(initial, state) : null;

  return (
    <div className="stack-lg onboarding">
      <header className="page-head">
        <h1>Set up Mise for your business</h1>
        <p className="lede">Six quick questions, then a plan that says what to connect and what each piece answers. About 2 minutes.</p>
      </header>
      <Wizard initial={initial} initialPlan={plan} isSample={session.isSample} businesses={session.businesses} currentId={session.businessId} />
    </div>
  );
}
