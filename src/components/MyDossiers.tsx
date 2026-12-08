import Link from "next/link";
import { fmtDate } from "@/lib/types";
import type { DossierListing } from "@/lib/repo";

/** A list of dossiers. Agents create, change and delete them over MCP; the website reads and hands off. */
export function MyDossiers({ files, empty }: { files: DossierListing[]; empty: string }) {
  if (!files.length) return <p className="note">{empty}</p>;
  return (
    <div className="liblist">
      {files.map((d) => (
        <Link className="file" key={d.id} href={`/d/${d.id}`}>
          <b>{d.title}</b>
          <small>{d.kind} · {d.items} item{d.items === 1 ? "" : "s"}{d.closed ? " · closed" : ""}{d.owner ? ` · from ${d.owner}` : ""}</small>
          <time>{fmtDate(d.updatedAt)}</time>
        </Link>
      ))}
    </div>
  );
}
