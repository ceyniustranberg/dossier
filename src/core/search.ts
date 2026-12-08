import type { Item } from "./types.ts";

/**
 * Keyword search over items, with no model: every query word must appear somewhere in the item;
 * hits in the title count more than hits in the body or elsewhere.
 */

const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^\p{L}\p{N}_]+/u).filter((w) => w.length > 1);

function textOf(i: Item): string {
  return [
    i.body, i.num, i.role, i.note, i.outlet, i.q, i.url, i.avoid, i.source, i.decided_by, i.to, i.ref?.value,
    ...(i.pro ?? []), ...(i.con ?? []), ...(i.criteria ?? []), ...(i.alternatives ?? []), ...(i.aliases ?? []),
    ...(i.items ?? []).map((x) => `${x.when} ${x.what}`), ...(i.evidence ?? []).map((e) => `${e.value} ${e.quote ?? ""}`),
  ].filter(Boolean).join(" ");
}

export interface Hit { item: Item; score: number; snippet: string }

export function searchItems(items: Item[], query: string, opts: { types?: string[]; limit?: number } = {}): Hit[] {
  const q = words(query);
  const out: Hit[] = [];
  for (const item of items) {
    if (item.t === "summary" || (opts.types?.length && !opts.types.includes(item.t))) continue;
    const title = words(item.title ?? ""), rest = words(textOf(item));
    let score = 0, all = true;
    for (const w of q) {
      const inTitle = title.some((t) => t.startsWith(w)), inRest = rest.some((t) => t.startsWith(w));
      if (!inTitle && !inRest) { all = false; break; }
      score += inTitle ? 3 : 1;
    }
    if (!all || (!q.length && !opts.types?.length)) continue;
    const body = textOf(item);
    const at = q.length ? body.toLowerCase().indexOf(q[0]) : -1;
    const snippet = at >= 0 ? body.slice(Math.max(0, at - 60), at + 140) : body.slice(0, 200);
    out.push({ item, score, snippet: snippet.replace(/\s+/g, " ").trim() });
  }
  return out.sort((a, b) => b.score - a.score || (a.item.rev ?? 0) - (b.item.rev ?? 0)).slice(0, opts.limit ?? 20);
}
