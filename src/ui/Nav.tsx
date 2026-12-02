"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConnectionsIcon, LeaksIcon, MoneyIcon, WeekIcon } from "@/ui/Icons";

export interface NavItem { href: string; label: string; icon: "week" | "leaks" | "money" | "connections" }

const ICONS = { week: WeekIcon, leaks: LeaksIcon, money: MoneyIcon, connections: ConnectionsIcon };

export function Nav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {items.map((i) => {
        const active = i.href === "/leaks" ? path.startsWith("/leaks") || path.startsWith("/findings") : path.startsWith(i.href);
        const Icon = ICONS[i.icon];
        return (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined}>
            <Icon />
            <span>{i.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
