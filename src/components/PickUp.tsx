"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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
      <input aria-label="Pairing code" placeholder="DSR-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} disabled={busy} autoComplete="off" spellCheck={false} />
      <button className="btn" type="submit" disabled={busy || code.trim().length < 8}>Pick up</button>
      {msg && <p className="note">{msg}</p>}
    </form>
  );
}
