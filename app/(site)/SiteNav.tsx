"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "./content";

/** Page links: in the bar on wide screens, as a row of tabs under it on phones. */
export function SiteNav({ variant }: { variant: "bar" | "tabs" }) {
  const path = usePathname();
  return (
    <nav className={variant === "bar" ? "landing-links" : "site-tabs"} aria-label={variant === "bar" ? "Site" : "Site pages"}>
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>{n.label}</Link>
      ))}
    </nav>
  );
}
