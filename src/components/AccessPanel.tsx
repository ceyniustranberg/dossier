"use client";

import { useState } from "react";
import type { Dossier } from "@/lib/types";

interface Props {
  d: Dossier;
  linkKey?: string;
  /** Re-fetch the board after a change. */
  refresh: () => void;
  say: (text: string, err?: boolean) => void;
}

const when = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || "The server refused.");
  return j;
}

/**
 * The custody side of a dossier: every act in order (who did what, when), and for the owner's side
 * who holds a grant, the view link, and a prompt to hand the dossier to an agent.
 */
export function AccessPanel({ d, linkKey, refresh, say }: Props) {
  const [link, setLink] = useState<string | null>(linkKey ? `${location.origin}/d/${d.id}?k=${linkKey}` : null);
  const [busy, setBusy] = useState(false);
  const owner = !!d.me?.owner;

  async function run<T>(fn: () => Promise<T>, done?: (v: T) => void) {
    setBusy(true);
    try { const v = await fn(); done?.(v); refresh(); } catch (e) { say((e as Error).message, true); }
    setBusy(false);
  }

  const prompt = `Read the dossier ${d.id} with the Dossier MCP server: call open_dossier with dossier_id "${d.id}", then carry on from its next steps.`;
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); say(`${what} copied.`); } catch { say("The clipboard is blocked here.", true); }
  };

  return (
    <aside className="panel" aria-label="Log and access">
      {owner && (
        <section>
          <h3>Hand to an agent</h3>
          <p className="note">Your own agents can open it directly. Paste this into one:</p>
          <div className="cmd-row"><pre className="cmd small">{prompt}</pre><button className="btn" type="button" onClick={() => copy(prompt, "Prompt")}>Copy</button></div>
          <p className="note">For someone else&rsquo;s agent, ask yours to <code>hand_off</code> this dossier: it returns a one-time code for them to <code>pick_up</code>.</p>
        </section>
      )}

      {owner && (
        <section>
          <h3>View link</h3>
          <p className="note">{d.hasLink ? "On: anyone with the link can read the items marked for anyone. They cannot act." : "Off: only you and the holders below can open this dossier."}</p>
          {link && d.hasLink && <div className="cmd-row"><pre className="cmd small">{link}</pre><button className="btn" type="button" onClick={() => copy(link, "Link")}>Copy</button></div>}
          {d.hasLink && !link && <p className="note">The link&rsquo;s key is only shown when it is made. Replace it to see a new one; the old one stops working.</p>}
          <div className="row">
            {!d.hasLink && <button className="btn" disabled={busy} type="button" onClick={() => run(() => post(`/api/dossiers/${d.id}/link`, { mode: "on" }), (j) => setLink(j.key ? `${location.origin}/d/${d.id}?k=${j.key}` : null))}>Turn on</button>}
            {d.hasLink && <button className="btn" disabled={busy} type="button" onClick={() => run(() => post(`/api/dossiers/${d.id}/link`, { mode: "rotate" }), (j) => setLink(j.key ? `${location.origin}/d/${d.id}?k=${j.key}` : null))}>Replace</button>}
            {d.hasLink && <button className="btn" disabled={busy} type="button" onClick={() => run(() => post(`/api/dossiers/${d.id}/link`, { mode: "off" }), () => setLink(null))}>Turn off</button>}
          </div>
        </section>
      )}

      {owner && (
        <section>
          <h3>Holders</h3>
          {!d.grants?.length ? <p className="note">Nobody else holds this dossier.</p> : (
            <ul className="grants">
              {d.grants.map((g) => (
                <li key={g.id} className={`g-${g.state}`}>
                  <div><b>{g.holder}</b> <small>{g.kind} · {g.state}{g.parent ? " · passed on" : ""}</small></div>
                  <small>{g.rights}</small>
                  <div className="row">
                    {g.state === "pending" && <button className="btn" disabled={busy} type="button" onClick={() => run(() => post(`/api/dossiers/${d.id}/grants`, { op: "approve", grant: g.id }))}>Approve</button>}
                    {(g.state === "active" || g.state === "pending") && <button className="btn" disabled={busy} type="button" onClick={() => run(() => post(`/api/dossiers/${d.id}/grants`, { op: "revoke", grant: g.id }))}>Revoke</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section>
        <h3>Log <small>rev {d.rev}</small></h3>
        <ol className="log" reversed>
          {[...(d.log ?? [])].reverse().map((a) => (
            <li key={a.rev}>
              <span className="rev">{a.rev}</span>
              <span><b>{a.act}{a.kind ? ` (${a.kind})` : ""}</b>{a.target ? <a href={`#card-${a.target}`}> {a.target}</a> : null} · {a.actor}{a.reason ? `: ${a.reason}` : ""}</span>
              <time>{when(a.at)}</time>
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}
