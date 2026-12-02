import "server-only";
import { color, font, radius } from "@/design/tokens";
import { formatWhole } from "@/lib/money";
import type { Brief } from "@/findings/engine";

// The weekly brief as a plain, light email. Email clients ignore CSS variables,
// so colors come from the same token file as the app. No images, few links.

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function briefEmail(b: Brief, businessName: string, appUrl: string): { subject: string; html: string; text: string } {
  const n = b.costFindings.length;
  const subject = n ? `${n} things cost ${businessName} ${formatWhole(b.weeklyCostCents)} a week` : `Nothing leaking at ${businessName} this week`;
  const rows = b.costFindings.map((f) => `<tr><td style="padding:12px 0;border-bottom:1px solid ${color.border};font:16px/1.5 ${font.sans};color:${color.ink}">${esc(f.title)}</td><td style="padding:12px 0 12px 16px;border-bottom:1px solid ${color.border};text-align:right;white-space:nowrap;font:600 16px/1.5 ${font.sans};color:${color.loss}">&minus;${formatWhole(f.impactCents)} a week</td></tr>`).join("");
  const html = `<!doctype html><html><body style="margin:0;background:${color.linen};padding:24px"><table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:${color.surface};border:1px solid ${color.border};border-radius:${radius};padding:24px"><tr><td>
<p style="margin:0 0 8px;font:13px ${font.sans};color:${color.muted}">${esc(businessName)}, weekly brief</p>
<p style="margin:0 0 16px;font:500 40px/1.1 ${font.serif};color:${color.ink}">${formatWhole(b.weeklyCostCents)} a week</p>
<table role="presentation" width="100%" style="border-collapse:collapse">${rows}</table>
<p style="margin:24px 0 0;font:16px ${font.sans}"><a href="${esc(appUrl.replace(/\/$/, "") + "/leaks")}" style="color:${color.forest}">Open the full list in Mise</a></p>
<p style="margin:24px 0 0;font:13px ${font.sans};color:${color.muted}">You get this because you own a Mise account. Turn the weekly email off in Mise, or reply to this email to stop it.</p>
</td></tr></table></body></html>`;
  const text = [`${businessName}: ${formatWhole(b.weeklyCostCents)} a week`, ...b.costFindings.map((f) => `- ${f.title} (${formatWhole(f.impactCents)} a week)`), "", `Open your brief: ${appUrl}`, "", "Reply to this email to stop the weekly brief."].join("\n");
  return { subject, html, text };
}
