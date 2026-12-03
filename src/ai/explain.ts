import "server-only";
import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/env";
import type { Db } from "@/db/client";
import type { Finding } from "@/findings/types";
import { formatMoney } from "@/lib/money";
import { log } from "@/lib/log";
import { rateLimit } from "@/lib/rateLimit";
import { templateExplanation } from "./template";
import { validateExplanation } from "./validate";

// Claude receives only the computed finding as JSON and writes a short explanation.
// It never calculates. Output with any number not in the JSON is rejected and the
// plain template is used. Results are cached per finding, so each is explained once.

const SYSTEM = `You explain one finding to the owner of a small independent business.
Rules:
- Use only numbers that appear in the JSON, written exactly as they appear there. Never calculate, estimate, round or add a number.
- Never spell numbers out as words.
- Two sentences, under 60 words, plain everyday words.
- Say what is happening and why it costs money. Do not repeat the fix.
- No em dashes, no exclamation marks, no marketing words.`;

export function explanationInput(f: Finding) {
  return { title: f.title, weekly_amount: formatMoney(f.impactCents), period: f.period, facts: f.facts, assumption: f.assumption };
}

export function findingHash(f: Finding): string {
  return createHash("sha256").update(JSON.stringify(explanationInput(f))).digest("hex").slice(0, 32);
}

export async function explain(db: Db, businessId: string, f: Finding): Promise<{ text: string; source: "ai" | "template" }> {
  const hash = findingHash(f);
  const [cached] = await db.query<{ text: string; source: "ai" | "template" }>(`select text, source from explanations where business_id = $1 and finding_hash = $2`, [businessId, hash]);
  if (cached) return cached;

  const e = env();
  let text = templateExplanation(f);
  let source: "ai" | "template" = "template";
  let model: string | null = null;
  if (e.features.ai && (await rateLimit(db, `ai:${businessId}`, 60, 86_400))) {
    try {
      const input = explanationInput(f);
      const client = new Anthropic({ apiKey: e.ANTHROPIC_API_KEY, timeout: 20_000, maxRetries: 1 });
      model = e.ANTHROPIC_MODEL ?? "claude-opus-5-5";
      const res = await client.beta.messages.create({
        model,
        max_tokens: 400,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: SYSTEM,
        messages: [{ role: "user", content: JSON.stringify(input) }],
      });
      if (res.stop_reason !== "refusal") {
        const out = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join(" ").trim();
        const verdict = validateExplanation(out, input);
        if (verdict.ok) { text = out; source = "ai"; }
        else log.warn("ai.explanation_rejected", { type: f.type, reason: verdict.reason });
      }
    } catch (err) {
      log.warn("ai.explanation_failed", { type: f.type, error: err instanceof Error ? err.message : String(err) });
    }
  }
  await db.query(`insert into explanations(business_id, finding_hash, text, source, model) values ($1,$2,$3,$4,$5) on conflict do nothing`,
    [businessId, hash, text, source, source === "ai" ? model : null]);
  return { text, source };
}
