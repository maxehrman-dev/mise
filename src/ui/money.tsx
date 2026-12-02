import { formatMoney } from "@/lib/money";

/** A money figure that always carries its sign and meaning, never color alone. */
export function Loss({ cents, exact }: { cents: number; exact?: boolean }) {
  return <span className="loss">{"−"}{formatMoney(cents, { cents: exact })}</span>;
}
export function Gain({ cents, exact }: { cents: number; exact?: boolean }) {
  return <span className="gain">+{formatMoney(cents, { cents: exact })}</span>;
}
