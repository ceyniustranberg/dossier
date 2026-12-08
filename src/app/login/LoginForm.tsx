"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { mayEmail } from "./actions";

export type Provider = "github" | "google" | "email";

/** Where to go once signed in. During an OAuth sign-in Neon Auth answers with the next step. */
function next(data: unknown) {
  const d = (data ?? {}) as { url?: string; redirect_uri?: string };
  const to = d.redirect_uri || d.url;
  window.location.assign(to && (/^https?:\/\//.test(to) || to.startsWith("/")) ? to : "/");
}

export function LoginForm({ providers }: { providers: Provider[] }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function social(provider: "github" | "google") {
    setBusy(true);
    setMsg(null);
    // Keep the OAuth query, if any, so the flow resumes here after the provider sends the person back.
    const back = window.location.search ? `/login${window.location.search}` : "/";
    const { error } = await authClient.signIn.social({ provider, callbackURL: back });
    if (error) {
      setBusy(false);
      setMsg({ ok: false, text: error.message || "Could not start sign-in." });
    }
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    const address = email.trim();
    if (!address.includes("@")) return setMsg({ ok: false, text: "Enter an email address." });
    setBusy(true);
    setMsg(null);
    if (!(await mayEmail(address))) {
      setBusy(false);
      return setMsg({ ok: false, text: "That address is not on the list for this Dossier." });
    }
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email: address, type: "sign-in" });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message || "Could not send the code." });
    setSent(true);
    setMsg({ ok: true, text: `We sent a code to ${address}.` });
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { data, error } = await authClient.signIn.emailOtp({ email: email.trim(), otp: code.trim() });
    if (error) {
      setBusy(false);
      return setMsg({ ok: false, text: error.message || "That code did not work." });
    }
    next(data);
  }

  return (
    <div className="login-form">
      {providers.includes("github") && (
        <button type="button" disabled={busy} onClick={() => social("github")}>Continue with GitHub</button>
      )}
      {providers.includes("google") && (
        <button type="button" disabled={busy} onClick={() => social("google")}>Continue with Google</button>
      )}
      {providers.includes("email") && (
        !sent ? (
          <form onSubmit={sendCode} className="login-form">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" required placeholder="you@example.com"
              value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
            <button type="submit" disabled={busy}>{busy ? "Sending…" : "Email me a code"}</button>
          </form>
        ) : (
          <form onSubmit={verify} className="login-form">
            <label htmlFor="code">Code</label>
            <input id="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus
              value={code} onChange={(e) => setCode(e.target.value)} disabled={busy} />
            <button type="submit" disabled={busy}>{busy ? "Checking…" : "Sign in"}</button>
          </form>
        )
      )}
      {msg && <p className={msg.ok ? "login-note" : "login-error"} role="status">{msg.text}</p>}
    </div>
  );
}
