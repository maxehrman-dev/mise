// Captures the real product screens used on the public homepage (public/landing).
// Run against a local demo server: PORT=3100 bash scripts/demo-reset.sh && node scripts/landing-shots.mjs
// The homepage shows only these captures. No mockups, no invented numbers.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const browser = await chromium.launch();

async function shot(path, file, { width, height, selector, mobile = false }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  if (selector) await page.locator(selector).first().screenshot({ path: `public/landing/${file}`, animations: "disabled" });
  else await page.screenshot({ path: `public/landing/${file}`, animations: "disabled" });
  await page.close();
  console.log("saved", file);
}

await shot("/week", "week-desktop.png", { width: 1280, height: 800 });
await shot("/week", "week-phone.png", { width: 390, height: 844, mobile: true });
await shot("/week", "learned.png", { width: 1280, height: 800, selector: ".learned" });
await shot("/leaks", "leaks-desktop.png", { width: 1280, height: 800 });
await shot("/leaks", "leaks-phone.png", { width: 390, height: 844, mobile: true });
await browser.close();
