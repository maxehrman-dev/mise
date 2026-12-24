import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/ui/BrandMark";

export const metadata: Metadata = { title: "Privacy" };

// Describes what this build actually does with data. Needs review by a lawyer before real customers use Mise.
export default function Privacy() {
  return (
    <main className="main stack-lg legal">
      <Link href="/" className="brand"><BrandMark />Mise</Link>
      <header className="page-head"><h1>Privacy</h1><p className="lede">What Mise collects, why, and what it never does.</p><p className="small muted">Last updated December 3, 2026</p></header>
      <section className="stack">
        <h2>What Mise reads</h2>
        <p>With your permission, Mise reads your Square orders, menu items, customers and staff hours, and the supplier invoices you upload. It uses them only to calculate the findings in your brief.</p>
        <h2>What Mise never does</h2>
        <p>Mise never changes anything in Square. It never texts a customer without your approval, and only texts customers who agreed to receive texts. Your data is never used to train AI models.</p>
        <h2>AI explanations</h2>
        <p>To write a short explanation of a finding, Mise sends the finding&apos;s calculated numbers to Anthropic&apos;s API. It does not send customer names, phone numbers or raw sales rows.</p>
        <h2>Where data lives</h2>
        <p>Data is stored in a database where each business can only read its own rows. Square access tokens are encrypted. You can disconnect Square at any time from Connections.</p>
        <h2>Companies that handle your data for Mise</h2>
        <p>Vercel runs the app. Supabase stores the database. Anthropic writes the short explanations, from calculated numbers only. Twilio sends win-back texts you approve. Resend sends email. Square is where your sales come from. None of them may use your data for anything but running Mise.</p>
        <h2>Deleting your data</h2>
        <p>Disconnecting Square stops new reads. To delete everything Mise holds about your business, reply to any email from Mise or write from the address on your account; we delete it within 30 days and confirm when it is done.</p>
        <h2>Early access list</h2>
        <p>If you join the early access list, Mise keeps your email and, if you tell us, which point of sale you use. We use them only to write to you when your spot opens. Reply to that email to be taken off the list, and we delete your details.</p>
        <h2>Cookies</h2>
        <p>Mise uses cookies only to make the app work: to keep you signed in and to remember which business you are viewing. The sandbox adds two that remember the changes you make there, for up to 7 days. None are used for advertising or tracking.</p>
        <h2>Questions</h2>
        <p>Reply to any email from Mise, and a person will answer.</p>
      </section>
    </main>
  );
}
