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
| `--slate` | #2E3B46 | brand surfaces: the hero number panel on mobile |
| `--ink` | #1E2830 | all text |
| `--muted` | #5B6872 | secondary text |
| `--border` | #E1DBCF | hairlines |
| `--forest` | #1F4A33 | primary button, logo mark, active nav. The only accent |
| `--forest-tint` | #E4ECE3 | selected nav background, icon backgrounds |
| `--gain` | #2B7A50 | money recovered, always with a + sign |
| `--loss` | #B5462C | money lost, always with a − sign |
| `--loss-on-slate` | #F2A38F | money lost on the slate panel |

- At most 3 forest elements per screen: logo mark, the one primary button, the active nav item. Links inside content are ink with an underline.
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
| Navigation | Desktop: left sidebar. Mobile: bottom tab bar with three labeled tabs: Brief, Money, Connections. A finding opens as its own screen with a back link to the brief. Active tab: forest-tint background, forest text, 600 weight. |
| States (screens) | Loading: skeleton in the final layout's shape, with a line saying what is loading. Empty: what goes here, why it is empty, the action that fills it. Error: what happened, what to do next, a retry. Stale: a banner naming the source and how old the data is. |

## Motion

State changes only, 150ms ease-out (`--motion`), zero under reduced motion. No entrance animations, no hover animations on content, no bounce.

## Copy

- Calm and plain, like a good operations manager. Specific verbs and objects from the café's world.
- Every number has a unit and a period.
- No em dashes, emoji, eyebrow text, filler badges or "It's not X. It's Y."
- Banned: unlock, supercharge, seamless, revolutionize, AI-powered, "coming soon", lorem ipsum, invented stats or testimonials. <!-- anti-vibe-ignore: lists banned words -->
- The AI explains; it is never the subject of the copy. No sparkle icons.
- Errors say what happened and what to do next. Never a raw error, code or SQL.
- Sample data is labeled "Sample data" once, in the shell, not in every card.

## Do not

Purple or blue anything; gradients; glass, blur or glow; shadows; colored left borders; cards inside cards; pill buttons; emoji icons; sparkle icons; default component kits; Inter or Geist; three equal feature cards; bento grids; "coming soon" entry points; native alert or confirm dialogs; fake charts or numbers; a second filled button next to the primary. <!-- anti-vibe-ignore: lists banned patterns -->
