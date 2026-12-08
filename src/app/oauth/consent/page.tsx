import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import { Consent } from "./Consent";

export const metadata: Metadata = { title: "Connect an agent · Dossier", robots: { index: false } };

/**
 * Neon Auth sends the person here after sign-in when an MCP client asks for access. Accepting
 * creates a connection: the agent acts as itself (agent:<connection>), never as the person, and
 * sees only the dossiers its person owns or was handed.
 */
export default async function ConsentPage({ searchParams }: PageProps<"/oauth/consent">) {
  const q = await searchParams;
  const s = await verifySession();
  const query = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : v ? [[k, v]] : [])));
  if (!s.user) redirect(`/login?${query}`);
  const clientId = typeof q.client_id === "string" ? q.client_id : "";
  const scope = typeof q.scope === "string" ? q.scope : "";
  return (
    <main className="login">
      <div className="login-card">
        <h1>Connect an agent</h1>
        <Consent clientId={clientId} scope={scope} who={s.user.email || s.user.name || "you"} />
      </div>
    </main>
  );
}
