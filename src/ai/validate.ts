// Guards on AI output. The model may only restate numbers that are already in the
// finding it was given. Anything else, and the plain template is used instead.

const NUMBER = /\$?\d[\d,]*(?:\.\d+)?%?/g;
const SPELLED = /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|half|double|twice|triple|dozen|percent)\b/i;
const BANNED = /\u2014|\b(unlock\w*|supercharg\w*|seamless\w*|revolutioni[sz]\w*|ai-powered|leverage|synergy)\b/i; // anti-vibe-ignore: this pattern detects banned wording

export function numbersIn(text: string): string[] {
  return (text.match(NUMBER) ?? []).map((t) => t.replace(/[$,]/g, "")).map((t) => (t.endsWith("%") ? t : String(Number(t))));
}

export function allowedNumbers(input: unknown): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "number") out.add(String(v));
    else if (typeof v === "string") for (const n of numbersIn(v)) { out.add(n); if (n.endsWith("%")) out.add(n.slice(0, -1)); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(input);
  return out;
}

export type Verdict = { ok: true } | { ok: false; reason: string };

export function validateExplanation(text: string, input: unknown): Verdict {
  const t = text.trim();
  if (!t) return { ok: false, reason: "empty" };
  if (t.length > 420) return { ok: false, reason: "too long" };
  if ((t.match(/[.!?](\s|$)/g) ?? []).length > 3) return { ok: false, reason: "more than 3 sentences" };
  if (BANNED.test(t)) return { ok: false, reason: "banned wording" };
  if (/!/.test(t)) return { ok: false, reason: "exclamation mark" };
  const spelled = t.match(SPELLED);
  if (spelled) return { ok: false, reason: `spelled-out number "${spelled[0]}"` };
  const allowed = allowedNumbers(input);
  for (const n of numbersIn(t)) {
    if (!allowed.has(n)) return { ok: false, reason: `number not in the finding: ${n}` };
  }
  return { ok: true };
}
