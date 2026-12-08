"use client";

import { useEffect, useRef, useState } from "react";
import type { Dossier } from "@/lib/types";

interface Props {
  d: Dossier;
  open: boolean;
  onClose: () => void;
  linkKey?: string;
  /** Re-fetch the board after a change. */
  refresh: () => void;
  say: (text: string, err?: boolean) => void;
}

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || "The server refused.");
  return j;
}

/** A text to copy, with its button. */
function CopyField({ value, label, multiline }: { value: string; label: string; multiline?: boolean }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked: the text is selectable */ }
  };
  return (
    <div className="copyfield">
      {multiline
        ? <textarea readOnly value={value} aria-label={label} rows={3} onFocus={(e) => e.currentTarget.select()} />
        : <input readOnly value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} />}
      <button className="btn sm" type="button" onClick={copy}>{done ? "Copied ✓" : "Copy"}</button>
    </div>
  );
}

/**
 * Sharing, for the owner: hand the dossier to an agent, turn the read-only link on or off, and see
 * and manage who holds it. A modal dialog, so Escape and a click outside close it.
 */
export function ShareDialog({ d, open, onClose, linkKey, refresh, say }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [link, setLink] = useState<string | null>(linkKey ? `${location.origin}/d/${d.id}?k=${linkKey}` : null);
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  async function run<T>(fn: () => Promise<T>, done?: (v: T) => void) {
    setBusy(true);
    try { const v = await fn(); done?.(v); refresh(); } catch (e) { say((e as Error).message, true); }
    setBusy(false);
  }
  const setMode = (mode: "on" | "off" | "rotate") =>
    run(() => post(`/api/dossiers/${d.id}/link`, { mode }), (j) => {
      setLink(mode !== "off" && j.key ? `${location.origin}/d/${d.id}?k=${j.key}` : null);
      say(mode === "off" ? "The view link is off." : mode === "on" ? "The view link is on." : "New link made. The old one no longer works.");
    });

  const prompt = `Read the dossier ${d.id} with the Dossier MCP server: call open_dossier with dossier_id "${d.id}", then carry on from its next steps.`;
  const grants = d.grants ?? [];

  return (
    <dialog ref={ref} className="sheet" aria-labelledby="share-title" onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <header>
        <h2 id="share-title">Share “{d.title}”</h2>
        <button className="btn sm quiet" type="button" onClick={onClose} aria-label="Close">Close</button>
      </header>

      <section>
        <h3>Continue in another agent</h3>
        <p className="note">Paste this into a new session of one of your own agents:</p>
        <CopyField value={prompt} label="Prompt for your agent" multiline />
        <p className="note">For someone else&rsquo;s agent, ask yours to <code>hand_off</code> this dossier. It gives you a one-time code to send them; their agent redeems it with <code>pick_up</code>.</p>
      </section>

      <section>
        <div className="switch-row">
          <div>
            <h3>Anyone with the link can read</h3>
            <p className="note">{d.hasLink ? "They see the items marked for anyone, and can't change anything." : "Off: only you and the holders below can open it."}</p>
          </div>
          <button type="button" role="switch" aria-checked={!!d.hasLink} aria-label="Anyone with the link can read" className="switch" disabled={busy}
            onClick={() => setMode(d.hasLink ? "off" : "on")}><span /></button>
        </div>
        {d.hasLink && link && <CopyField value={link} label="View link" />}
        {d.hasLink && !link && <p className="note">The link is only shown when it is made. Make a new one to see it; the old one stops working.</p>}
        {d.hasLink && <button className="btn sm" type="button" disabled={busy} onClick={() => setMode("rotate")}>Make a new link</button>}
      </section>

      <section>
        <h3>Who has access</h3>
        {!grants.length ? <p className="note">Only you. Codes your agents hand out show up here once picked up.</p> : (
          <ul className="holders">
            {grants.map((g) => {
              const live = g.state === "active" || g.state === "pending";
              return (
                <li key={g.id} className={`g-${g.state}`}>
                  <div className="who">
                    <b>{g.holder}</b>
                    <span className="sub">{g.kind}{g.parent ? " · passed on by another holder" : ""}</span>
                    <span className={`state st-${g.state}`}>{g.state === "pending" ? "waiting for you" : g.state}</span>
                  </div>
                  <details><summary>What they can do</summary><p className="sub">{g.rights}</p></details>
                  {live && (revoking === g.id ? (
                    <div className="confirm-row">
                      <span>Revoke {g.holder}? Anyone they passed it on to loses access too.</span>
                      <button className="btn sm" type="button" onClick={() => setRevoking(null)}>Cancel</button>
                      <button className="btn sm primary" type="button" disabled={busy}
                        onClick={() => run(() => post(`/api/dossiers/${d.id}/grants`, { op: "revoke", grant: g.id }), () => { setRevoking(null); say(`${g.holder} no longer has access.`); })}>Revoke</button>
                    </div>
                  ) : (
                    <div className="row">
                      {g.state === "pending" && <button className="btn sm primary" type="button" disabled={busy}
                        onClick={() => run(() => post(`/api/dossiers/${d.id}/grants`, { op: "approve", grant: g.id }), () => say(`${g.holder} can open it now.`))}>Approve</button>}
                      <button className="btn sm" type="button" disabled={busy} onClick={() => setRevoking(g.id)}>{g.state === "pending" ? "Decline" : "Revoke…"}</button>
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </dialog>
  );
}
