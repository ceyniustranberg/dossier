"use client";

import { useEffect, useState } from "react";
import { CARD_LABELS, type Card, type Dossier, type LogLine } from "@/lib/types";

/** Each act as a verb in a sentence: "bob's agent claimed “Move refunds to v2”". */
const VERB: Record<string, string> = {
  create: "started the dossier", update: "updated the description of the dossier", import: "imported the dossier",
  add: "added", confirm: "confirmed", challenge: "challenged", supersede: "replaced", ask: "asked", answer: "answered",
  claim: "claimed", release: "released", complete: "finished", block: "marked as stuck", flag: "flagged", pin: "pinned", unpin: "unpinned",
  check: "checked the sources of", hand_off: "handed the dossier on", pick_up: "picked the dossier up", close: "closed the dossier",
  approve: "approved a holder", revoke: "revoked access", set_link: "changed the view link",
};

export function ago(ms: number, now: number) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

const nameOf = (c: Card | undefined) => (c ? c.title || CARD_LABELS[c.t as Exclude<Card["t"], "summary">] || c.t : undefined);

/** One act as a line a person can read, with a link to the item it was about. */
function Line({ a, cards, now, onJump }: { a: LogLine; cards: Map<string, Card>; now: number; onJump: () => void }) {
  const item = a.target ? cards.get(a.target) : undefined;
  const name = nameOf(item);
  return (
    <li>
      <p>
        <b>{a.actor}</b> {VERB[a.act] ?? a.act}
        {a.target && (name
          ? <> <a href={`#card-${a.target}`} onClick={onJump}>“{name}”</a></>
          : <> an item no longer shown</>)}
        {a.act === "flag" && a.kind ? <> as {a.kind}</> : null}
      </p>
      {a.reason && <blockquote>{a.reason}</blockquote>}
      <time dateTime={new Date(a.at).toISOString()} title={new Date(a.at).toLocaleString()}>{ago(a.at, now)}</time>
    </li>
  );
}

/** Everything that happened on the dossier, newest first, in plain sentences. */
export function Activity({ d, onClose, onJump }: { d: Dossier; onClose: () => void; onJump: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const cards = new Map(d.cards.map((c) => [c.id, c]));
  // Asking files the question as a new item first; "asked" says it all, so the "added" before it is dropped.
  const all = d.log ?? [];
  const log = all.filter((a, i) => !(a.act === "add" && all[i + 1]?.act === "ask" && all[i + 1].target === a.target)).reverse();
  return (
    <aside className="drawer" aria-label="Activity">
      <header>
        <h2>Activity</h2>
        <span className="sub">{log.length} event{log.length === 1 ? "" : "s"}</span>
        <button className="btn sm quiet" type="button" onClick={onClose} aria-label="Close activity">Close</button>
      </header>
      {log.length ? (
        <ol className="activity">{log.map((a) => <Line key={a.rev} a={a} cards={cards} now={now} onJump={onJump} />)}</ol>
      ) : <p className="note">Nothing has happened yet.</p>}
    </aside>
  );
}
