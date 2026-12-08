import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { openSignups } from "@/lib/env";
import { verifySession } from "@/lib/auth";
import { LoginForm, type Provider } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in · Dossier" };

/** Which ways in to offer. They must also be switched on for the branch in the Neon console. */
function providers(): Provider[] {
  const raw = (process.env.DOSSIER_SIGNIN_PROVIDERS || "github,google,email").split(",").map((p) => p.trim());
  return raw.filter((p): p is Provider => p === "github" || p === "google" || p === "email");
}

/**
 * Also the login page of the OAuth flow: an MCP client sends the person here with a signed query
 * (client_id, scope, sig, ...). The form keeps it, and Neon Auth carries on to the consent page.
 */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const q = await searchParams;
  const oauth = typeof q.client_id === "string" && typeof q.sig === "string";
  const s = await verifySession();
  if (s.user && !oauth) redirect("/");

  if (s.mode === "off")
    return (
      <main className="login">
        <div className="login-card">
          <h1>Dossier</h1>
          <p className="login-sub">Sign-in is switched off on this machine, so you are the local dev user. <Link href="/">Go to your dossiers</Link>.</p>
        </div>
      </main>
    );

  return (
    <main className="login">
      <div className="login-card">
        <h1>Dossier</h1>
        <p className="login-sub">
          {oauth
            ? "An agent wants to connect to your dossiers. Sign in first; you will see what it asks for before anything is shared."
            : openSignups()
              ? "Sign in to connect your agents and read what they hand over."
              : "Dossier is invite-only for now. Sign in with an address on the list."}
        </p>
        <LoginForm providers={providers()} />
        {s.mode === "misconfigured" && <p className="login-error" role="alert">Sign-in is not configured on this server.</p>}
      </div>
    </main>
  );
}
