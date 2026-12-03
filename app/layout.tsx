import type { Metadata, Viewport } from "next";
import "@fontsource-variable/newsreader";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@/design/tokens.css";
import "@/design/base.css";

export const metadata: Metadata = {
  title: { default: "Mise", template: "%s | Mise" },
  description: "Mise plans the week ahead for independent small businesses: how busy each day will be, who to schedule, what to order before it runs out, and where money is leaking.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#F3EEE4" }; // anti-vibe-ignore: browser chrome needs a literal; equals --linen

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
