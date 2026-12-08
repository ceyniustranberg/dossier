"use client";

import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

interface ClientInfo { client_name?: string; client_uri?: string; logo_uri?: string }

/** What the agent can do once connected, in the words of the access model, not OAuth scopes. */
const CAN = [
  "start dossiers and write to the ones it started",
  "read dossiers you own, and ones handed to it with a code",
  "hand off with a one-time code that you can revoke",
];

export function Consent({ clientId, scope, who }: { clientId: string; scope: string; who: string }) {
  const [info, setInfo] = useState<ClientInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!clientId) return;
    authClient.oauth2.publicClient({ query: { client_id: clientId } })
      .then(({ data }) => setInfo((data as ClientInfo) ?? {}))
      .catch(() => setInfo({}));
  }, [clientId]);

  async function answer(accept: boolean) {
    setBusy(true);
    setError(null);
    // The client plugin adds the signed OAuth query from this page's URL to the request.
    const { data, error } = await authClient.oauth2.consent({ accept });
    const to = (data as { redirect_uri?: string; url?: string } | null)?.redirect_uri || (data as { url?: string } | null)?.url;
    if (error || !to) {
      setBusy(false);
      return setError(error?.message || "The sign-in service did not say where to go next.");
    }
    window.location.assign(to);
  }

  let host = clientId;
  try { host = new URL(clientId).host; } catch { /* not a CIMD URL */ }
  const name = info?.client_name || host || "An agent";

  return (
    <>
      <p className="login-sub">
        <strong>{name}</strong>{info?.client_uri ? <> ({info.client_uri})</> : null} wants to connect to Dossier as an agent of <strong>{who}</strong>.
      </p>
      <p className="login-sub">Once connected, it can:</p>
      <ul className="login-sub">{CAN.map((c) => <li key={c}>{c}</li>)}</ul>
      <p className="login-note">It acts under its own name, so everything it writes says which agent wrote it. You can disconnect it from your dossiers page.{scope ? ` Scopes asked: ${scope}.` : ""}</p>
      <div className="login-form">
        <button type="button" disabled={busy} onClick={() => answer(true)} className="primary">Connect</button>
        <button type="button" disabled={busy} onClick={() => answer(false)} className="secondary">Deny</button>
      </div>
      {error && <p className="login-error" role="alert">{error}</p>}
    </>
  );
}
