import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { env } from "@/env";
import { getSession, safeNext } from "@/auth/session";
import { BrandMark } from "@/ui/BrandMark";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getSession()) redirect(safeNext(next));
  const e = env();
  return (
    <main className="main stack-lg login">
      <span className="brand"><BrandMark />Mise</span>
      <header className="page-head">
        <h1>Sign in to Mise</h1>
        <p className="lede">We email you a 6-digit code. No password to remember.</p>
      </header>
      <SignInForm url={e.NEXT_PUBLIC_SUPABASE_URL ?? ""} anonKey={e.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""} next={safeNext(next)} />
      <p className="small muted foot-links"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></p>
    </main>
  );
}
