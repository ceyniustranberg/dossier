"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Card, Dossier } from "@/lib/types";
import { CardView } from "./CardView";

/**
 * The dossier as a page you read top to bottom: summary first, then one section per cluster with
 * its cards in a masonry grid. "Dig deeper" branches sit under their parent card, collapsed; image
 * galleries stay open, since they only illustrate the card above them. Readable at any size, unlike
 * the canvas, which has to shrink a wide board to fit the screen.
 */
export function ReadingView({ dossier: d }: { dossier: Dossier }) {
  const { root, sections, kids, byId } = useMemo(() => {
    const byId = new Map(d.cards.map((c) => [c.id, c]));
    const kids = new Map<string, Card[]>();
    const sections: Card[][] = d.clusters.map(() => []);
    const last = Math.max(0, d.clusters.length - 1);
    for (const c of d.cards) {
      if (c.t === "summary") continue;
      // A branch whose parent is gone (or is itself) is shown as an ordinary card.
      if (c.parent && c.parent !== c.id && byId.has(c.parent)) {
        const list = kids.get(c.parent) ?? [];
        list.push(c);
        kids.set(c.parent, list);
      } else sections[Math.min(Math.max(0, c.c), last)]?.push(c);
    }
    return { root: d.cards.find((c) => c.t === "summary"), sections, kids, byId };
  }, [d]);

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
  }, [d.clusters.length]);

  const file = { example: !!d.example, createdAt: d.createdAt, fileTitle: d.title };

  const entry = (c: Card): React.ReactNode => {
    const children = kids.get(c.id) ?? [];
    const galleries = children.filter((k) => k.t === "gallery"), deeper = children.filter((k) => k.t !== "gallery");
    const rel = c.rel && c.rel !== c.id ? byId.get(c.rel) : undefined;
    return (
      <div className="entry" key={c.id}>
        <CardView card={c} {...file} flow />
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
        {d.clusters.map((name, i) => (
          <a key={i} href={`#cluster-${i}`} className={active === i ? "on" : undefined}>
            <span>{String(i + 1).padStart(2, "0")}</span>{name}<small>{sections[i].length}</small>
          </a>
        ))}
      </nav>
      <div className="read-body">
        {root && <div className="read-summary"><CardView card={root} {...file} flow /></div>}
        {d.clusters.map((name, i) => (
          <section key={i} id={`cluster-${i}`} data-cluster={i} className="read-cluster">
            <h2 className="tab"><span>{String(i + 1).padStart(2, "0")}</span>{name}</h2>
            {sections[i].length
              ? <div className="masonry">{sections[i].map(entry)}</div>
              : <p className="note">No cards here yet.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}
