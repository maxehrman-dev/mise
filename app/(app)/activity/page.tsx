import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { describe, loadActivity } from "@/actions/activity";
import { db } from "@/db";
import { formatWhen } from "@/lib/time";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const rows = await (await db()).asUser(session.userId, (sql) => loadActivity(sql, session.businessId));
  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>Activity</h1>
        <p className="lede">Everything you approved, counted, added or undid, newest first. Nothing here can be edited.</p>
      </header>
      {rows.length ? (
        <div className="table-wrap table-stack">
          <table className="table">
            <thead><tr><th scope="col">When</th><th scope="col">What</th><th scope="col">Details</th><th scope="col">Who</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const line = describe(r);
                return (
                  <tr key={r.id}>
                    <td data-label="When">{formatWhen(r.at, session.timezone, session.now)}</td>
                    <td data-label="What">{line.what}</td>
                    <td data-label="Details">{line.detail || "No details"}</td>
                    <td data-label="Who">{r.actor === "system" ? "Mise" : r.actorId === session.userId ? "You" : "A teammate"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="notice"><span className="strong">Nothing yet.</span><p className="small">Approve a fix from <Link href="/leaks">Leaks</Link> or a change from <Link href="/week">Week</Link> and it appears here.</p></div>
      )}
      {rows.length === 100 ? <p className="small muted">Showing the last 100.</p> : null}
    </div>
  );
}
