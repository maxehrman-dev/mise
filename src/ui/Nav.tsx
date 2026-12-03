"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConnectionsIcon, DropsIcon, InventoryIcon, LeaksIcon, MoneyIcon, SuppliesIcon, WeekIcon } from "@/ui/Icons";

export interface NavItem {
  href: string; label: string; icon: keyof typeof ICONS;
  /** Left out of the phone tab bar when it would be the sixth tab; reached from the top of the screen instead. */
  desktopOnly?: boolean;
}

const ICONS = { week: WeekIcon, supplies: SuppliesIcon, drops: DropsIcon, inventory: InventoryIcon, leaks: LeaksIcon, money: MoneyIcon, connections: ConnectionsIcon };

export function Nav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {items.map((i) => {
        const active = i.href === "/leaks" ? path.startsWith("/leaks") || path.startsWith("/findings") : path.startsWith(i.href);
        const Icon = ICONS[i.icon];
        return (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined} className={i.desktopOnly ? "desktop-only" : undefined}>
            <Icon />
            <span>{i.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
