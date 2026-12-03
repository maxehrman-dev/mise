import Link from "next/link";
import { BrandMark } from "@/ui/BrandMark";
import { env } from "@/env";
import { SiteNav } from "./SiteNav";
import { NAV } from "./content";

// The public site: a short home page and one page per topic, sharing this bar
// and footer. Early access is the main action everywhere; the sandbox is a
// small link.

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  const demo = env().DEMO_MODE;
  return (
    <div className="landing">
      <header className="landing-top">
        <div className="landing-bar">
          <Link href="/" className="brand"><BrandMark />Mise</Link>
          <SiteNav variant="bar" />
          <span className="landing-actions">
            {demo ? <Link href="/week" className="sandbox-link">Try the sandbox</Link> : <Link href="/login" className="sandbox-link">Sign in</Link>}
            <a href="#join" className="btn btn-secondary">Get early access</a>
          </span>
        </div>
        <SiteNav variant="tabs" />
      </header>

      <main id="main">{children}</main>

      <footer className="landing-foot">
        <span className="row"><BrandMark size={20} /><span>Mise. Everything in its place.</span></span>
        <span className="foot-links">
          {NAV.map((n) => <Link key={n.href} href={n.href}>{n.label}</Link>)}
          {demo ? <Link href="/week">Sandbox</Link> : <Link href="/login">Sign in</Link>}
          <Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link>
        </span>
      </footer>
    </div>
  );
}
