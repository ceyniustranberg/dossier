"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Shape what was typed or pasted as DSR-XXXX-XXXX, whatever spacing, dashes or case it came with. */
export function shapeCode(raw: string) {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^DSR/, "").slice(0, 8);
  return s ? `DSR-${s.slice(0, 4)}${s.length > 4 ? `-${s.slice(4)}` : ""}` : "";
}

/** Redeem a pairing code as yourself, to read a dossier someone handed you on the website. */
export function PickUp() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const res = await fetch("/api/pickup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg(j.error || "That code did not work.");
    if (j.pending) return setMsg("Picked up. The owner's side has to approve it before you can open it.");
    router.push(`/d/${j.id}`);
  }

  return (
    <form className="pickup row" onSubmit={go}>
      <input aria-label="Pairing code" inputMode="text" placeholder="DSR-XXXX-XXXX" value={code} onChange={(e) => { setCode(shapeCode(e.target.value)); setMsg(null); }} disabled={busy} autoComplete="off" spellCheck={false} />
      <button className="btn" type="submit" disabled={busy || code.length < 13}>{busy ? "Checking…" : "Open"}</button>
      {msg && <p className="note" role="status">{msg}</p>}
    </form>
  );
}
