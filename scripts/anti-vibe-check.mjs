// Anti-vibe check: static gate against the "looks AI-generated" tells listed in
// the Mise design rules. Runs inside `npm test` (tests/anti-vibe.test.ts) and on
// its own via `npm run check:vibe`. Every rule names the design rule it enforces.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// Files that are allowed to hold raw color values: the token sources.
const TOKEN_FILES = new Set(["src/design/tokens.css", "src/design/tokens.ts"]);
const SCAN_DIRS = ["src", "app", "docs"];
const SCAN_ROOT_FILES = ["README.md", "PLAN.md", "DECISIONS.md", "DESIGN.md"];
const CODE_EXT = new Set([".ts", ".tsx", ".css", ".mjs", ".js"]);
const TEXT_EXT = new Set([".md", ...CODE_EXT]);
const IGNORE_DIRS = new Set(["node_modules", ".next", "raw-sources"]);

function walk(dir, out = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return out; }
  for (const name of entries) {
    if (IGNORE_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (TEXT_EXT.has(extname(name))) out.push(full);
  }
  return out;
}

export function listFiles() {
  const files = SCAN_DIRS.flatMap((d) => walk(join(ROOT, d)));
  for (const f of SCAN_ROOT_FILES) {
    try { statSync(join(ROOT, f)); files.push(join(ROOT, f)); } catch { /* not written yet */ }
  }
  return files;
}

const BANNED_WORDS = /\b(unlock(?:s|ed|ing)?|supercharg\w*|seamless(?:ly)?|revolutioni[sz]\w*|ai-powered|powered by ai|lorem|ipsum|acme)\b/i;
const EM_DASH = /\u2014|&mdash;|\\u2014/;
const EMOJI = /\p{Extended_Pictographic}/u;

