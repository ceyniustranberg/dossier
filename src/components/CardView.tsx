import { memo } from "react";
import { safeHref } from "@/lib/cards";
import { CARD_LABELS, fileNo, fmtDate, type Card } from "@/lib/types";

/** An act the board can send for a card; the parent asks for a reason where one is needed. */
export type OnAct = (act: string, card: Card) => void;

interface Props {
  card: Card;
  example: boolean;
  createdAt: number;
  fileTitle: string;
  /** Canvas only: reports the rendered size so the layout can place the card. */
  measure?: (id: string, el: HTMLElement | null) => void;
  /** Render in normal document flow (the reading view) instead of absolutely placed on the canvas. */
  flow?: boolean;
  /** Acts this viewer may send from the board, and where to send them. Reading view only. */
  acts?: string[];
  onAct?: OnAct;
}

/** Statuses worth a badge. `reported` is the ordinary case and stays quiet. */
const BADGE: Record<string, string> = { verified: "verified", disputed: "disputed", inferred: "inferred", assumed: "assumed", superseded: "superseded", stale: "stale" };

function ActMenu({ card: c, acts, onAct }: { card: Card; acts: string[]; onAct: OnAct }) {
  const step = c.t === "next_step" ? c.step?.state ?? "open" : null;
  const offer = [
    ...(c.t !== "gallery" && c.status !== "superseded" ? ["confirm", "challenge", "flag"] : []),
    c.pinned ? "unpin" : "pin",
    ...(step === "open" ? ["claim"] : step === "claimed" ? ["complete", "block", "release"] : []),
  ].filter((a) => acts.includes(a));
  if (!offer.length) return null;
  return (
    <details className="actmenu">
      <summary>Act</summary>
      <div>{offer.map((a) => <button key={a} type="button" onClick={() => onAct(a, c)}>{a}</button>)}</div>
    </details>
  );
}

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

