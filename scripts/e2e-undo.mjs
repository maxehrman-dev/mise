// Behavior probes for taking things back, and for the sandbox itself.
// BASE_URL=http://127.0.0.1:3100 node scripts/e2e-undo.mjs   (changes only its own visitor's copy)
// With OTHER_URL set to a second server, also checks that changes follow the visitor there.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const OTHER = process.env.OTHER_URL;
let failed = 0;
const log = (ok, name, detail = "") => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `\n        ${detail}` : ""}`); };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
ctx.setDefaultTimeout(12000);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const total = async () => (await page.goto(BASE + "/leaks"), (await page.locator(".hero-number").first().textContent()).trim());
const has = async (loc) => loc.first().waitFor().then(() => true, () => false);
const gone = async (loc) => loc.first().waitFor({ state: "detached" }).then(() => true, () => false);

// 1. Old links into the one-page site.
for (const [hash, to] of [["#how", "/how-it-works"], ["#plans", "/plans"], ["#faq", "/questions"]]) {
  await page.goto(BASE + "/" + hash);
  await page.waitForURL("**" + to).catch(() => {});
  log(new URL(page.url()).pathname === to, `/${hash} opens ${to}`, page.url());
  await page.goto("about:blank");
}

// 2. Set a leak aside and bring it back.
const before = await total();
const waste = await page.$$eval("a.leak", (as) => as.map((a) => ({ href: new URL(a.href).pathname, text: a.textContent }))).then((l) => l.find((x) => /croissant/i.test(x.text))?.href);
await page.goto(BASE + waste);
log(await page.locator(".fix-steps li").count() >= 3, "a leak lists the steps to fix it");
log(await page.getByRole("button", { name: "Start over" }).count() === 0, "no Start over before anything changed");
await page.getByText("Not something to fix?").click();
await page.getByRole("button", { name: "Not worth changing" }).click();
log(await has(page.getByText("You set this aside")), "setting a leak aside says so");
const aside = await total();
log(aside !== before && await page.locator("#aside-h").count() === 1, "the leak leaves the weekly total and is listed as set aside", `${before} -> ${aside}`);
await page.goto(BASE + waste);
await page.getByRole("button", { name: "Bring it back" }).click();
await has(page.getByText("Not something to fix?"));
log(await total() === before, "bringing it back restores the total");

// 3. Approve, undo, and approve again.
await page.goto(BASE + waste);
await page.getByRole("button", { name: "Approve fix" }).click();
await has(page.getByText("Fix approved"));
await page.getByRole("button", { name: /^Undo/ }).click();
log(await has(page.getByRole("button", { name: "Approve fix" })), "undo brings the Approve button back");
await page.goto(BASE + "/week");
await page.getByRole("button", { name: /Approve \d+ changes|Approve the change/ }).click();
await page.getByRole("button", { name: /^Undo.*staffing/ }).click();
log(await has(page.getByRole("button", { name: /Approve \d+ changes|Approve the change/ })), "staffing approvals can be undone from Week");

// 4. Supplies: undo a delivery, save a contact, and the order email is ready to send.
await page.goto(BASE + "/supplies");
const mail = await page.locator('a[href^="mailto:"]').first().getAttribute("href");
log(/subject=.+&body=.+/.test(mail ?? "") && !/undefined|null/.test(mail ?? ""), "running low comes with an email to the supplier", decodeURIComponent(mail ?? "").slice(0, 220));
await page.getByRole("button", { name: "Received from Two Rivers Roasting" }).click();
await gone(page.getByRole("button", { name: "Received from Two Rivers Roasting" }));
await page.getByRole("button", { name: /^Undo.*Two Rivers.*Nov 30/ }).click();
log(await has(page.getByRole("button", { name: "Received from Two Rivers Roasting" })), "a delivery marked received can be undone");
const row = page.locator(".contact-row", { hasText: "Lakeshore Paper" });
await row.locator("summary").click();
await row.getByLabel("Phone").fill("(312) 555-0199");
await row.getByRole("button", { name: "Save contact" }).click();
log(await has(row.locator(".supply-main", { hasText: "555-0199" })), "a supplier's phone number saves");

// 5. The sample invoice imports, and its new item can be matched.
await page.goto(BASE + "/connections");
await page.getByRole("button", { name: /Try a sample invoice/ }).click();
await page.getByRole("button", { name: "Import invoices" }).click();
log(await has(page.getByText("Imported 2 invoice lines")), "the sample invoice imports in two clicks");
const item = page.locator("li.card", { hasText: "Caramel sauce" });
await has(item);
await item.getByLabel("How you use it").selectOption("not_menu");
await item.getByRole("button", { name: /Save/ }).click();
log(await gone(item), "matching the new item takes it off the list");

// 6. The record of all of it.
await page.goto(BASE + "/activity");
const record = await page.locator("tbody").textContent();
for (const want of ["Set a leak aside", "Brought a leak back", "Approved a fix", "Undid an approval", "Undid a delivery", "Updated a supplier's contact", "Imported an invoice file", "Matched an invoice item"]) log(record.includes(want), `Activity lists: ${want}`);
log(!/undefined|null|NaN|2026-12-2/.test(record), "Activity reads cleanly");

// 7. Another visitor sees none of it; another server sees all of it.
const guest = await (await browser.newContext()).newPage();
await guest.goto(BASE + "/activity");
log(!(await guest.locator("body").textContent()).includes("Set a leak aside"), "another visitor does not see these changes");
if (OTHER) {
  await page.goto(OTHER + "/activity");
  const there = await page.locator("tbody").textContent();
  log(["Set a leak aside", "Undid an approval", "Imported an invoice file", "Matched an invoice item", "Updated a supplier's contact"].every((w) => there.includes(w)), "a second server replays this visitor's changes");
  await page.goto(OTHER + "/supplies");
  log(await page.locator(".contact-row", { hasText: "555-0199" }).count() === 1, "the saved contact is there too");
}

// 8. Start over.
await page.goto(BASE + "/activity");
await page.getByRole("button", { name: "Start over" }).click();
log(await gone(page.getByText("Undid an approval")) && await gone(page.getByRole("button", { name: "Start over" })), "Start over puts the samples back");
log(errors.length === 0, "no script errors along the way", errors.join(" | ").slice(0, 300));
await browser.close();
process.exit(failed ? 1 : 0);
