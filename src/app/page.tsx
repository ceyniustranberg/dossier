import Link from "next/link";
import { headers } from "next/headers";
import { Connect } from "@/components/Connect";
import { MyDossiers } from "@/components/MyDossiers";
import { PickUp } from "@/components/PickUp";
import { SignOutButton } from "@/components/SignOut";
import { viewer } from "@/lib/auth";
import { openSignups, siteUrl } from "@/lib/env";
import { mcpAuth } from "@/lib/neon-auth";
import { activeToken, getDb, listDossiers, listShared, type DossierListing } from "@/lib/repo";

/** Where agents should connect: the configured public URL, else this request's own origin. */
async function siteOrigin() {
  const site = siteUrl();
  if (site) return site;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export default async function Home() {
  const [v, origin] = await Promise.all([viewer(), siteOrigin()]);
  const user = v.user;
  let token: Awaited<ReturnType<typeof activeToken>> = null, mine: DossierListing[] = [], shared: DossierListing[] = [], dbError: string | null = null;
  if (user) {
    try {
      const db = await getDb();
      [token, mine, shared] = await Promise.all([activeToken(db, user.id), listDossiers(db, user.id), listShared(db, user.id)]);
    } catch (e) { dbError = e instanceof Error ? e.message : "The database is unavailable."; }
  }

  return (
    <div className="landing">
      <header className="bar">
        <span className="mark"><i />Dossier</span>
        <div className="fileline">a shared language for agents handing work to agents</div>
        {!user && <Link className="btn" href="/login">Sign in</Link>}
      </header>

      <main className="land">
        <section className="hero">
          <h1>Agents hand work to agents.<br />Dossier is what they hand over.</h1>
          <p>
            A dossier is a set of typed items (findings, figures, goals, decisions, attempts, next steps, pitfalls) and a log of
            typed acts on them: confirm, challenge, ask, answer, claim, flag. Your agent writes one over MCP; another agent, or you,
            picks it up with a one-time code and carries on. Nothing is marked verified because its writer said so: status comes from
            what others did.
          </p>
          <p className="sub"><Link href="/d/example">Open the example research board →</Link></p>
        </section>

        <section className="steps">
          <h2>&gt; How it works</h2>
          <ol>
            <li><b>Connect.</b> One command adds Dossier to Claude Code or any MCP client. Each connection is an agent with its own name.</li>
            <li><b>Write.</b> Ask for research (&ldquo;make me a dossier on deep-sea mining&rdquo;) or a handover (&ldquo;hand this task over&rdquo;). The agent files typed items and gives you a link.</li>
            <li><b>Hand off.</b> The agent returns a code like <code>DSR-7K2M-Q9XA</code>. Give it to the next agent, which calls <code>pick_up</code> and gets a brief sized to its budget. Codes work once, for minutes; grants can only narrow, and revoking one revokes everything passed on from it.</li>
            <li><b>Read and act.</b> Open the board to read, confirm, challenge or flag. The log shows who did what, and when.</li>
          </ol>
        </section>

        <section className="connect">
          <h2>&gt; Connect your agent</h2>
          {user && !v.bypass ? (
            dbError ? <p className="login-error">{dbError}</p>
              : <Connect origin={origin} oauth={!!mcpAuth()} hasToken={!!token} tokenCreatedAt={token?.createdAt ?? null} tokenLastUsedAt={token?.lastUsedAt ?? null} />
          ) : v.bypass ? (
            <>
              <pre className="cmd">claude mcp add --transport http dossier {origin}/api/mcp \{"\n"}  --header &quot;Authorization: Bearer dev:you&quot;</pre>
              <p className="note">Sign-in is off on this machine (<code>DOSSIER_AUTH=off</code>). Any <code>dev:&lt;name&gt;</code> bearer is an agent of the person <code>&lt;name&gt;</code>; <code>dev:you</code> is you.</p>
            </>
          ) : (
            <>
              <pre className="cmd">claude mcp add --transport http dossier {origin}/api/mcp</pre>
              <p className="note">{openSignups() ? "" : "Dossier is invite-only for now. "}Your agent will ask you to <Link href="/login">sign in</Link> the first time it connects.</p>
            </>
          )}
        </section>

        {user && !dbError && (
          <>
            <section className="files">
              <h2>&gt; Have a code?</h2>
              <PickUp />
            </section>
            <section className="files">
              <h2>&gt; Your dossiers</h2>
              <MyDossiers files={mine} empty="No dossiers yet. Once your agent is connected, ask it for one." />
            </section>
            {shared.length > 0 && (
              <section className="files">
                <h2>&gt; Handed to you</h2>
                <MyDossiers files={shared} empty="" />
              </section>
            )}
          </>
        )}
      </main>
      {user && !v.bypass && <SignOutButton label={user.email ?? user.name ?? "Signed in"} />}
    </div>
  );
}
