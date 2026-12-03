// Single source of the Mise palette for non-CSS contexts (email HTML, tests).
// tokens.css must carry the same values; tests/design-tokens.test.ts enforces it.
// Slate, forest, linen. Forest is the only accent; PAM's accent color is never used here. // anti-vibe-ignore: names a banned color to forbid it
export const color = {
  linen: "#F3EEE4", // page background
  linenRaised: "#F9F6F0", // sidebars, table headers
  surface: "#FFFFFF", // cards
  slate: "#2E3B46", // brand surfaces: dark panels, mobile hero card
  ink: "#1E2830", // all text
  muted: "#4D5963", // secondary text
  border: "#E1DBCF", // hairlines
  forest: "#1F4A33", // primary buttons, logo mark, links, highlights
  forestTint: "#E4ECE3", // selected nav, icon backgrounds
  gain: "#2B7A50", // money recovered
  loss: "#B5462C", // money lost
  lossOnSlate: "#F2A38F", // money lost on the slate panel
} as const;

export type ColorToken = keyof typeof color;

// CSS custom property name for each token.
export const cssVar: Record<ColorToken, string> = {
  linen: "--linen",
  linenRaised: "--linen-raised",
  surface: "--surface",
  slate: "--slate",
  ink: "--ink",
  muted: "--muted",
  border: "--border",
  forest: "--forest",
  forestTint: "--forest-tint",
  gain: "--gain",
  loss: "--loss",
  lossOnSlate: "--loss-on-slate",
};

export const font = {
  serif: "'Newsreader Variable', 'Newsreader', Georgia, serif",
  sans: "'IBM Plex Sans', 'Helvetica Neue', Arial, sans-serif",
} as const;

/** For contexts without CSS variables (email). Must match --radius in tokens.css. */
export const radius = "8px";
