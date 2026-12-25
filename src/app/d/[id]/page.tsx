import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DossierView } from "@/components/DossierView";
import { EXAMPLE } from "@/lib/example";
import { loadDossier } from "@/lib/repo";

// Unlisted links: keep them out of search engines, whatever the dossier says about itself.
export const metadata: Metadata = { title: "Dossier", robots: { index: false, follow: false } };

export default async function DossierPage({ params, searchParams }: PageProps<"/d/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const view = sp.view === "map" ? "map" : "read";
  if (id === "example") return <DossierView initial={EXAMPLE} rev={0} updatedAt={0} example view={view} />;
  const loaded = await loadDossier(id);
  if (!loaded) notFound();
  return <DossierView initial={loaded.dossier} rev={loaded.rev} updatedAt={loaded.updatedAt} view={view} />;
}
