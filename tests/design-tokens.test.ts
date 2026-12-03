import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { color, cssVar, radius } from "../src/design/tokens";

function luminance(hex: string): number {
  const n = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("design tokens", () => {
  it("tokens.css and tokens.ts carry identical values", () => {
    const css = readFileSync(new URL("../src/design/tokens.css", import.meta.url), "utf8");
    for (const [name, hex] of Object.entries(color)) {
      const v = cssVar[name as keyof typeof color];
      expect(css, `${v}`).toMatch(new RegExp(`${v}:\\s*${hex};`, "i"));
    }
  });

  it("defines at most five type sizes and a three-step radius scale", () => {
    const css = readFileSync(new URL("../src/design/tokens.css", import.meta.url), "utf8");
    expect(css.match(/--text-[a-z]+:/g)?.length).toBeLessThanOrEqual(5);
    expect(css.match(/--radius[\w-]*:/g)?.length).toBe(3); // controls, cards, pills
    expect(css).toContain(`--radius: ${radius};`);
  });

  // Every pairing the UI uses. Text needs 4.5:1, UI elements and icons 3:1.
  const text: Array<[string, string, string]> = [
    ["ink on linen", color.ink, color.linen],
    ["ink on surface", color.ink, color.surface],
    ["ink on linen-raised", color.ink, color.linenRaised],
    ["ink on forest-tint", color.ink, color.forestTint],
    ["muted on linen", color.muted, color.linen],
    ["muted on surface", color.muted, color.surface],
    ["muted on linen-raised", color.muted, color.linenRaised],
    ["forest link on linen", color.forest, color.linen],
    ["forest on forest-tint", color.forest, color.forestTint],
    ["linen on forest button", color.linen, color.forest],
    ["linen on slate panel", color.linen, color.slate],
    ["gain on surface", color.gain, color.surface],
    ["gain on linen", color.gain, color.linen],
    ["loss on surface", color.loss, color.surface],
    ["loss on linen", color.loss, color.linen],
    ["loss-on-slate on slate", color.lossOnSlate, color.slate],
  ];
  it.each(text)("text contrast %s is at least 4.5:1", (_n, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  const ui: Array<[string, string, string]> = [
    ["forest button on linen", color.forest, color.linen],
    ["muted icon on surface", color.muted, color.surface],
    ["focus ring forest on surface", color.forest, color.surface],
  ];
  it.each(ui)("UI contrast %s is at least 3:1", (_n, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});
