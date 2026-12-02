import { describe, expect, it } from "vitest";
import { parseEnv, EnvError } from "../src/env";
import { decryptSecret, encryptSecret } from "../src/lib/crypto";
import { formatMoney, formatSigned, ratio, roundRatio } from "../src/lib/money";
import { lastCompleteWeek, localParts, zonedTime } from "../src/lib/time";
import { safeNext } from "../src/auth/session";
import { redact } from "../src/lib/log";

describe("time zone math", () => {
  const tz = "America/Chicago";
  it("buckets local hours correctly on both sides of the 1 November 2026 DST change", () => {
    const before = zonedTime("2026-10-31", 9, 30, tz);
    const after = zonedTime("2026-11-02", 9, 30, tz);
    expect(before.toISOString()).toBe("2026-10-31T14:30:00.000Z"); // CDT, UTC-5
    expect(after.toISOString()).toBe("2026-11-02T15:30:00.000Z"); // CST, UTC-6
    expect(localParts(after, tz)).toMatchObject({ hour: 9, weekday: 0, date: "2026-11-02" });
  });
  it("uses the business time zone, not the server's, for 'this week'", () => {
    const tokyoMorning = new Date("2026-11-30T00:30:00Z"); // Monday in Tokyo, still Sunday in Chicago
    expect(lastCompleteWeek(tokyoMorning, tz)).toEqual({ start: "2026-11-16", end: "2026-11-22" });
    expect(lastCompleteWeek(zonedTime("2026-11-30", 8, 0, tz), tz)).toEqual({ start: "2026-11-23", end: "2026-11-29" });
  });
});

describe("money", () => {
  it("rounds exact fractions once, half up", () => {
    expect(roundRatio(ratio(4275, 100))).toBe(43);
    expect(roundRatio(ratio(-4250, 100))).toBe(-43);
  });
  it("always signs gains and losses", () => {
    expect(formatSigned(12000)).toBe("+$120");
    expect(formatSigned(-18450)).toBe("−$184.50");
    expect(formatMoney(10700)).toBe("$107");
    expect(() => formatMoney(10.5)).toThrow();
  });
});

describe("environment", () => {
  it("names every missing required variable", () => {
    try {
      parseEnv({ DATA_BACKEND: "supabase" });
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(EnvError);
      expect((err as EnvError).missing).toEqual(expect.arrayContaining(["NEXT_PUBLIC_SUPABASE_URL", "SQUARE_APP_ID", "ANTHROPIC_API_KEY", "TOKEN_ENCRYPTION_KEY"]));
      expect((err as Error).message).toContain("SUPABASE_SERVICE_ROLE_KEY");
    }
  });
  it("only allows the local database in demo mode", () => {
    expect(() => parseEnv({ DATA_BACKEND: "pglite" })).toThrow(/only allowed with DEMO_MODE=true/);
    expect(parseEnv({ DATA_BACKEND: "pglite", DEMO_MODE: "true" }).features).toEqual({ square: false, ai: false, sms: "stub", email: false });
  });
  it("keeps texts stubbed in demo mode even when Twilio is configured", () => {
    const e = parseEnv({ DATA_BACKEND: "pglite", DEMO_MODE: "true", TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_FROM_NUMBER: "+13125550100" });
    expect(e.features.sms).toBe("stub");
  });
});

describe("security helpers", () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  it("encrypts tokens at rest and detects tampering", () => {
    const sealed = encryptSecret("EAAAl-sandbox-token", key);
    expect(sealed).not.toContain("EAAAl");
    expect(decryptSecret(sealed, key)).toBe("EAAAl-sandbox-token");
    expect(() => decryptSecret(sealed.slice(0, -2) + "xx", key)).toThrow();
  });
  it("only redirects to internal app paths", () => {
    expect(safeNext("/connections")).toBe("/connections");
    expect(safeNext("https://evil.example")).toBe("/week");
    expect(safeNext("//evil.example")).toBe("/week");
    expect(safeNext("/api/cron/sync")).toBe("/week");
  });
  it("redacts secrets from logs", () => {
    expect(redact({ access_token: "abc", phone: "+13125550100", count: 3 })).toEqual({ access_token: "[redacted]", phone: "[redacted]", count: 3 });
  });
});
