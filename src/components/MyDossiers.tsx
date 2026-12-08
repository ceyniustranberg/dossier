import Link from "next/link";
import { fmtDate } from "@/lib/types";
import type { DossierListing } from "@/lib/repo";

/** A list of dossiers. Agents create, change and delete them over MCP; the website reads and hands off. */
export function MyDossiers({ files, empty }: { files: DossierListing[]; empty: string }) {
  if (!files.length) return <p className="note">{empty}</p>;
  return (
    <div className="liblist">
      {files.map((d) => (
        <div className="file" key={d.id}>
          <div className="t">
            <b>{d.title}</b>
            <small>{d.kind} · {fmtDate(d.updatedAt)} · {d.items} item{d.items === 1 ? "" : "s"}{d.closed ? " · closed" : ""}{d.owner ? ` · from ${d.owner}` : ""}</small>
          </div>
          <Link href={`/d/${d.id}`}>Open</Link>
        </div>
      ))}
    </div>
  );
}
