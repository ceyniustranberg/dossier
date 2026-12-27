import Link from "next/link";
import { headers } from "next/headers";
import { Connect } from "@/components/Connect";
import { MyDossiers } from "@/components/MyDossiers";
import { dataDir, listDossiers } from "@/lib/store";

/** The address this page was opened at, so the connect command points at the same server. */
async function siteOrigin() {
  const h = await headers();
  return `http://${h.get("host") ?? "localhost:4747"}`;
}

export default async function Home() {
  const origin = await siteOrigin();
  let files: Awaited<ReturnType<typeof listDossiers>> = [], storeError: string | null = null;
  try { files = await listDossiers(); }
  catch (e) { storeError = e instanceof Error ? e.message : "The dossier folder can't be read."; }

  return (
    <div className="landing">
      <header className="bar">
        <span className="mark"><i />Dossier</span>
        <div className="fileline">local boards, written by your agent</div>
      </header>

      <main className="land">
        <section className="hero">
          <h1>Ask your agent for a dossier.<br />Get a live board on your own machine.</h1>
          <p>
            Dossier is a local MCP server with a board attached. Connect it to Claude Code, Cursor or any agent that speaks
            MCP, then ask for research the way you normally would. Your agent files what it finds as cards on a board you
            open in this browser: findings, figures, timelines, players, articles, debates and open questions. No account,
            no sign-in, nothing uploaded.
          </p>
          <p className="sub"><Link href="/d/example">Open the example board →</Link></p>
        </section>

        <section className="steps">
          <h2>&gt; How it works</h2>
          <ol>
            <li><b>Connect.</b> One command adds Dossier to your agent.</li>
            <li><b>Ask.</b> &ldquo;Make me a dossier on deep-sea mining.&rdquo; If the topic is broad, your agent asks which angle you want.</li>
            <li><b>Watch.</b> Your agent replies with a link. Cards land on the board while it works.</li>
            <li><b>Explore.</b> Read, pan and zoom. Everything else goes through your agent: ask it to dig deeper into any card, add images of it, or delete a dossier, and the board follows.</li>
          </ol>
        </section>

        <section className="connect">
          <h2>&gt; Connect your agent</h2>
          <Connect origin={origin} />
        </section>

        <section className="files">
          <h2>&gt; Your dossiers</h2>
          {storeError ? <p className="note warn">{storeError}</p> : <MyDossiers files={files} />}
          <p className="note">Each dossier is one file in <code>{dataDir()}</code>.</p>
        </section>
      </main>
    </div>
  );
}
