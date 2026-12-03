import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { BrandMark } from "@/ui/BrandMark";
import { Nav, type NavItem } from "@/ui/Nav";

// Only screens that exist are in the navigation. New screens are added here when they ship.
const NAV: NavItem[] = [
  { href: "/week", label: "Week", icon: "week" },
  { href: "/supplies", label: "Supplies", icon: "supplies" },
  { href: "/leaks", label: "Leaks", icon: "leaks" },
  { href: "/money", label: "Money", icon: "money" },
  { href: "/connections", label: "Connections", icon: "connections" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/week" className="brand"><BrandMark />Mise</Link>
        <Nav items={NAV} />
        <div className="sidebar-foot">
          <span className="strong">{session.businessName}</span>
          {session.isSample ? <span>Sample data</span> : null}
          <span className="foot-links"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></span>
        </div>
      </aside>
      <main className="main" id="main">
        <div className="mobile-brand">
          <BrandMark size={20} />
          <span className="strong">{session.businessName}</span>
          {session.isSample ? <span className="sample-tag">Sample data</span> : null}
        </div>
        {children}
      </main>
    </div>
  );
}
