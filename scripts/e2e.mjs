// Behavior probes from the anti-vibe-check skill, run against a live demo build.
// BASE_URL=http://127.0.0.1:3100 node scripts/e2e.mjs   (mutates demo data; reseed after)
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const out = [];
const log = (ok, name, detail = "") => { out.push({ ok, name, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `\n        ${detail}` : ""}`); };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();

await page.goto(BASE + "/leaks");
const links = await page.$$eval("a.leak", (as) => as.map((a) => ({ href: new URL(a.href).pathname, text: a.textContent })));
const staff = links.find((l) => /Tuesdays/.test(l.text ?? ""))?.href;
const lapsed = links.find((l) => /regulars/.test(l.text ?? ""))?.href;
const oat = links.find((l) => /oat milk/i.test(l.text ?? ""))?.href;

// 1. Approve while offline: the owner must see that nothing was saved.
await page.goto(BASE + oat);
await ctx.setOffline(true);
await page.getByRole("button", { name: "Approve fix" }).click();
await page.waitForTimeout(1500);
const offlineMsg = await page.locator("[aria-live] .field-error, [role=alert]").allTextContents();
await ctx.setOffline(false);
log(offlineMsg.join(" ").length > 0, "approving while offline shows a plain error", offlineMsg.join(" ") || "no message: the button just reset");

// 2. Double tap on Approve fix creates one approval.
await page.goto(BASE + staff);
await page.getByRole("button", { name: "Approve fix" }).waitFor();
await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent === "Approve fix"); b.click(); b.click(); });
await page.waitForSelector("text=Fix approved", { timeout: 15000 }).catch(() => {});
await page.goto(BASE + "/money");
const staffRows = await page.locator("tbody tr", { hasText: "Tuesdays" }).count();
log(staffRows === 1, "double tap on Approve fix records exactly one approval", `${staffRows} rows on Money`);

// 3. Win-back: approve, then the Money screen shows it with honest status.
await page.goto(BASE + lapsed);
await page.getByRole("button", { name: /Approve and send/ }).click();
await page.waitForSelector("text=/recorded|scheduled|Win-back sent/", { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);
const notFound = await page.locator("text=This page is not here").count();
const confirmed = await page.locator("text=/recorded|scheduled|Win-back sent/").count();
log(notFound === 0 && confirmed > 0, "win-back approval stays on the finding and confirms what happened", notFound ? "landed on the 404 page" : `${confirmed} confirmations`);
await page.goto(BASE + "/money");
const wb = await page.locator("tbody tr", { hasText: "Win-back texts" }).count();
log(wb >= 2, "Money lists the new win-back next to the earlier one", `${wb} win-back rows`);

// 4. Upload with a quote and a script tag in the supplier name, then the same file again.
await page.goto(BASE + "/connections");
const csv = "invoice_number,invoice_date,sku,description,qty,uom,amount\nT-1,2026-11-20,X-1,Paper cups,2,each,12.00\n";
await page.fill("#supplier", `O'Brien's <script>alert(1)</script> Supply`);
await page.setInputFiles("#invoice-file", { name: "obriens.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
await page.selectOption("#col-quantity", "qty").catch(() => {});
await page.selectOption("#col-lineTotal", "amount").catch(() => {});
await page.getByRole("button", { name: "Import invoices" }).click();
const first = await page.locator("[aria-live=polite] .notice").first().textContent({ timeout: 15000 }).catch(() => "");
log(/Imported 1 invoice line/.test(first ?? ""), "upload with a quote and a script tag imports safely", first ?? "");
const alerted = await page.evaluate(() => document.body.innerHTML.includes("<script>alert(1)</script>"));
log(!alerted, "supplier name is escaped, never run");
await page.getByRole("button", { name: "Import invoices" }).click();
await page.waitForSelector("text=already imported", { timeout: 15000 }).catch(() => {});
const second = await page.locator("[aria-live=polite] .notice").first().textContent().catch(() => "");
log(/already imported/.test(second ?? ""), "the same file twice is blocked", second ?? "");

// 5. Week: approve the staffing changes once (double tap), then the plan form.
await page.goto(BASE + "/week");
const approve = page.getByRole("button", { name: /Approve \d+ changes|Approve the change/ });
await approve.waitFor();
await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => /^Approve (\d+ changes|the change)$/.test(x.textContent ?? "")); b.click(); b.click(); });
await page.waitForSelector("text=/changes? approved|Approved\\. Make the changes/", { timeout: 15000 }).catch(() => {});
await page.goto(BASE + "/money");
const sched = await page.locator("tbody tr", { hasText: /schedule \d+ (person|people) instead of/ }).count();
log(sched === 2, "double tap on Approve changes records each staffing change once", `${sched} staffing rows on Money`);
const schedLink = await page.locator("tbody tr", { hasText: /instead of/ }).first().locator("a").getAttribute("href");
log(schedLink === "/week", "a staffing approval on Money links back to Week, not a missing finding", String(schedLink));

await page.goto(BASE + "/week");
await page.getByText("Add a plan").click();
await page.getByRole("button", { name: "Add plan" }).click();
const planErr = await page.locator(".disclosure [role=alert]").first().textContent({ timeout: 10000 }).catch(() => "");
log(/name/i.test(planErr ?? ""), "adding a plan without a name says what is missing", planErr ?? "");
await page.fill("#plan-title", "Holiday market stall");
await page.fill("#plan-start", "2026-12-12");
await page.getByRole("button", { name: "Add plan" }).click();
await page.waitForSelector("text=Holiday market stall", { timeout: 15000 }).catch(() => {});
const listed = await page.locator(".plan-row", { hasText: "Holiday market stall" }).count();
log(listed === 1, "a new plan appears in Your plans", `${listed} rows`);
await page.locator(".plan-row", { hasText: "Holiday market stall" }).getByRole("button", { name: /Remove/ }).click();
await page.locator(".plan-row", { hasText: "Holiday market stall" }).waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
log(await page.locator(".plan-row", { hasText: "Holiday market stall" }).count() === 0, "removing a plan takes it off the list");

// 6. Day picker: choosing Saturday shows its first-time pop-up.
await page.getByRole("button", { name: /Saturday, December 5/ }).click();
log(await page.locator(".day-detail", { hasText: "Larkspur" }).count() === 1, "selecting a day shows that day and what is new about it");

// 7. Bogus ids and exposed files.
for (const path of ["/findings/000000000000", "/findings/not-an-id"]) {
  await page.goto(BASE + path);
  log(await page.locator("text=This page is not here").count() === 1, `${path} shows the designed not-found page`);
}
for (const [path, want] of [["/.env", 404], ["/.git/config", 404], ["/findings/000000000000/rows.csv", 404]]) {
  const r = await page.request.get(BASE + path);
  log(r.status() === want, `${path} returns ${want}`, `got ${r.status()}`);
}
const html404 = await (await page.request.get(BASE + "/findings/000000000000")).text();
log(!/at [\w.]+ \(|TypeError:|ReferenceError:|syntax error at|relation ".*" does not exist/.test(html404), "error pages show no stack traces or SQL");

// 8. Early access: a bad email is named, a good one joins, the point of sale is one optional tap.
await page.goto(BASE + "/");
const hero = page.locator(".landing-hero");
await hero.getByLabel("Work email").fill("not-an-email");
await hero.getByRole("button", { name: "Get early access" }).click();
await hero.locator("[role=alert]", { hasText: "does not look right" }).waitFor({ timeout: 15000 }).catch(() => {});
log(await hero.locator("[role=alert]", { hasText: "does not look right" }).count() === 1, "early access names a mistyped email");
await hero.getByLabel("Work email").fill(`probe-${Date.now()}@example.com`);
await hero.getByRole("button", { name: "Get early access" }).click();
await hero.locator("text=You are on the list.").waitFor({ timeout: 15000 }).catch(() => {});
log(await hero.locator("text=You are on the list.").count() === 1, "early access confirms the signup in place");
await hero.getByRole("button", { name: "Square" }).click();
await hero.locator("text=Noted: Square").waitFor({ timeout: 15000 }).catch(() => {});
log(await hero.locator("text=Noted: Square").count() === 1, "the point-of-sale answer saves with one tap");

// 9. Supplies: a new count clears the warning; a delivery marked received leaves the to-do.
await page.goto(BASE + "/supplies");
const needs = page.locator("section", { has: page.locator("#attention-h") });
log(await needs.locator("li", { hasText: "Oat milk" }).count() === 1, "oat milk is flagged before the count");
await page.getByRole("button", { name: "Count Oat milk" }).click();
await page.getByLabel("Oat milk on hand, in cartons").fill("40");
await page.getByRole("button", { name: "Save count" }).click();
await needs.locator("li", { hasText: "Oat milk" }).waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
log(await needs.locator("li", { hasText: "Oat milk" }).count() === 0, "counting 40 cartons clears the oat milk warning");
const bad = page.getByRole("button", { name: "Count 12 oz cups" });
await bad.click();
await page.getByLabel("12 oz cups on hand, in sleeves").fill("-3");
await page.getByRole("button", { name: "Save count" }).click();
const countErr = await page.locator(".supply-error [role=alert]").first().textContent({ timeout: 10000 }).catch(() => "");
log(/below zero/.test(countErr ?? ""), "a negative count is refused with a message", countErr ?? "");
await page.getByRole("button", { name: "Cancel" }).click();
await page.getByRole("button", { name: "Received from Two Rivers Roasting" }).click();
await page.getByRole("button", { name: "Received from Two Rivers Roasting" }).waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
log(await page.getByRole("button", { name: "Received from Two Rivers Roasting" }).count() === 0, "marking a delivery received takes it off the to-do");

// 10. Site pages: every page link works, and "Get early access" in the bar lands on a form.
for (const [path, h1] of [["/how-it-works", "How Mise works"], ["/connects", "What Mise connects to"], ["/plans", "Three ways to use Mise"], ["/questions", "Questions"]]) {
  await page.goto(BASE + "/");
  await page.locator(".landing-links").getByRole("link", { name: { "/how-it-works": "How it works", "/connects": "What it connects to", "/plans": "Plans", "/questions": "Questions" }[path], exact: true }).click();
  await page.waitForURL(BASE + path, { timeout: 15000 }).catch(() => {});
  const got = await page.locator("h1").first().textContent().catch(() => "");
  log(got === h1, `${path} opens from the bar with its own heading`, got ?? "");
}
await page.locator(".landing-top").getByRole("link", { name: "Get early access" }).click();
await page.waitForTimeout(800);
const formVisible = await page.locator("#join input[type=email]").isVisible().catch(() => false);
log(formVisible, "Get early access in the bar scrolls to a visible form on topic pages");

await browser.close();
writeFileSync(".mise/audit/e2e.json", JSON.stringify(out, null, 2));
process.exit(out.some((o) => !o.ok) ? 1 : 0);
