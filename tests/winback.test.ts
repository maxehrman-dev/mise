import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { approveWinback, optKeyword, renderMessage, sendWindow } from "../src/actions/winback";
import { attributeRecoveries } from "../src/actions/attribution";
import { zonedTime } from "../src/lib/time";
import { freshDb, makeBusiness } from "./support/db";

const USER = "00000000-0000-4000-8000-0000000000e1";
const TZ = "America/Chicago";
let db: Db;
let biz: string;
let loc: string;
const ids: Record<string, string> = {};
const sent: Array<{ to: string; body: string }> = [];
const fakeSend = async (to: string, body: string) => { sent.push({ to, body }); return { status: "stubbed" as const }; };

async function customer(key: string, phone: string | null, consent: "granted" | "none" | "revoked") {
  const [c] = await db.query<{ id: string }>(
    `insert into customers(business_id, source, external_id, display_name, phone_e164, sms_consent, sms_consent_at, sms_consent_source)
     values ($1,'seed',$2,$3,$4,$5,$6,$7) returning id`,
    [biz, key, `${key} K.`, phone, consent, consent === "none" ? null : new Date("2026-06-01T15:00:00Z"), consent === "none" ? null : "Opted in at checkout"]);
  ids[key] = c!.id;
}
async function visit(key: string, at: Date, cents: number) {
  const [o] = await db.query<{ id: string }>(`insert into orders(business_id, location_id, source, external_id, state, closed_at, customer_id) values ($1,$2,'seed',$3,'completed',$4,$5) returning id`,
    [biz, loc, `o-${key}-${at.getTime()}`, at, ids[key]]);
  await db.query(`insert into order_line_items(business_id, order_id, external_uid, name_at_sale, quantity, base_price_cents, gross_cents, net_cents) values ($1,$2,'1','Latte',1,$3,$3,$3)`, [biz, o!.id, cents]);
}

beforeAll(async () => {
  db = await freshDb();
  biz = await makeBusiness(db, "Win-back Café", USER, TZ);
  const [l] = await db.query<{ id: string }>(`insert into locations(business_id, source, external_id, name) values ($1,'seed','L','Main') returning id`, [biz]);
  loc = l!.id;
  await customer("Ana", "+13125550101", "granted");
  await customer("Ben", "+13125550102", "granted");
  await customer("Cy", "+13125550103", "none");
  await customer("Dee", "+13125550104", "revoked");
  await customer("Eli", null, "granted");
});
afterAll(async () => db?.close());

const approve = (now: Date, key = "lapsed_regulars:test") => db.asUser(USER, (sql) => approveWinback(sql, {
  businessId: biz, userId: USER, findingKey: key, snapshot: {}, template: "Hi {first}, we miss you. Your next drink is on us.",
  customerIds: Object.values(ids), now, tz: TZ, send: fakeSend,
}));

describe("win-back texts", () => {
  it("personalizes the message and always ends with the opt-out line", () => {
    expect(renderMessage("Hi {first}, we miss you.", "Maria G.")).toBe("Hi Maria, we miss you. Reply STOP to opt out.");
    expect(renderMessage("Hi {first}. Reply STOP to opt out.", "Jo")).toBe("Hi Jo. Reply STOP to opt out.");
  });

  it("texts only customers with recorded consent and records why the rest were skipped", async () => {
    const res = await approve(zonedTime("2026-11-30", 10, 0, TZ));
    expect(res).toMatchObject({ stubbed: 2, skipped: 3, queued: 0 });
    expect(sent.map((s) => s.to).sort()).toEqual(["+13125550101", "+13125550102"]);
    const skipped = await db.query<{ skip_reason: string }>(`select skip_reason from action_messages where business_id = $1 and status = 'skipped' order by skip_reason`, [biz]);
    expect(skipped.map((s) => s.skip_reason)).toEqual(["Never agreed to texts", "No phone number on file", "Opted out of texts"]);
  });

  it("a second approval of the same finding sends nothing", async () => {
    const before = sent.length;
    expect(await approve(zonedTime("2026-11-30", 10, 5, TZ))).toEqual({ error: "This win-back was already approved. Nothing was sent twice." });
    expect(sent.length).toBe(before);
  });

  it("writes who approved it, when, and what was sent to the audit log", async () => {
    const [a] = await db.query<{ actor_id: string; details: { template: string; stubbed: number } }>(`select actor_id, details from audit_log where business_id = $1 and event = 'winback.approved'`, [biz]);
    expect(a!.actor_id).toBe(USER);
    expect(a!.details).toMatchObject({ template: "Hi {first}, we miss you. Your next drink is on us.", stubbed: 2 });
  });

  it("outside 8am to 9pm, texts wait until 8am", async () => {
    const late = zonedTime("2026-11-30", 22, 15, TZ);
    expect(sendWindow(late, TZ)).toEqual({ sendNow: false, at: zonedTime("2026-12-01", 8, 0, TZ) });
    expect(sendWindow(zonedTime("2026-11-30", 6, 0, TZ), TZ).at).toEqual(zonedTime("2026-11-30", 8, 0, TZ));
    const res = await approve(late, "lapsed_regulars:night");
    expect(res).toMatchObject({ queued: 2, stubbed: 0, skipped: 3 });
  });

  it("recognizes opt-out and opt-in replies in any letter case", () => {
    for (const w of ["STOP", "stop", " Stop ", "unsubscribe", "Cancel", "END", "quit", "opt out", "STOPALL"]) expect(optKeyword(w)).toBe("stop");
    expect(optKeyword("start")).toBe("start");
    expect(optKeyword("stop by later?")).toBeNull();
  });
});

describe("recovery attribution", () => {
  it("counts visits within 30 days of the first text, never later, never twice", async () => {
    const [first] = await db.query<{ sent_at: Date }>(`select min(sent_at) as sent_at from action_messages where business_id = $1 and status = 'stubbed'`, [biz]);
    const t0 = first!.sent_at;
    await visit("Ana", new Date(t0.getTime() + 2 * 86_400_000), 600);   // counts
    await visit("Ana", new Date(t0.getTime() + 29 * 86_400_000), 450);  // counts
    await visit("Ana", new Date(t0.getTime() + 31 * 86_400_000), 999);  // too late
    await visit("Cy", new Date(t0.getTime() + 3 * 86_400_000), 700);    // never texted (no consent)
    await visit("Ben", new Date(t0.getTime() - 86_400_000), 500);        // before the text
    const asOf = new Date(t0.getTime() + 40 * 86_400_000);
    expect(await db.tx((sql) => attributeRecoveries(sql, biz, asOf))).toBe(2);
    expect(await db.tx((sql) => attributeRecoveries(sql, biz, asOf))).toBe(0); // idempotent: no dollar counted twice
    const [r] = await db.query<{ cents: number; customers: number }>(`select sum(amount_cents)::int as cents, count(distinct customer_id)::int as customers from recoveries where business_id = $1`, [biz]);
    expect(r).toEqual({ cents: 1050, customers: 1 });
  });
});
