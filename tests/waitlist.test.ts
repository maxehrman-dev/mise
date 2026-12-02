import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { joinWaitlist, setWaitlistPos } from "../src/actions/waitlist";
import { freshDb, makeBusiness } from "./support/db";

const OWNER = "00000000-0000-4000-8000-0000000000b1";
let db: Db;

beforeAll(async () => {
  db = await freshDb();
  await makeBusiness(db, "Waitlist Café", OWNER);
});
afterAll(async () => db?.close());

describe("early access list", () => {
  it("keeps one row per email, whatever the case, without an error on the second try", async () => {
    const a = await db.tx((sql) => joinWaitlist(sql, "Owner@Cafe.com"));
    const b = await db.tx((sql) => joinWaitlist(sql, "owner@cafe.com "));
    expect(b.id).toBe(a.id);
    const rows = await db.query(`select 1 from waitlist where lower(email) = 'owner@cafe.com'`);
    expect(rows).toHaveLength(1);
  });
  it("saves the point of sale only when the id and the email match", async () => {
    const { id } = await db.tx((sql) => joinWaitlist(sql, "barista@cafe.com"));
    expect(await db.tx((sql) => setWaitlistPos(sql, { id, email: "someone@else.com", pos: "toast" }))).toBe(false);
    expect(await db.tx((sql) => setWaitlistPos(sql, { id, email: "Barista@cafe.com", pos: "toast" }))).toBe(true);
    const [row] = await db.query<{ pos: string }>(`select pos from waitlist where id = $1`, [id]);
    expect(row?.pos).toBe("toast");
  });
  it("is hidden from signed-in café owners", async () => {
    const rows = await db.asUser(OWNER, (sql) => sql.query(`select * from waitlist`)).catch((e: Error) => e);
    expect(rows).toBeInstanceOf(Error);
    expect(String(rows)).toMatch(/permission denied/);
  });
});
