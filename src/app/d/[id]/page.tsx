import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DossierView } from "@/components/DossierView";
import { boardFor, openForWeb } from "@/lib/board";
import { EXAMPLE } from "@/lib/example";
import { EXAMPLE_HANDOVER } from "@/lib/example-handover";

// Links carry their key: keep them out of search engines, whatever the dossier says about itself.
export const metadata: Metadata = { title: "Dossier", robots: { index: false, follow: false } };

export default async function DossierPage({ params, searchParams }: PageProps<"/d/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (id === "example") return <DossierView initial={EXAMPLE_HANDOVER} rev={0} updatedAt={0} example />;
  if (id === "example-research") return <DossierView initial={EXAMPLE} rev={0} updatedAt={0} example />;
  const key = typeof sp.k === "string" ? sp.k : null;
  const r = await openForWeb(id, key);
  if (!r) notFound();
  const board = await boardFor(r.o, r.via, r.signedIn);
  return <DossierView initial={board} rev={r.o.head.rev} updatedAt={r.o.head.updatedAt} linkKey={key ?? undefined} />;
}
