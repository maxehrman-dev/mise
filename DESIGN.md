# Mise design rules

Read before building or changing any screen. `src/design/tokens.css` is the source of every value. The static gate (`npm test`) and the rendered gate (`npm run screenshots`) enforce what can be measured.

## Brand

- **Name:** Mise. **Line:** Everything in its place.
- **Audience:** owner-operators of independent cafés, reading on a phone at close or a laptop on Monday morning.
- **Feel:** a calm, confident operating tool. A well-run kitchen: clean, everything in its place, nothing decorative.
- **Borrowed design language:** Stripe, for forms and trust. What transfers: restraint, dense but calm tables, numbers that are easy to verify, quiet forms with labels above fields. What does not: Stripe's colors, gradients, illustrations or type.

## Color (locked palette: slate, forest, linen)

| Token | Hex | Use |
|---|---|---|
| `--linen` | #F3EEE4 | page background (about 60% of any screen) |
| `--linen-raised` | #F9F6F0 | sidebar, table headers |
| `--surface` | #FFFFFF | cards (about 30%) |
| `--slate` | #2E3B46 | brand surfaces: hero panels, homepage bands, device frames, changed staffing cells |
| `--ink` | #1E2830 | all text |
| `--muted` | #5B6872 | secondary text |
| `--border` | #E1DBCF | hairlines |
| `--forest` | #1F4A33 | primary button, logo mark, active nav. The only accent |
| `--forest-tint` | #E4ECE3 | selected nav background, icon backgrounds |
| `--gain` | #2B7A50 | money recovered, always with a + sign |
| `--loss` | #B5462C | money lost, always with a − sign |
| `--loss-on-slate` | #F2A38F | money lost on the slate panel |

- Logo mark: an even M (mirrored peaks, legs and valley) drawn as a trend line, about 34 by 29, in one forest stroke. The last rise continues well past the right peak into an arrow. The M (what happened) is solid and the arrow (the forecast) is the same color at 55% opacity, the way a chart draws a projection, so the mark says "forecast", not "guaranteed growth". A range fan around the arrow was tried and dropped: at logo sizes it reads as a smudge. No tile in the app; the favicon puts it in linen on a forest tile.
- At most 3 forest elements per screen: logo mark, the one primary button, the active nav item. Links inside content are ink with an underline.
- On slate panels the primary button is linen with slate text (`btn-light`), so it still reads as the one primary.
- Gain and loss never rely on color alone: they always carry a sign and a word ("lost", "recovered").
- No dark mode. One designed light theme; `color-scheme: light`.

## Type

- **Newsreader** for page titles and big numbers. **IBM Plex Sans** for everything else. Self-hosted. No third family.
- Five sizes only: 13 (captions, table headers), 16 (body, never smaller), 20 (section headings), 32 (page titles, finding amounts), 56 (the one number on the brief).
- Weights: 400 body, 600 for emphasis and labels.
- `font-variant-numeric: tabular-nums` on every number.
- Sentence case for headings and buttons. Left aligned. Prose capped at 65 characters a line. `text-wrap: balance` on headings.

## Space and shape

- 8px scale: 4 (tight inline only), 8, 16, 24, 32, 48, 64. Inside a group is 2x to 3x tighter than between groups.
- Mobile side margins 16px. Desktop content max 72rem, centered.
- One radius, 8px. No nested cards, so no nested radii.
- Hairline borders (`1px solid var(--border)`) separate things. No shadows anywhere.

## Components

| Component | Rule |
|---|---|
| Primary button | Forest fill, linen text, 44px tall, 24px horizontal padding, verb plus object ("Approve fix"). One per screen. |
| Secondary button | Hairline border, ink text, same size. |
| Text button | Ink, underline on hover. For tertiary actions. |
| Focus | `:focus-visible` 2px forest outline with 2px offset on every interactive element. Never removed. |
| States | Every control has default, hover (only on hover-capable devices), pressed, disabled, focus and, for async actions, pending with the label kept ("Approving..."). |
| Money | One `Money` component: sign, unit and period always present ("$1,240 lost, last 7 days"). |
| Tables | Hairline rows, numbers right-aligned, labels muted and values strong. Header row on `--linen-raised`. |
| Charts | Recharts restyled: one series in forest, comparison in muted, 2px lines, bars up to 24px with 4px rounded data ends, hairline grid, a legend for two series, direct labels on the key value, a table of every value under the chart. No dual axes. |
| Navigation | Desktop: left sidebar. Mobile: bottom tab bar with five tabs, each a drawn line icon over a label: Week, Supplies, Leaks, Money, Connections. A finding opens as its own screen with a back link to Leaks. Active tab: forest icon and text, 600 weight (forest-tint background on desktop). |
| Large title | Every app screen opens with a Newsreader title and a one-line lede, with its Excel download (secondary button) on the right. |
| Grouped list | Apple-style inset group: one white surface, hairlines between rows, a 13px muted label above. Used for settings-like lists: learned factors, stats, plans. |
| Range bar | Weather-app day row. Track on linen, the range in slate, a dot for the best estimate, all days on one shared scale. An outlined bar means something new that day. |
| Ring | Progress toward a threshold (days of evidence, history needed, days inside the range). Ink on a border-tone track; muted when checked with no effect; dashed when there is no data source. |
| Hours table | Bars for the expected range and estimate per hour above a real table of orders, usual staff and needed staff. Changed hours are slate cells with linen text. |
| Public site | Five pages sharing one sticky linen bar: brand, page links (a tab row under the bar below 1000px, current page underlined), a small sandbox or sign-in link and a secondary "Get early access" button that jumps to the page's form. Home: eyebrow, headline, one-sentence lede, the early access form (the page's only primary button), a sandbox line, real captures in a slate frame, and four linked cards. How it works: six numbered steps beside captures, then the slate evidence band. What it connects to: the data map. Plans: three tier cards, no prices. Questions: disclosure rows. Each topic page ends with the form and a secondary button. |
| Supplies | Three grouped lists: "Needs you this week" (a status dot and one full sentence each), "Deliveries this week" (Received and Did not come only on deliveries due today or late), and "On hand" (the estimate, when it was counted, a one-line note and an inline Count). Filled loss dot means short, ringed means order soon, filled gain dot means fine. |
| States (screens) | Loading: skeleton in the final layout's shape, with a line saying what is loading. Empty: what goes here, why it is empty, the action that fills it. Error: what happened, what to do next, a retry. Stale: a banner naming the source and how old the data is. |

## Motion

State changes only, 150ms ease-out (`--motion`), zero under reduced motion. No entrance animations, no hover animations on content, no bounce.

## Copy

- Calm and plain, like a good operations manager. Specific verbs and objects from the owner's world: orders, shifts, deliveries, counts.
- Every number has a unit and a period.
- No em dashes, emoji, eyebrow text, filler badges or "It's not X. It's Y."
- Banned: unlock, supercharge, seamless, revolutionize, AI-powered, "coming soon", lorem ipsum, invented stats or testimonials. <!-- anti-vibe-ignore: lists banned words -->
- The AI explains; it is never the subject of the copy. No sparkle icons.
- Errors say what happened and what to do next. Never a raw error, code or SQL.
- Sample data is labeled "Sample data" once, in the shell, not in every card.

## Do not

Purple or blue anything; gradients; glass, blur or glow; shadows; colored left borders; cards inside cards; pill buttons; emoji icons; sparkle icons; default component kits; Inter or Geist; three equal feature cards; bento grids; "coming soon" entry points; native alert or confirm dialogs; fake charts or numbers; a second filled button next to the primary. <!-- anti-vibe-ignore: lists banned patterns -->
