// Captures the real product screens used on the public homepage (public/landing).
// Run against a local demo server: PORT=3100 bash scripts/demo-reset.sh && node scripts/landing-shots.mjs
// The homepage shows only these captures. No mockups, no invented numbers.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const browser = await chromium.launch();

async function shot(path, file, { width, height, selector, content = false, mobile = false }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  if (selector) await page.locator(selector).first().screenshot({ path: `public/landing/${file}`, animations: "disabled" });
  else if (content) {
    const box = await page.locator(".main").boundingBox();
    const top = (await page.locator(".main h1").first().boundingBox()).y - 20;
    await page.screenshot({ path: `public/landing/${file}`, animations: "disabled", clip: { x: box.x, y: top, width: box.width, height: height - top } });
  } else await page.screenshot({ path: `public/landing/${file}`, animations: "disabled" });
  await page.close();
  console.log("saved", file);
}

await shot("/week", "week-desktop.png", { width: 1280, height: 800 });
await shot("/week", "week-phone.png", { width: 390, height: 844, mobile: true });
await shot("/week", "learned.png", { width: 1280, height: 800, selector: ".learned" });
// The "How it works" steps on the homepage, one capture per step.
await shot("/connections", "step-connect.png", { width: 1100, height: 760, content: true });
await shot("/week", "step-week.png", { width: 1280, height: 800, selector: ".week" });
{
  const page = await browser.newPage();
  await page.goto(BASE + "/leaks", { waitUntil: "networkidle" });
  const links = await page.$$eval("a.leak", (as) => as.map((a) => ({ href: new URL(a.href).pathname, text: a.textContent ?? "" })));
  await page.close();
  const waste = links.find((l) => /croissant/i.test(l.text)) ?? links[0];
  await shot(waste.href, "step-fix.png", { width: 1160, height: 860, content: true });
  await shot(waste.href, "step-fix-phone.png", { width: 390, height: 760, mobile: true });
}
await shot("/money", "step-money.png", { width: 1100, height: 760, content: true });
await shot("/supplies", "step-supplies.png", { width: 1100, height: 820, content: true });
await shot("/week", "accuracy.png", { width: 1280, height: 800, selector: ".accuracy" });
// Phone versions, so each step is readable on a phone.
const phone = { width: 390, height: 760, mobile: true };
await shot("/connections", "step-connect-phone.png", phone);
await shot("/week", "learned-phone.png", { ...phone, selector: ".learned .stack-tight" });
await shot("/week", "step-week-phone.png", { ...phone, selector: ".days" });
await shot("/money", "step-money-phone.png", phone);
await shot("/supplies", "step-supplies-phone.png", phone);
await browser.close();
