"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Card, Dossier } from "@/lib/types";
import { CardView, type OnAct } from "./CardView";

/** Handover-style dossiers read by what the next agent needs first, not by cluster. */
const HANDOVER_GROUPS: [string, string[]][] = [
  ["Goal", ["goal"]], ["Where things stand", ["state"]], ["Next steps", ["next_step"]], ["Pitfalls", ["pitfall"]],
  ["Constraints", ["constraint"]], ["Open questions", ["question"]], ["Decisions", ["decision"]], ["Tried", ["attempt"]],
  ["Artifacts", ["artifact"]], ["Entities", ["entity"]],
];

/**
 * The dossier as a page you read top to bottom: summary first, then one section per cluster with
 * its cards in a masonry grid. "Dig deeper" branches sit under their parent card, collapsed; image
 * galleries stay open, since they only illustrate the card above them. Readable at any size, unlike
 * the canvas, which has to shrink a wide board to fit the screen.
 */
export function ReadingView({ dossier: d, onAct }: { dossier: Dossier; onAct?: OnAct }) {
  const typed = !!d.kind && d.kind !== "research";
  const names = useMemo(() => (typed ? [...HANDOVER_GROUPS.map(([n]) => n), "Other"] : d.clusters), [typed, d.clusters]);
  const { root, sections, kids, byId } = useMemo(() => {
    const byId = new Map(d.cards.map((c) => [c.id, c]));
    const kids = new Map<string, Card[]>();
    const sections: Card[][] = names.map(() => []);
    const last = Math.max(0, names.length - 1);
    const slot = (c: Card) => {
      if (!typed) return Math.min(Math.max(0, c.c), last);
      const g = HANDOVER_GROUPS.findIndex(([, types]) => types.includes(c.t));
      return g < 0 ? last : g;
    };
    for (const c of d.cards) {
      if (c.t === "summary") continue;
      // A branch whose parent is gone (or is itself) is shown as an ordinary card.
      if (c.parent && c.parent !== c.id && byId.has(c.parent)) {
        const list = kids.get(c.parent) ?? [];
        list.push(c);
        kids.set(c.parent, list);
      } else sections[slot(c)]?.push(c);
    }
    // Pinned and high-priority items first, superseded ones last.
    const weight = (c: Card) => (c.pinned ? -10 : 0) - (c.priority ?? 0) + (c.status === "superseded" ? 20 : 0);
    for (const list of sections) list.sort((a, b) => weight(a) - weight(b));
    return { root: d.cards.find((c) => c.t === "summary"), sections, kids, byId };
  }, [d, names, typed]);

  // Numbers as shown: empty handover groups are hidden, and the rest are numbered in order.
  const shown = names.map((_, i) => !typed || sections[i].length > 0);
  const num = (i: number) => String(shown.slice(0, i + 1).filter(Boolean).length).padStart(2, "0");

  // Highlight the cluster being read in the sticky nav.
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(-1);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.cluster));
    }, { root: el, rootMargin: "-80px 0px -70% 0px" });
    el.querySelectorAll("[data-cluster]").forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [names.length]);

  const file = { example: !!d.example, createdAt: d.createdAt, fileTitle: d.title };

  const entry = (c: Card): React.ReactNode => {
    const children = kids.get(c.id) ?? [];
    const galleries = children.filter((k) => k.t === "gallery"), deeper = children.filter((k) => k.t !== "gallery");
    const rel = c.rel && c.rel !== c.id ? byId.get(c.rel) : undefined;
    return (
      <div className="entry" key={c.id}>
        <CardView card={c} {...file} flow acts={d.me?.acts} onAct={onAct} />
        {rel && <a className="rel-link" href={`#card-${rel.id}`}>Related: {rel.title || rel.t}</a>}
        {galleries.map((g) => <div className="branch" key={g.id}>{entry(g)}</div>)}
        {deeper.length > 0 && (
          <details className="branch">
            <summary>Dig deeper · {deeper.length} card{deeper.length === 1 ? "" : "s"}</summary>
            {deeper.map(entry)}
          </details>
        )}
      </div>
    );
  };

  return (
    <div className="read" ref={scroller}>
      <nav className="read-nav" aria-label="Clusters">
        {names.map((name, i) => (typed && !sections[i].length ? null :
          <a key={i} href={`#cluster-${i}`} className={active === i ? "on" : undefined}>
            <span>{num(i)}</span>{name}<small>{sections[i].length}</small>
          </a>
        ))}
      </nav>
      <div className="read-body">
        {root && <div className="read-summary"><CardView card={root} {...file} flow /></div>}
        {names.map((name, i) => (typed && !sections[i].length ? null :
          <section key={i} id={`cluster-${i}`} data-cluster={i} className="read-cluster">
            <h2 className="tab"><span>{num(i)}</span>{name}</h2>
            {sections[i].length
              ? <div className="masonry">{sections[i].map(entry)}</div>
              : <p className="note">Nothing here yet.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}
