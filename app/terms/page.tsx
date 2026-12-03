import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/ui/BrandMark";

export const metadata: Metadata = { title: "Terms" };

// Plain terms for the pilot. Needs review by a lawyer before Mise charges anyone.
export default function Terms() {
  return (
    <main className="main stack-lg legal">
      <Link href="/" className="brand"><BrandMark />Mise</Link>
      <header className="page-head"><h1>Terms</h1><p className="lede">The short version of how Mise works with your business.</p><p className="small muted">Last updated December 3, 2026</p></header>
      <section className="stack">
        <h2>Estimates, not guarantees</h2>
        <p>Findings are calculated from your data and state their assumptions. They are estimates. You decide whether to act on them.</p>
        <h2>You approve every action</h2>
        <p>Mise records the fixes you approve. You make changes in Square yourself. Texts to customers are sent only after you approve them, and only to customers who agreed to receive texts.</p>
        <h2>Your data stays yours</h2>
        <p>You can disconnect Square or stop using Mise at any time.</p>
      </section>
    </main>
  );
}
