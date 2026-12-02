import type { Sql } from "@/db/client";

// Early access list. One row per email (case-insensitive). Joining twice is not
// an error and does not reveal whether the email was already on the list.

export const POS_OPTIONS = { square: "Square", toast: "Toast", clover: "Clover", other: "Something else" } as const;
export type Pos = keyof typeof POS_OPTIONS;

export async function joinWaitlist(sql: Sql, email: string): Promise<{ id: string }> {
  const [row] = await sql.query<{ id: string }>(
    `insert into waitlist(email) values ($1)
     on conflict (lower(email)) do update set updated_at = now() returning id`, [email.trim().toLowerCase()]);
  return row!;
}

// The id and the email must both match, so nobody can edit another signup by guessing ids.
export async function setWaitlistPos(sql: Sql, args: { id: string; email: string; pos: Pos }): Promise<boolean> {
  const rows = await sql.query<{ id: string }>(
    `update waitlist set pos = $3, updated_at = now() where id = $1 and lower(email) = lower($2) returning id`,
    [args.id, args.email.trim(), args.pos]);
  return rows.length === 1;
}
