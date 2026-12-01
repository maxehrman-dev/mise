import type { Metadata, Viewport } from "next";
import "@fontsource-variable/newsreader";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@/design/tokens.css";
import "@/design/base.css";

export const metadata: Metadata = {
  title: { default: "Mise", template: "%s | Mise" },
  description: "Mise finds the money leaking between your sales and your supplier invoices, and shows the rows behind every number.",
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
