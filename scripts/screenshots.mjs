// Rendered anti-vibe gate. Screenshots every screen at 1440 and 390 px and
// measures what a static check cannot see. Usage:
//   BASE_URL=http://127.0.0.1:3100 node scripts/screenshots.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const PAGES = (process.env.PAGES ?? "/,/how-it-works,/connects,/plans,/questions,/week,/supplies,/leaks,/money,/connections,/onboarding,/login,/does-not-exist").split(",");
{
  // Add every finding page linked from the brief.
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(BASE + "/leaks", { waitUntil: "networkidle" });
  const links = await p.$$eval("a.leak", (as) => as.map((a) => new URL(a.href).pathname));
  await b.close();
  PAGES.splice(3, 0, ...[...new Set(links)]);
}
// The second sample business: the card shop's own screens and its findings.
const CARD_PAGES = (process.env.CARD_PAGES ?? "/week,/drops,/inventory,/leaks,/money,/onboarding").split(",").filter(Boolean);
const VIEWPORTS = [{ name: "desktop", width: 1280, height: 900 }, { name: "mobile", width: 390, height: 844 }];
const BANNED = /—|\b(unlock\w*|supercharg\w*|seamless\w*|revolutioni[sz]\w*|ai-powered|lorem|ipsum|coming soon)\b/i;
const FAMILIES = ["Newsreader", "IBM Plex Sans"];

mkdirSync("screenshots", { recursive: true });
const browser = await chromium.launch();
const failures = [];

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
  const runs = [{ biz: "", pages: PAGES }, { biz: "cards-", pages: CARD_PAGES }];
  for (const run of runs) {
  if (run.biz) {
    const p = await ctx.newPage();
    await p.goto(BASE + "/week", { waitUntil: "networkidle" });
    await p.getByRole("button", { name: /Switch to Dugout/ }).first().click();
    await p.locator(".sidebar-foot > .strong, .mobile-brand > .strong").filter({ hasText: "Dugout" }).filter({ visible: true }).first().waitFor({ timeout: 30000 });
    await p.goto(BASE + "/leaks", { waitUntil: "networkidle" });
    const links = await p.$$eval("a.leak", (as) => as.map((a) => new URL(a.href).pathname));
    run.pages.push(...new Set(links));
    await p.close();
  }
  for (const path of run.pages) {
    const page = await ctx.newPage();
    const errors = [];
    const fontHosts = [];
    page.on("console", (m) => { if (m.type() === "error" && !(path === "/does-not-exist" && /404/.test(m.text()))) errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => { if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) fontHosts.push(r.url()); });
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const slug = run.biz + (path.replace(/\W+/g, "-").replace(/^-|-$/g, "") || "brief");
    await page.screenshot({ path: `screenshots/${slug}-${vp.name}.png`, fullPage: true });

    const r = await page.evaluate(({ BANNED_SRC, FAMILIES, mobile }) => {
      const banned = new RegExp(BANNED_SRC, "i");
      const out = { issues: [] };
      const visible = (el) => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.visibility !== "hidden" && s.display !== "none" && b.width > 0 && b.height > 0; };
      const h1 = [...document.querySelectorAll("h1")].filter(visible);
      if (h1.length !== 1) out.issues.push(`expected exactly one h1, found ${h1.length}`);
      const primaries = [...document.querySelectorAll(".btn-primary")].filter(visible);
      if (primaries.length > 1) out.issues.push(`${primaries.length} primary buttons visible`);
      if (document.documentElement.scrollWidth > window.innerWidth + 1) out.issues.push(`horizontal overflow ${document.documentElement.scrollWidth}px`);
      if (!document.title || document.title === "Mise" && location.pathname !== "/") out.issues.push(`generic title "${document.title}"`);
      const text = document.body.innerText;
      const m = text.match(banned);
      if (m) out.issues.push(`banned copy "${m[0]}"`);

      const parse = (c) => { const v = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
      const lum = ({ r, g, b }) => [r, g, b].map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0.5) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
      let accent = 0;
      const forest = "rgb(31, 74, 51)";
      for (const el of document.querySelectorAll("body *")) {
        if (!visible(el)) continue;
        const s = getComputedStyle(el);
        if (s.boxShadow && s.boxShadow !== "none") out.issues.push(`shadow on <${el.tagName.toLowerCase()} class="${el.className}">`);
        if (s.backgroundColor === forest || (s.color === forest && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))) {
          if (!el.closest(".brand-mark") || el.classList.contains("brand-mark")) accent++;
        }
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!own) continue;
        const fam = s.fontFamily;
        if (!FAMILIES.some((f) => fam.includes(f))) out.issues.push(`font "${fam}" on "${el.textContent.trim().slice(0, 30)}"`);
        const fg = parse(s.color);
        const L1 = lum(fg), L2 = lum(bgOf(el));
        const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        const disabled = el.closest("[disabled],[aria-disabled='true']");
        if (ratio < 4.5 && !disabled) out.issues.push(`contrast ${ratio.toFixed(2)} on "${el.textContent.trim().slice(0, 30)}"`);
        if (parseFloat(s.fontSize) < 13) out.issues.push(`text ${s.fontSize} on "${el.textContent.trim().slice(0, 30)}"`);
      }
      if (accent > 3) out.issues.push(`${accent} forest accent elements (max 3)`);
      const body = parseFloat(getComputedStyle(document.body).fontSize);
      if (body < 16) out.issues.push(`body text ${body}px`);
      if (mobile) {
        for (const el of document.querySelectorAll("a, button, input, select")) {
          if (!visible(el) || el.closest("p, li .small, td") && el.tagName === "A") continue;
          // A radio or checkbox inside a card label is hit through the label.
          const b = (el.type === "radio" || el.type === "checkbox") && el.closest("label") ? el.closest("label").getBoundingClientRect() : el.getBoundingClientRect();
          if (el.type !== "checkbox" && el.type !== "file" && b.height < 43.5) out.issues.push(`tap target ${Math.round(b.height)}px: ${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute("aria-label") || el.id).trim().slice(0, 30)}"`);
        }
      }
      return out;
    }, { BANNED_SRC: BANNED.source, FAMILIES, mobile: vp.name === "mobile" });

    const issues = [...new Set(r.issues)];
    if (errors.length) issues.push(`console errors: ${errors.slice(0, 3).join(" | ")}`);
    if (fontHosts.length) issues.push("requests to Google font servers");
    console.log(`${issues.length ? "FAIL" : "PASS"}  ${vp.name.padEnd(7)} ${run.biz}${path}`);
    for (const i of issues) console.log(`        ${i}`);
    if (issues.length) failures.push(path);
    await page.close();
  }
  }
  await ctx.close();
}
await browser.close();
process.exit(failures.length ? 1 : 0);