// Rules: [id, applies(fileRel, ext), test(line) -> message | null]
const RULES = [
  ["em-dash", () => true, (l) => (EM_DASH.test(l) ? "Em dash. Use a period, comma, colon or parentheses." : null)],
  ["banned-word", () => true, (l) => {
    const m = l.match(BANNED_WORDS);
    return m ? `Banned word "${m[0]}".` : null;
  }],
  ["emoji", () => true, (l) => (EMOJI.test(l.replace(/[\u00A9\u00AE\u2122]/g, "")) ? "Emoji. Use words or a drawn icon." : null)],
  ["sparkle-icon", (f, e) => CODE_EXT.has(e), (l) => (/sparkle/i.test(l) ? "Sparkle icon for AI." : null)],
  ["raw-color", (f, e) => CODE_EXT.has(e) && !TOKEN_FILES.has(f) && !f.startsWith("tests/"), (l) => {
    if (/#[0-9a-fA-F]{3,8}\b(?![\w-])/.test(l) && !/^\s*\/\//.test(l) && /['"`(:\s]#[0-9a-fA-F]{3,8}\b/.test(l)) return "Raw hex color outside tokens.";
    if (/\b(rgba?|hsla?|oklch|oklab)\(/.test(l)) return "Raw color function outside tokens.";
    return null;
  }],
  ["gradient", (f, e) => CODE_EXT.has(e), (l) => (/(linear|radial|conic)-gradient/.test(l) ? "Gradient." : null)],
  ["shadow", (f, e) => CODE_EXT.has(e), (l) => (/box-shadow|text-shadow|drop-shadow|boxShadow|textShadow/.test(l) && !/none/.test(l) ? "Shadow. Use a hairline border." : null)],
  ["glass", (f, e) => CODE_EXT.has(e), (l) => (/backdrop-filter|backdropFilter|filter:\s*blur|blur\(/.test(l) ? "Blur or glass effect." : null)],
  ["keyframes", (f, e) => CODE_EXT.has(e), (l) => (/@keyframes|\banimation(-name)?\s*:/.test(l) ? "Decorative animation. Motion is for state changes only." : null)],
  ["transition", (f, e) => e === ".css" && !TOKEN_FILES.has(f), (l) => {
    const m = l.match(/transition\s*:\s*([^;]+)/);
    if (!m || /none/.test(m[1])) return null;
    return /var\(--motion/.test(m[1]) ? null : "Transition must use the --motion token (under 200ms).";
  }],
  ["radius", (f, e) => CODE_EXT.has(e) && !TOKEN_FILES.has(f), (l) => {
    const m = l.match(/(border-radius|borderRadius)\s*:\s*([^;,}]+)/);
    if (!m) return null;
    const v = m[2].trim().replace(/['"]/g, "");
    return /^(var\(--radius(-lg|-pill)?\)|0|0px|\$\{radius)$/.test(v) ? null : `Radius "${v}". Use the radius scale: var(--radius), var(--radius-lg) or var(--radius-pill).`;
  }],
  ["font-size", (f, e) => CODE_EXT.has(e) && !TOKEN_FILES.has(f), (l) => {
    const m = l.match(/(font-size|fontSize)\s*:\s*([^;,}]+)/);
    if (!m) return null;
    return /var\(--text-/.test(m[2]) ? null : "Font size must use a --text-* token (max 5 sizes).";
  }],
  ["spacing", (f, e) => e === ".css" && !TOKEN_FILES.has(f), (l) => {
    const m = l.match(/^\s*(margin|padding|gap|row-gap|column-gap)(-[a-z-]+)?\s*:\s*([^;]+)/);
    if (!m) return null;
    const parts = m[3].trim().split(/\s+/);
    const bad = parts.filter((p) => !/^(0|auto|var\(--space-[\w-]+\)|calc\(.*var\(--space.*\))$/.test(p));
    return bad.length ? `Spacing "${m[3].trim()}" off the 8px scale. Use --space-* tokens.` : null;
  }],
  ["left-border", (f, e) => CODE_EXT.has(e), (l) => (/border-(left|inline-start)\s*:\s*(?!0|none)/.test(l) || /borderLeft\s*:/.test(l) ? "Colored left border on a card or section." : null)],
  ["font-family", (f, e) => CODE_EXT.has(e), (l) => (/\b(Inter|Geist)\b/.test(l) && /font|family/i.test(l) ? "Inter or Geist font." : null)],
  // From the anti-vibe-check skill (behavior, security, launch references).
  ["coming-soon", () => true, (l) => (/coming soon/i.test(l) ? "\"Coming soon\". Remove the entry point instead." : null)],
  ["google-fonts", (f, e) => CODE_EXT.has(e), (l) => (/fonts\.(googleapis|gstatic)\.com|next\/font\/google/.test(l) ? "Google-hosted fonts send visitor IPs to Google. Self-host." : null)],
  ["native-dialog", (f, e) => [".ts", ".tsx"].includes(e), (l) => (/\b(window\.)?(alert|confirm|prompt)\(/.test(l) && !/\/\//.test(l.split(/(alert|confirm|prompt)\(/)[0]) ? "Native alert/confirm. Use a designed inline confirmation." : null)],
  ["raw-html", (f, e) => [".ts", ".tsx"].includes(e), (l) => (/dangerouslySetInnerHTML/.test(l) ? "dangerouslySetInnerHTML. Render text, never HTML strings." : null)],
  ["console-log", (f, e) => (f.startsWith("src/") || f.startsWith("app/")) && CODE_EXT.has(e) && f !== "src/lib/log.ts", (l) => (/console\.(log|debug|info)\(/.test(l) ? "console.log in app code. Use src/lib/log.ts (redacts secrets)." : null)],
  ["vague-button", (f, e) => e === ".tsx", (l) => (/>\s*(Submit|OK|Ok|Continue|Click here|Learn more)\s*</.test(l) ? "Vague button label. Use verb plus object." : null)],
  ["fake-proof", () => true, (l) => (/most popular|trusted by \d|10x faster|99\.9% uptime/i.test(l) ? "Unsupported claim or fake social proof." : null)],
  ["off-palette", (f, e) => CODE_EXT.has(e), (l) => (/\b(purple|indigo|violet|mint|fuchsia)\b|(bg|text|border)-(blue|indigo|purple)-\d{2,3}/i.test(l) ? "Off-palette color name." : null)],
];

export function check() {
  const violations = [];
  for (const full of listFiles()) {
    const rel = relative(ROOT, full).split("\\").join("/");
    const ext = extname(full);
    const lines = readFileSync(full, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (/anti-vibe-ignore/.test(line)) return;
      for (const [id, applies, test] of RULES) {
        if (!applies(rel, ext)) continue;
        const msg = test(line);
        if (msg) violations.push({ rule: id, file: rel, line: i + 1, msg, text: line.trim().slice(0, 120) });
      }
    });
  }
  // Client components must never touch server secrets.
  for (const full of listFiles()) {
    const rel = relative(ROOT, full).split("\\").join("/");
    if (![".ts", ".tsx"].includes(extname(full))) continue;
    const src = readFileSync(full, "utf8");
    if (/^\s*["']use client["']/m.test(src)) {
      const m = src.match(/process\.env\.(?!NEXT_PUBLIC_)\w+|SERVICE_ROLE|ANTHROPIC|SQUARE_APP_SECRET|TWILIO_AUTH|RESEND_API|TOKEN_ENCRYPTION|from ["']@\/(db|ai|messaging|email)\/|from ["']@\/connectors\/(?!invoices\/columns["'])/);
      if (m) violations.push({ rule: "client-secret", file: rel, line: 0, msg: `Client component references server-only code or secret (${m[0]}).`, text: m[0] });
    }
  }
  // Package-level rules: no Tailwind or shadcn defaults.
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const d of Object.keys(deps)) {
    if (/tailwind|shadcn|@radix-ui|lucide|framer-motion/.test(d)) {
      violations.push({ rule: "dependency", file: "package.json", line: 0, msg: `Dependency "${d}" brings a default look.`, text: d });
    }
  }
  return violations;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const v = check();
  for (const x of v) console.log(`${x.file}:${x.line}  [${x.rule}] ${x.msg}\n    ${x.text}`);
  console.log(v.length ? `\n${v.length} anti-vibe violation(s).` : "Anti-vibe check passed.");
  process.exit(v.length ? 1 : 0);
}
