"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { fileNo, type Dossier } from "@/lib/types";
import { AccessPanel } from "./AccessPanel";
import type { OnAct } from "./CardView";
import { ReadingView } from "./ReadingView";

interface Props {
  initial: Dossier;
  rev: number;
  updatedAt: number;
  /** The built-in example: read-only, never polled. */
  example?: boolean;
  /** The view link's key, when the board was opened with one. Sent with every poll. */
  linkKey?: string;
}

/** Acts that need a reason before the server takes them. */
const NEEDS_REASON: Record<string, string> = {
  challenge: "Why is it wrong?", block: "What is it stuck on?", flag: "Why flag it?", confirm: "How did you check it? (optional)",
};

/** Poll fast while the agent is likely still writing, slowly once the board has gone quiet. */
const pollDelay = (updatedAt: number) => (Date.now() - updatedAt < 10 * 60_000 ? 2_000 : 15_000);

export function DossierView({ initial, rev: rev0, updatedAt: upd0, example, linkKey }: Props) {
  const [dossier, setDossier] = useState<Dossier>(initial);
  const [note, setNote] = useState<{ text: string; err?: boolean } | null>(null);
  const [live, setLive] = useState(!example && pollDelay(upd0) === 2_000);
  const [copied, setCopied] = useState(false);

  const rev = useRef(rev0), updatedAt = useRef(upd0);

  const say = useCallback((text: string, err?: boolean) => setNote({ text, err }), []);
  const [panel, setPanel] = useState(false);
  const k = linkKey ? `&k=${encodeURIComponent(linkKey)}` : "";

  const pull = useCallback(async (since: number) => {
    const res = await fetch(`/api/dossiers/${initial.id}?rev=${since}${k}`, { cache: "no-store" });
    if (res.status === 200) {
      const j = (await res.json()) as { dossier: Dossier; rev: number; updatedAt: number };
      rev.current = j.rev; updatedAt.current = j.updatedAt;
      setDossier(j.dossier);
    }
    return res.status;
  }, [initial.id, k]);

  const onAct: OnAct = useCallback(async (act, card) => {
    let reason: string | undefined, kind: string | undefined;
    if (act === "flag") {
      kind = window.prompt("Flag as wrong, outdated, sensitive or important?", "important")?.trim().toLowerCase();
      if (!kind) return;
    }
    if (NEEDS_REASON[act]) {
      const r = window.prompt(NEEDS_REASON[act]);
      if (r === null) return;
      reason = r.trim() || undefined;
      if (!reason && act !== "confirm") return say("A reason is needed.", true);
    }
    const res = await fetch(`/api/dossiers/${initial.id}/act`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ act, target: card.id, reason, kind }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return say(j.error || "The server refused.", true);
    say(`${act} logged as rev ${j.rev}.`);
    await pull(0);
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

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };

  const empty = dossier.cards.length <= 1 && !dossier.cards[0]?.body;
  const writers = dossier.kind && dossier.kind !== "research" ? "the first items" : "the first cards";

  return (
    <>
      <div className="bar">
        <Link className="mark" href="/"><i />Dossier</Link>
        <div className="fileline"><b>{fileNo(dossier)}</b> · {dossier.kind && dossier.kind !== "research" ? `${dossier.kind} · ` : ""}{dossier.title}{example ? " · example" : ""}{dossier.closed ? ` · closed (${dossier.closed.outcome})` : ""}</div>
        {live && <span className="live" title="This board updates as your agent writes to it">live</span>}
        {!example && dossier.me?.via !== "link" && <button className="btn" type="button" aria-pressed={panel} onClick={() => setPanel((p) => !p)}>{dossier.me?.owner ? "Log & access" : "Log"}</button>}
        {!example && <button className="btn" type="button" onClick={copyLink}>{copied ? "Copied" : "Copy link"}</button>}
      </div>
      <main className={panel ? "with-panel" : undefined}>
        <ReadingView dossier={dossier} onAct={dossier.me?.acts.length && !dossier.closed ? onAct : undefined} />
        {panel && <AccessPanel d={dossier} linkKey={linkKey} refresh={() => void pull(0)} say={say} />}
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
