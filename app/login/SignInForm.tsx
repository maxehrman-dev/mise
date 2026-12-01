"use client";
import { useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

export function SignInForm({ url, anonKey, next }: { url: string; anonKey: string; next: string }) {
  const supabase = useMemo(() => (url && anonKey ? createBrowserClient(url, anonKey) : null), [url, anonKey]);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!supabase) return <p className="muted">Sign-in is not set up on this server yet.</p>;

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError("Enter the email address you use for Mise."); return; }
    setPending(true);
    const { error: err } = await supabase!.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
    setPending(false);
    // Same message whether or not the account exists, so emails cannot be discovered here.
    if (err && err.status === 429) { setError("Too many codes requested. Wait a minute and try again."); return; }
    setSent(true);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(code.trim())) { setError("The code is 6 digits."); return; }
    setPending(true);
    const { error: err } = await supabase!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setPending(false);
    if (err) { setError("That code did not work. Check the newest email from Mise, or send a new code."); return; }
    window.location.assign(next);
  }

  return !sent ? (
    <form className="stack" onSubmit={sendCode} noValidate>
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {error ? <span className="field-error" role="alert">{error}</span> : null}
      </div>
      <div className="row"><button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "Sending code..." : "Email me a code"}</button></div>
    </form>
  ) : (
    <form className="stack" onSubmit={verify} noValidate>
      <p>If {email.trim()} has a Mise account, a code is on its way. It works for 10 minutes.</p>
      <div className="field">
        <label htmlFor="code">6-digit code</label>
        <input id="code" className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
        {error ? <span className="field-error" role="alert">{error}</span> : null}
      </div>
      <div className="row">
        <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "Checking code..." : "Sign in"}</button>
        <button className="btn btn-text" type="button" onClick={() => { setSent(false); setCode(""); setError(null); }}>Use a different email</button>
      </div>
    </form>
  );
}
