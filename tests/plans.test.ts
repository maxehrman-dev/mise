import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { addPlan, approveStaffing, removePlan, staffingInstruction, staffingKey } from "../src/actions/plans";
import type { StaffingChange } from "../src/forecast/engine";
import { freshDb, makeBusiness } from "./support/db";

const OWNER = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000a2";
const NOW = new Date("2026-11-30T14:00:00Z");
let db: Db;
let biz: string;
let otherBiz: string;

const tuesday: StaffingChange = { date: "2026-12-01", weekday: "Tuesday", from: 14, to: 17, usual: 3, needed: 1, deltaHours: -6, deltaCents: -10870 };
const wednesday: StaffingChange = { date: "2026-12-02", weekday: "Wednesday", from: 7, to: 8, usual: 2, needed: 3, deltaHours: 1, deltaCents: 1812 };

beforeAll(async () => {
  db = await freshDb();
  biz = await makeBusiness(db, "Plans Café", OWNER);
  otherBiz = await makeBusiness(db, "Other Café", OTHER);
});
afterAll(async () => db?.close());

describe("staffing approvals", () => {
  it("writes a plain instruction the owner can follow in Square", () => {
    expect(staffingInstruction(tuesday)).toBe("Tuesday 2pm to 5pm: schedule 1 person instead of 3");
    expect(staffingInstruction(wednesday)).toBe("Wednesday 7am to 8am: schedule 3 people instead of 2");
  });
  it("records each change once, with an audit entry, even when approved twice", async () => {
    const run = () => db.asUser(OWNER, (sql) => approveStaffing(sql, { businessId: biz, userId: OWNER, changes: [tuesday, wednesday], now: NOW }));
    expect((await run()).approved).toBe(2);
    expect((await run()).approved).toBe(0);
    const rows = await db.query<{ finding_key: string; kind: string }>(`select finding_key, kind from actions where business_id = $1 order by finding_key`, [biz]);
    expect(rows.map((r) => r.finding_key)).toEqual([staffingKey(tuesday), staffingKey(wednesday)].sort());
    expect(rows.every((r) => r.kind === "schedule_change")).toBe(true);
    const audit = await db.query(`select 1 from audit_log where business_id = $1 and event = 'staffing.approved'`, [biz]);
    expect(audit).toHaveLength(2);
  });
});

describe("planned events", () => {
  it("adds and removes a plan for the owner's café, with audit entries", async () => {
    const fixed = "7b0c3c1e-5d9a-4f6e-8a51-0d2f6b1c9e44";
    const { id } = (await db.asUser(OWNER, (sql) => addPlan(sql, { businessId: biz, userId: OWNER, kind: "collab", title: "Pop-up with a bakery", startsOn: "2026-12-12", endsOn: "2026-12-12", now: NOW, id: fixed })))!;
    expect(id).toBe(fixed);
    // The same id again (a sandbox replay) adds nothing.
    expect(await db.asUser(OWNER, (sql) => addPlan(sql, { businessId: biz, userId: OWNER, kind: "collab", title: "Pop-up with a bakery", startsOn: "2026-12-12", endsOn: "2026-12-12", now: NOW, id: fixed }))).toBeNull();
    expect(await db.asUser(OWNER, (sql) => removePlan(sql, { businessId: biz, userId: OWNER, id, now: NOW }))).toBe(true);
    expect(await db.asUser(OWNER, (sql) => removePlan(sql, { businessId: biz, userId: OWNER, id, now: NOW }))).toBe(false);
    const events = await db.query<{ event: string }>(`select event from audit_log where business_id = $1 and event like 'plan.%' order by created_at, event`, [biz]);
    expect(events.map((e) => e.event).sort()).toEqual(["plan.added", "plan.removed"]);
  });
  it("cannot remove another café's plan", async () => {
    const { id } = (await db.asUser(OTHER, (sql) => addPlan(sql, { businessId: otherBiz, userId: OTHER, kind: "promo", title: "Their promo", startsOn: "2026-12-01", endsOn: "2026-12-07", now: NOW })))!;
    // Even naming the other business id, row level security hides the row from this user.
    expect(await db.asUser(OWNER, (sql) => removePlan(sql, { businessId: otherBiz, userId: OWNER, id, now: NOW }))).toBe(false);
    const [still] = await db.query(`select 1 from planned_events where id = $1`, [id]);
    expect(still).toBeTruthy();
  });
  it("rejects a plan that ends before it starts", async () => {
    await expect(db.asUser(OWNER, (sql) => addPlan(sql, { businessId: biz, userId: OWNER, kind: "promo", title: "Backwards", startsOn: "2026-12-07", endsOn: "2026-12-01", now: NOW }))).rejects.toThrow();
  });
});
