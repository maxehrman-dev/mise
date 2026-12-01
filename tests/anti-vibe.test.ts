import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without types
import { check } from "../scripts/anti-vibe-check.mjs";

describe("anti-vibe gate", () => {
  it("has zero violations across code, styles, copy and docs", () => {
    const violations = check() as Array<{ file: string; line: number; rule: string; msg: string }>;
    const report = violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.msg}`).join("\n");
    expect(violations, report).toEqual([]);
  });
});
