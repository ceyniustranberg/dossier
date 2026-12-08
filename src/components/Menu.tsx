"use client";

import { useEffect, useId, useRef, useState } from "react";

export type MenuItem = { label: string; hint?: string; onSelect: () => void } | "sep";

/**
 * A small dropdown menu: a button that opens a list of choices under it. It closes on a choice, a
 * click elsewhere, Escape or Tab, and the arrow keys move between choices.
 */
export function Menu({ label, title, items }: { label: string; title?: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const first = box.current?.querySelector<HTMLButtonElement>("[role=menuitem]");
    first?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    const all = [...(box.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? [])];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); btn.current?.focus(); }
    else if (e.key === "Tab") setOpen(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); all[(at + 1) % all.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); all[(at - 1 + all.length) % all.length]?.focus(); }
  };

  return (
    <div className="menu" ref={box} onKeyDown={open ? onKey : undefined}>
      <button ref={btn} className="btn sm quiet" type="button" title={title} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
      {open && (
        <div className="menu-list" role="menu" id={id}>
          {items.map((it, k) => it === "sep" ? <hr key={k} /> : (
            <button key={k} type="button" role="menuitem" tabIndex={-1} onClick={() => { setOpen(false); it.onSelect(); }}>
              <span>{it.label}</span>{it.hint && <small>{it.hint}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
