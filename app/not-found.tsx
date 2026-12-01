import Link from "next/link";
import type { Metadata } from "next";
import { BrandMark } from "@/ui/BrandMark";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="main stack-lg login">
      <Link href="/" className="brand"><BrandMark />Mise</Link>
      <header className="page-head">
        <h1>This page is not here</h1>
        <p className="lede">The link may be old, or the page was moved.</p>
      </header>
      <div className="row"><Link className="btn btn-primary" href="/">Go to Mise</Link></div>
    </main>
  );
}