function CardViewInner({ card: c, example, createdAt, fileTitle, measure, flow, acts, onAct }: Props) {
  const file = { example, createdAt, title: fileTitle };
  const style = flow ? undefined : { left: c.x, top: c.y };
  const cls = `card ${c.t}${flow ? " flow" : ""}`;
  const ref = (el: HTMLElement | null) => measure?.(c.id, el);
  const anchor = flow ? `card-${c.id}` : undefined;

  if (c.t === "summary") {
    const paras = (c.body || "").split(/\n+/).filter(Boolean);
    return (
      <article className={cls} style={style} data-id={c.id} id={anchor} ref={ref}>
        <div className="kind">
          <span>{fileNo(file)} · opened {fmtDate(file.createdAt)}</span>
          {file.example && <span className="stamp">example</span>}
        </div>
        <h2>{c.title || file.title}</h2>
        {c.angle && <div className="angle">{c.angle}</div>}
        {paras.length ? paras.map((p, i) => <p key={i}>{p}</p>) : c.quiet ? null : <p className="sub">Writing the summary…</p>}
        {!!c.takeaways?.length && <ul>{c.takeaways.map((t, i) => <li key={i}>{t}</li>)}</ul>}
        <div className="foot"><span className="sub">Written by AI. Check the linked sources before relying on it.</span></div>
      </article>
    );
  }

  const bars = c.bars ?? [], max = Math.max(1, ...bars.map((b) => b.value));
  const imageSearch = "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(c.q || c.title || "");
  const link =
    c.t === "article" && safeHref(c.url) ? { href: safeHref(c.url)!, text: "Read article" }
    : c.t === "lead" ? { href: "https://news.google.com/search?q=" + encodeURIComponent(c.q || c.title || ""), text: "Find coverage" }
    : c.t === "gallery" || c.t === "picture" ? { href: imageSearch, text: c.t === "picture" ? "Find images" : "More images" }
    : null;

  const badge = c.status && BADGE[c.status];
  const step = c.t === "next_step" ? c.step ?? { state: "open" as const } : undefined;
  const flags = c.flags ?? [];
  return (
    <article className={`${cls}${c.status === "superseded" ? " old" : ""}${c.pinned ? " pinned" : ""}`} style={style} data-id={c.id} id={anchor} ref={ref}>
      <div className="kind">
        <span>{CARD_LABELS[c.t as Exclude<Card["t"], "summary">]}{c.pinned ? " · pinned" : ""}</span>
        {badge && <em className={`st st-${c.status}`} title={c.confirmations ? `${c.confirmations} confirmation${c.confirmations === 1 ? "" : "s"}` : undefined}>{badge}</em>}
        {step && <em className={`st st-step-${step.state}`}>{step.state}{step.claimant ? ` · ${step.claimant}` : ""}</em>}
        {c.t === "attempt" && c.outcome && <em className={`st st-${c.outcome}`}>{c.outcome}</em>}
        {(c.t === "lead" || c.t === "picture") && <em>unverified</em>}
        {c.t === "gallery" && <em>from sources</em>}
        {c.via === "agent" && (c.url || c.sources) && <em className="cited" title="Your agent cited these links; Dossier checked only that they are public web addresses">agent-cited</em>}
      </div>
      {c.t === "picture" && <div className="pic">picture slot</div>}
      {c.t === "gallery" && (
        <div className="gallery">
          {(c.images ?? []).map((im) => (
            <a key={im.src} href={safeHref(im.page)} target="_blank" rel="noopener noreferrer" title={im.title}>
              {/* Hotlinked from the source page; fixed-size cells keep the card's measured height stable as images load. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={im.src} alt={im.alt || im.title} loading="lazy" referrerPolicy="no-referrer" draggable={false}
                onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
            </a>
          ))}
        </div>
      )}
      {c.t === "stat" && <div className="num">{c.num}</div>}
      {c.title && <h3>{c.title}</h3>}
      {c.t === "article" && <p className="sub">{[c.outlet || (c.url && host(c.url)), c.date].filter(Boolean).join(" · ")}</p>}
      {c.role && <p className="sub">{c.role}</p>}
      {c.t === "timeline" && <ul className="tl">{(c.items ?? []).map((i, k) => <li key={k}><b>{i.when}</b>{i.what}</li>)}</ul>}
      {c.t === "debate" && (
        <div className="sides">
          <div><h4>For</h4><ul>{(c.pro ?? []).map((x, k) => <li key={k}>{x}</li>)}</ul></div>
          <div><h4>Against</h4><ul>{(c.con ?? []).map((x, k) => <li key={k}>{x}</li>)}</ul></div>
        </div>
      )}
      {c.t === "chart" && (
        <>
          <div className="bars">
            {bars.map((b, k) => (
              <div className="row" key={k}>
                <span>{b.label}</span><span className="v">{b.value.toLocaleString("en")} {c.unit}</span>
                <div className="track"><div className="fill" style={{ width: `${Math.max(0, (b.value / max) * 100).toFixed(1)}%` }} /></div>
              </div>
            ))}
          </div>
          {c.note && <p className="sub">{c.note}</p>}
        </>
      )}
      {c.body && <p>{c.body}</p>}
      {!!c.criteria?.length && <><h4>Done when</h4><ul className="plain">{c.criteria.map((x, k) => <li key={k}>{x}</li>)}</ul></>}
      {!!c.alternatives?.length && <><h4>Also considered</h4><ul className="plain">{c.alternatives.map((x, k) => <li key={k}>{x}</li>)}</ul></>}
      {c.decided_by && <p className="sub">Decided by {c.decided_by}</p>}
      {c.avoid && <p className="avoid"><b>Avoid:</b> {c.avoid}</p>}
      {c.source && <p className="sub">Source: {c.source}</p>}
      {c.ref && <p className="sub ref">{c.ref.kind}: {c.ref.kind === "url" && safeHref(c.ref.value) ? <a href={safeHref(c.ref.value)} target="_blank" rel="noopener noreferrer">{host(c.ref.value)}</a> : <code>{c.ref.value}</code>}</p>}
      {!!c.aliases?.length && <p className="sub">Also: {c.aliases.join(", ")}</p>}
      {step?.reason && <p className="sub">Blocked: {step.reason}</p>}
      {flags.map((f, k) => <p key={k} className="flag"><b>{f.kind}</b> · {f.by}{f.reason ? `: ${f.reason}` : ""}</p>)}
      {!!c.evidence?.length && (
        <ul className="srcs ev">{c.evidence.map((e, k) => (
          <li key={k} title={e.quote ? `“${e.quote}”` : e.title}>
            {e.kind === "url" && safeHref(e.value) ? <a href={safeHref(e.value)} target="_blank" rel="noopener noreferrer">{host(e.value)}</a> : <span>{e.value.slice(0, 80)}</span>}
            {e.check && <em className={e.check.ok ? "ok" : "bad"}>{e.check.ok ? " ✓" : " ✗"}</em>}
          </li>
        ))}</ul>
      )}
      {!!c.sources?.length && (
        <ul className="srcs">{c.sources.map((s) => <li key={s.url}><a href={safeHref(s.url)} target="_blank" rel="noopener noreferrer" title={s.title}>{host(s.url)}</a></li>)}</ul>
      )}
      {(link || c.author || (flow && acts?.length && onAct)) && (
        <div className="foot">
          {link && <a href={link.href} target="_blank" rel="noopener noreferrer">{link.text}</a>}
          {c.author && <span className="by">by {c.author}</span>}
          {flow && acts?.length && onAct ? <ActMenu card={c} acts={acts} onAct={onAct} /> : null}
        </div>
      )}
    </article>
  );
}

export const CardView = memo(CardViewInner);
