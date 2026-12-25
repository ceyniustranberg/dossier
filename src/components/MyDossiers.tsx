import Link from "next/link";
import { fmtDate } from "@/lib/types";

interface File { id: string; title: string; createdAt: number; cards: number }

/** The signed-in user's dossiers. Read-only: the agent creates, changes and deletes them over MCP. */
export function MyDossiers({ files }: { files: File[] }) {
  if (!files.length) return <p className="note">No dossiers yet. Once your agent is connected, ask it for one.</p>;
  return (
    <div className="liblist">
      {files.map((d) => (
        <div className="file" key={d.id}>
          <div className="t"><b>{d.title}</b><small>{fmtDate(d.createdAt)} · {d.cards} cards</small></div>
          <Link href={`/d/${d.id}`}>Open</Link>
        </div>
      ))}
    </div>
  );
}
