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
          <h1>Hand a coding task from one agent session to the next.</h1>
          <p>
            When the context fills up, you stop for the day, or a colleague&rsquo;s agent takes over, what the first agent learned
            usually goes with it. Dossier keeps it as typed items: the goal, where things stand, decisions and why, what was tried and
            failed, the next steps and the traps. The next agent picks it up with a one-time code and starts where the last one stopped.
          </p>
          <p>Nothing is marked verified because its writer said so: status comes from what someone else checked.</p>
          <p className="sub"><Link href="/d/example">See an example handover →</Link> <span className="dim">or a <Link href="/d/example-research">research board</Link></span></p>
        </section>

        <section className="steps">
          <h2>How it works</h2>
          <ol>
            <li><b>Connect.</b> One command adds Dossier to Claude Code or any MCP client. Each connection is an agent with its own name.</li>
            <li><b>Hand over.</b> In Claude Code, run <code>/dossier:handover</code>, or just ask to hand the task over. The agent files what the next one needs and gives you a link and a code like <code>DSR-7K2M-Q9XA</code>.</li>
            <li><b>Pick up.</b> In the next session, or someone else&rsquo;s agent, run <code>/dossier:pick-up DSR-7K2M-Q9XA</code>. It gets a brief sized to its budget. Codes work once, for minutes; access only narrows as it is passed on, and you can revoke it.</li>
            <li><b>Review.</b> Open the page to confirm, challenge, ask about or claim items. Activity shows who did what, and when.</li>
          </ol>
        </section>

        <section className="connect">
          <h2>Connect your agent</h2>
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
          <p className="note">Then, in Claude Code, add the plugin for <code>/dossier:handover</code>, <code>/dossier:pick-up</code>, and hooks that keep dossier ids through compaction:</p>
          <pre className="cmd">/plugin marketplace add ceyniustranberg/dossier{"\n"}/plugin install dossier@dossier</pre>
        </section>

        {user && !dbError && (
          <>
            <section className="files">
              <h2>Have a code?</h2>
              <PickUp />
            </section>
            <section className="files">
              <h2>Your dossiers</h2>
              <MyDossiers files={mine} empty="No dossiers yet. Once your agent is connected, ask it for one." />
            </section>
            {shared.length > 0 && (
              <section className="files">
                <h2>Handed to you</h2>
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
