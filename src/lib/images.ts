import "server-only";
import { previewImage } from "./og";
import { fetchPage } from "./fetch-page";
import type { FoundImage } from "./types";

/** The start of a page's HTML: preview tags live in <head>, so reading stops there. */
const head = (url: string, signal: AbortSignal) => fetchPage(url, signal, { untilHead: true, maxBytes: 400_000 });

/** Preview images for a list of cited pages, fetched in parallel, de-duplicated, best-first. */
export async function imagesFrom(pages: { url: string; title: string }[], max: number, signal: AbortSignal): Promise<FoundImage[]> {
  const found = await Promise.allSettled(pages.map(async (p): Promise<FoundImage | null> => {
    const h = await head(p.url, signal);
    const img = h && previewImage(h.html, h.url);
    return img ? { src: img.src, page: p.url, title: p.title || img.title || new URL(p.url).hostname, alt: img.alt } : null;
  }));
  const seen = new Set<string>(), out: FoundImage[] = [];
  for (const r of found) {
    if (r.status !== "fulfilled" || !r.value || seen.has(r.value.src)) continue;
    seen.add(r.value.src);
    out.push(r.value);
    if (out.length >= max) break;
  }
  return out;
}
