import Link from "next/link";
import { formatDate, localParts } from "@/lib/time";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSession } from "@/auth/session";
import { JOURNAL_COOKIE } from "@/db/sandbox";
import { StartOver } from "@/ui/StartOver";
import { BrandMark } from "@/ui/BrandMark";
import { BusinessSwitch } from "@/ui/BusinessSwitch";
import { Nav, type NavItem } from "@/ui/Nav";
import { vertical, type Module } from "@/verticals";

// Only screens that exist are in the navigation, and only the ones this kind of business uses.
const MODULE_NAV: Record<Module, NavItem> = {
  drops: { href: "/drops", label: "Drops", icon: "drops" },
  inventory: { href: "/inventory", label: "Inventory", icon: "inventory" },
  supplies: { href: "/supplies", label: "Supplies", icon: "supplies" },
};

function navFor(modules: Module[]): NavItem[] {
  const items: NavItem[] = [
    { href: "/week", label: "Week", icon: "week" },
    ...modules.map((m) => MODULE_NAV[m]),
    { href: "/leaks", label: "Leaks", icon: "leaks" },
    { href: "/money", label: "Money", icon: "money" },
    { href: "/connections", label: "Connections", icon: "connections" },
  ];
  // A phone tab bar holds five. Connections is the one owners open least.
  return items.map((i) => (items.length > 5 && i.href === "/connections" ? { ...i, desktopOnly: true } : i));
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const nav = navFor(vertical(session.kind).modules);
  const changed = session.demo && session.isSample && Boolean((await cookies()).get(JOURNAL_COOKIE)?.value);
  const tucked = nav.some((i) => i.desktopOnly);
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/week" className="brand"><BrandMark />Mise</Link>
        <Nav items={nav} />
        <div className="sidebar-foot">
          <span className="strong">{session.businessName}</span>
          {session.isSample ? <span>Sample data</span> : null}
          <BusinessSwitch current={session.businessId} businesses={session.businesses} />
          <Link href="/onboarding" className="foot-setup">{session.profile ? "Your setup plan" : "Set up your business"}</Link>
          <Link href="/activity" className="foot-setup">Activity</Link>
          <span className="foot-links"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></span>
        </div>
      </aside>
      <main className="main" id="main">
        <div className="mobile-brand">
          <BrandMark size={20} />
          <span className="strong">{session.businessName}</span>
          {tucked ? <Link className="btn-link mobile-connections" href="/connections">Connections</Link> : null}
          <BusinessSwitch current={session.businessId} businesses={session.businesses} />
        </div>
        {session.isSample ? (
          <div className="sandbox-note small muted"><p>
            Sample business: made-up data, with the clock stopped at {formatDate(localParts(session.now, session.timezone).date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}, 8:00 am. Nothing here is real.{changed ? " Your changes are only visible to you." : ""}
          </p>{changed ? <StartOver /> : null}</div>
        ) : null}
        {children}
      </main>
    </div>
  );
}
