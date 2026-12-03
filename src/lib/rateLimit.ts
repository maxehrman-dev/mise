import "server-only";
import type { Db } from "@/db/client";
import { isReplaying } from "@/demo/journal";

// Fixed-window counter in Postgres, so limits hold across serverless instances.
export async function rateLimit(db: Db, key: string, limit: number, windowSeconds: number, now = new Date()): Promise<boolean> {
  if (isReplaying()) return true; // a sandbox replay re-applies changes that already passed this check
  const windowStart = new Date(Math.floor(now.getTime() / (windowSeconds * 1000)) * windowSeconds * 1000);
  const [row] = await db.query<{ count: number }>(
    `insert into rate_limits(key, window_start, count) values ($1, $2, 1)
     on conflict (key, window_start) do update set count = rate_limits.count + 1 returning count`,
    [key.slice(0, 200), windowStart]);
  if (Math.random() < 0.01) await db.query(`delete from rate_limits where window_start < now() - interval '1 day'`);
  return (row?.count ?? 0) <= limit;
}

export function clientIp(headers: Headers): string {
  return (headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
}
