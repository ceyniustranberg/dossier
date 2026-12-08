import "server-only";
import type { Evidence, Item } from "@/core/types";
import { fetchPage, norm, pageText } from "./fetch-page";

export interface CheckResult { ok: boolean; quoteFound: boolean; detail: string; evidence: Evidence[] }

/**
 * Dossier's own look at an item: fetch the pages it cites and, where the writer gave a quote, look
 * for it. A quote found on the page is the only way the server vouches for an item (it then counts
 * as verified); a dead page or a missing quote is flagged for the next reader, nothing more.
 */
export async function checkItem(item: Item, signal: AbortSignal): Promise<CheckResult> {
  const now = Date.now();
  const evidence: Evidence[] = [...(item.evidence ?? [])];
  // The item's own link and sources count as evidence without a quote.
  for (const u of [item.url, ...(item.sources ?? []).map((s) => s.url)]) {
    if (u && !evidence.some((e) => e.kind === "url" && e.value === u)) evidence.push({ kind: "url", value: u });
  }
  const urls = evidence.filter((e) => e.kind === "url").slice(0, 4);
  if (!urls.length) return { ok: false, quoteFound: false, detail: "Nothing to check: the item cites no public page.", evidence: item.evidence ?? [] };

  const looked = await Promise.all(urls.map(async (e) => {
    try {
      const page = await fetchPage(e.value, signal);
      if (!page) return { e, ok: false, found: false, detail: "not an HTML page, or unreachable" };
      if (page.status >= 400) return { e, ok: false, found: false, detail: `HTTP ${page.status}` };
      if (!e.quote) return { e, ok: true, found: false, detail: "page loads" };
      const found = norm(pageText(page.html)).includes(norm(e.quote));
      return { e, ok: true, found, detail: found ? "quote found" : "quote not found on the page" };
    } catch (err) {
      return { e, ok: false, found: false, detail: err instanceof Error && err.name === "TimeoutError" ? "timed out" : "fetch failed" };
    }
  }));

  for (const l of looked) l.e.check = { at: now, ok: l.ok && (!l.e.quote || l.found), detail: l.detail };
  const reachable = looked.filter((l) => l.ok).length;
  const quoted = looked.filter((l) => l.e.quote);
  const quoteFound = looked.some((l) => l.found);
  const ok = reachable > 0 && (!quoted.length || quoteFound);
  const detail = looked.map((l) => `${host(l.e.value)}: ${l.detail}`).join("; ");
  // Keep only the writer's own evidence entries (with their results); item.url and sources stay where they are.
  const own = new Set(item.evidence ?? []);
  return { ok, quoteFound, detail, evidence: evidence.filter((e) => own.has(e)) };
}

function host(u: string) {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u.slice(0, 40); }
}
