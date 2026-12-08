"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { fileNo, type Dossier } from "@/lib/types";
import { Activity } from "./Activity";
import { DONE, type OnAct } from "./ItemActions";
import { ReadingView } from "./ReadingView";
import { ShareDialog } from "./ShareDialog";

interface Props {
  initial: Dossier;
  rev: number;
  updatedAt: number;
  /** The built-in example: read-only, never polled. */
  example?: boolean;
  /** The view link's key, when the board was opened with one. Sent with every poll. */
  linkKey?: string;
}

/** Poll fast while the agent is likely still writing, slowly once the board has gone quiet. */
const pollDelay = (updatedAt: number) => (Date.now() - updatedAt < 10 * 60_000 ? 2_000 : 15_000);

/** Narrow screens show the activity over the page; wide ones beside it. */
const narrow = () => typeof window !== "undefined" && window.matchMedia("(max-width: 1099px)").matches;

export function DossierView({ initial, rev: rev0, updatedAt: upd0, example, linkKey }: Props) {
  const [dossier, setDossier] = useState<Dossier>(initial);
  const [note, setNote] = useState<{ text: string; err?: boolean; n: number } | null>(null);
  const [live, setLive] = useState(!example && pollDelay(upd0) === 2_000);
  const [copied, setCopied] = useState(false);
  const [activity, setActivity] = useState(false);
  const [share, setShare] = useState(false);
  const [seen, setSeen] = useState(initial.rev ?? 0);

  const rev = useRef(rev0), updatedAt = useRef(upd0);
  const k = linkKey ? `&k=${encodeURIComponent(linkKey)}` : "";

  const say = useCallback((text: string, err?: boolean) => setNote({ text, err, n: Date.now() }), []);
  // The status line clears itself; errors stay until dismissed.
  useEffect(() => {
    if (!note || note.err) return;
    const t = setTimeout(() => setNote((x) => (x?.n === note.n ? null : x)), 4000);
    return () => clearTimeout(t);
  }, [note]);

  const pull = useCallback(async (since: number) => {
    const res = await fetch(`/api/dossiers/${initial.id}?rev=${since}${k}`, { cache: "no-store" });
    if (res.status === 200) {
      const j = (await res.json()) as { dossier: Dossier; rev: number; updatedAt: number };
      // A slow poll can land after a newer answer: never step back to an older state.
      if (j.rev < rev.current) return res.status;
      rev.current = j.rev; updatedAt.current = j.updatedAt;
      setDossier(j.dossier);
    }
    return res.status;
  }, [initial.id, k]);

  const onAct: OnAct = useCallback(async (act, card, input) => {
    try {
      const res = await fetch(`/api/dossiers/${initial.id}/act`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ act, target: card.id, ...input }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return j.error || "The server refused.";
      say(DONE[act] ?? "Done.");
      await pull(0);
      return null;
    } catch {
      return "Couldn’t reach the server. Check your connection and try again.";
    }
  }, [initial.id, pull, say]);

  // ---- live updates ---------------------------------------------------------------------
  useEffect(() => {
    if (example) return;
    let timer: ReturnType<typeof setTimeout>, stopped = false;
    const tick = async () => {
      if (!document.hidden) {
        try {
          if ((await pull(rev.current)) === 404) { say("This dossier is gone, or your access to it was revoked.", true); stopped = true; }
        } catch { /* offline for a moment: try again next tick */ }
        setLive(pollDelay(updatedAt.current) === 2_000);
      }
      if (!stopped) timer = setTimeout(tick, pollDelay(updatedAt.current));
    };
    timer = setTimeout(tick, pollDelay(updatedAt.current));
    return () => { stopped = true; clearTimeout(timer); };
  }, [example, pull, say]);

  // What happened since the activity was last open.
  const latest = dossier.rev ?? 0;
  const unseen = activity ? 0 : (dossier.log ?? []).filter((a) => a.rev > seen).length;

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { say("The clipboard is blocked here. Copy the address from the address bar.", true); }
  };

  // Closing the activity marks everything in it as seen.
  const closeActivity = useCallback(() => { setActivity(false); setSeen(latest); }, [latest]);
  const empty = dossier.cards.length <= 1 && !dossier.cards[0]?.body;
  const writers = dossier.kind && dossier.kind !== "research" ? "the first items" : "the first cards";
  const owner = !!dossier.me?.owner;
  const member = !example && dossier.me?.via !== "link";

  return (
    <>
      <header className="bar">
        <Link className="mark" href="/" title="Your dossiers"><i />Dossier</Link>
        <div className="fileline"><b>{fileNo(dossier)}</b> · {dossier.kind && dossier.kind !== "research" ? `${dossier.kind} · ` : ""}{dossier.title}{example ? " · example" : ""}{dossier.closed ? ` · closed (${dossier.closed.outcome})` : ""}</div>
        {live && <span className="live" title="This page updates by itself as agents write">Live</span>}
        {member && (
          <button className="btn sm" type="button" aria-expanded={activity} onClick={() => (activity ? closeActivity() : setActivity(true))}>
            Activity{unseen > 0 && <span className="count" aria-label={`${unseen} new`}>{unseen}</span>}
          </button>
        )}
        {member && owner
          ? <button className="btn sm primary" type="button" onClick={() => setShare(true)}>Share</button>
          : !example && <button className="btn sm" type="button" onClick={copyLink}>{copied ? "Copied ✓" : "Copy link"}</button>}
      </header>
      <main className={activity ? "with-drawer" : undefined}>
        <ReadingView dossier={dossier} onAct={dossier.me?.acts.length && !dossier.closed ? onAct : undefined} say={say} />
        {activity && <Activity d={dossier} onClose={closeActivity} onJump={() => { if (narrow()) closeActivity(); }} />}
        {owner && <ShareDialog d={dossier} open={share} onClose={() => setShare(false)} linkKey={linkKey} refresh={() => void pull(0)} say={say} />}
        {empty && <div className="waiting"><span className="pulse" />Waiting for an agent to file {writers}…</div>}
        {note && (
          <div className={`toast${note.err ? " err" : ""}`} role="status">
            <span>{note.text}</span><button type="button" onClick={() => setNote(null)} aria-label="Dismiss">×</button>
          </div>
        )}
      </main>
    </>
  );
}
