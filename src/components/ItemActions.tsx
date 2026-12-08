"use client";

import { useEffect, useRef, useState } from "react";
import type { Card } from "@/lib/types";
import { Menu, type MenuItem } from "./Menu";

/** What a person can add to an act: a reason, a flag's kind, or the question they ask. */
export interface ActInput { reason?: string; kind?: string; question?: string }

/** Send an act for an item. Resolves to an error message, or null once the server took it. */
export type OnAct = (act: string, card: Card, input?: ActInput) => Promise<string | null>;

/** Acts that need a few words first: what the box asks, what the send button says, and whether the words are required. */
const FORMS: Record<string, { ask: string; send: string; required: boolean; placeholder?: string; field?: "question" }> = {
  challenge: { ask: "What’s wrong with it?", send: "Challenge", required: true, placeholder: "The refund path still calls v1 in checkout.ts" },
  block: { ask: "What is it stuck on?", send: "Mark as stuck", required: true },
  flag: { ask: "Anything the next reader should know? (optional)", send: "Flag", required: false },
  ask: { ask: "What do you want to ask?", send: "Ask", required: true, field: "question", placeholder: "Why not keep v1 behind the flag for refunds?" },
};

const FLAG_CHOICES = [
  { kind: "important", label: "Important" }, { kind: "wrong", label: "Wrong" },
  { kind: "outdated", label: "Outdated" }, { kind: "sensitive", label: "Sensitive" },
];

/** What the status line says once an act went through. */
export const DONE: Record<string, string> = {
  confirm: "Confirmed.", challenge: "Challenged: the item is now disputed.", ask: "Question added under the item.",
  flag: "Flagged.", pin: "Pinned: it now leads the brief agents get.", unpin: "Unpinned.",
  claim: "Claimed: the step is yours.", release: "Released: the step is open again.", complete: "Marked done.", block: "Marked as stuck.",
};

/**
 * The buttons under an item. The likely next move is a button of its own (confirm or challenge a
 * claim; claim, finish or unblock a step); the rest sit in a "More" menu. Acts that need words open a
 * small form under the item instead of a browser prompt.
 */
export function ItemActions({ card: c, acts, owner, onAct, flashed, say }: { card: Card; acts: string[]; owner: boolean; onAct?: OnAct; flashed: () => void; say?: (text: string) => void }) {
  const [form, setForm] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [kind, setKind] = useState("important");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (form) area.current?.focus(); }, [form]);

  const can = (a: string) => !!onAct && acts.includes(a);
  const step = c.t === "next_step" ? c.step?.state ?? "open" : null;
  const claimable = c.t !== "gallery" && c.t !== "question" && c.status !== "superseded" && !step;

  async function send(act: string, input?: ActInput) {
    if (!onAct) return;
    setBusy(act); setError(null);
    const err = await onAct(act, c, input);
    setBusy(null);
    if (err) { setError(err); return; }
    setForm(null); setText(""); flashed();
  }

  const open = (act: string) => { setForm(act); setText(""); setError(null); };
  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const f = form && FORMS[form];
    if (!form || !f) return;
    const words = text.trim();
    if (f.required && !words) { setError("Write a few words first."); return; }
    void send(form, f.field === "question" ? { question: words } : { reason: words || undefined, ...(form === "flag" ? { kind } : {}) });
  };

  const copyLink = async () => {
    const u = new URL(window.location.href);
    u.hash = `card-${c.id}`;
    try { await navigator.clipboard.writeText(u.toString()); setError(null); say?.("Link to the item copied."); } catch { setError("The clipboard is blocked here."); }
  };

  // The main buttons: what someone reading this item most likely wants to do next.
  const main: { act: string; label: string; title: string; form?: boolean }[] = [];
  if (step === "open" && can("claim")) main.push({ act: "claim", label: "Claim", title: "Take this step: others see it is yours" });
  const mine = !!c.step?.mine;
  if (step === "claimed" && (mine || owner) && can("complete")) main.push({ act: "complete", label: "Mark done", title: mine ? "This step is finished" : `Finish it for ${c.step?.claimant ?? "whoever claimed it"}` });
  if (step === "claimed" && mine && can("block")) main.push({ act: "block", label: "Stuck…", title: "Say what it is stuck on", form: true });
  if (step === "blocked" && (mine || owner) && can("release")) main.push({ act: "release", label: "Release", title: "Give the step back so someone else can take it" });
  if (claimable && can("confirm")) main.push({ act: "confirm", label: "Confirm", title: "You checked it and it is right: the item becomes verified" });
  if (claimable && can("challenge")) main.push({ act: "challenge", label: "Challenge…", title: "You think it is wrong: the item becomes disputed", form: true });

  const more: MenuItem[] = [];
  if (can("ask") && c.t !== "question") more.push({ label: "Ask about this…", hint: "Files a question for the agents", onSelect: () => open("ask") });
  if (can("flag") && c.t !== "gallery") more.push({ label: "Flag…", hint: "Mark it important, wrong, outdated or sensitive", onSelect: () => open("flag") });
  if (c.pinned ? can("unpin") : can("pin")) more.push({ label: c.pinned ? "Unpin" : "Pin", hint: c.pinned ? "Back to its normal place" : "Show it first, here and in the brief", onSelect: () => void send(c.pinned ? "unpin" : "pin") });
  if (step === "claimed" && (mine || owner) && can("release")) more.push({ label: "Release", hint: mine ? "Give the step back" : `Take it back from ${c.step?.claimant ?? "whoever claimed it"}`, onSelect: () => void send("release") });
  if (more.length) more.push("sep");
  more.push({ label: "Copy link to this item", onSelect: () => void copyLink() });

  const f = form ? FORMS[form] : null;
  return (
    <>
      <div className="actions">
        {main.map((m) => (
          <button key={m.act} className="btn sm" type="button" title={m.title} disabled={!!busy} aria-expanded={m.form ? form === m.act : undefined}
            onClick={() => (m.form ? (form === m.act ? setForm(null) : open(m.act)) : void send(m.act))}>
            {busy === m.act ? "…" : m.label}
          </button>
        ))}
        <Menu label="More" title="More actions" items={more} />
      </div>
      {f && (
        <form className="composer" onSubmit={submit} onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); setForm(null); }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
        }}>
          {form === "flag" && (
            <div className="chips" role="radiogroup" aria-label="Flag as">
              {FLAG_CHOICES.map((o) => (
                <button key={o.kind} type="button" role="radio" aria-checked={kind === o.kind} className="chip" onClick={() => setKind(o.kind)}>{o.label}</button>
              ))}
            </div>
          )}
          <label htmlFor={`f-${c.id}`}>{f.ask}</label>
          <textarea id={`f-${c.id}`} ref={area} value={text} onChange={(e) => setText(e.target.value)} placeholder={f.placeholder} rows={3} maxLength={1000} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="row">
            <span className="hint">⌘/Ctrl + Enter to send · Esc to cancel</span>
            <button className="btn sm" type="button" onClick={() => setForm(null)}>Cancel</button>
            <button className="btn sm primary" type="submit" disabled={!!busy}>{busy ? "Sending…" : f.send}</button>
          </div>
        </form>
      )}
      {!f && error && <p className="form-error" role="alert">{error}</p>}
    </>
  );
}
