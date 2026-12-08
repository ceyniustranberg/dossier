import "server-only";
import { publicUrl } from "./og";

const PAGE_TIMEOUT = 6_000, MAX_REDIRECTS = 3;

/**
 * Fetch a public page's HTML. Redirects are followed by hand so every hop is re-checked with
 * `publicUrl` (no private hosts, no IP literals); the body is cut off after `maxBytes`.
 */
export async function fetchPage(url: string, signal: AbortSignal, opts: { untilHead?: boolean; maxBytes?: number } = {}): Promise<{ html: string; url: string; status: number } | null> {
  const max = opts.maxBytes ?? 1_000_000;
  let at = publicUrl(url);
  for (let hop = 0; at && hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(at, {
      redirect: "manual", signal: AbortSignal.any([signal, AbortSignal.timeout(PAGE_TIMEOUT)]),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; DossierBot/0.2)", Accept: "text/html,application/xhtml+xml,text/plain" },
    });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      await res.body?.cancel();
      at = next ? publicUrl(next, at.href) : null;
      continue;
    }
    if (!res.ok || !/html|text\/plain/i.test(res.headers.get("content-type") ?? "") || !res.body) {
      await res.body?.cancel();
      return res.ok ? null : { html: "", url: at.href, status: res.status };
    }
    const reader = res.body.getReader(), dec = new TextDecoder();
    let html = "";
    while (html.length < max) {
      const { done, value } = await reader.read();
      if (done) break;
      html += dec.decode(value, { stream: true });
      if (opts.untilHead && /<\/head>/i.test(html)) break;
    }
    await reader.cancel().catch(() => {});
    return { html, url: at.href, status: res.status };
  }
  return null;
}

/** Visible text of an HTML page, roughly: scripts, styles and tags out, entities decoded, whitespace collapsed. */
export function pageText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&mdash;|&ndash;/g, "-")
    .replace(/\s+/g, " ").trim();
}

/** Loose match: case, punctuation and whitespace don't matter. */
export const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
