import type { Metadata } from "next";
import { IncidentDetailPanel } from "@/components/directory/IncidentDetailPanel";

export const metadata: Metadata = {
  title: "Detail & Kronologi Kejadian · MDIS MDMC",
  description:
    "Detail kejadian bencana, pemisahan status resmi pemerintah vs internal MDMC, pratinjau ShakeMap BMKG, Ground Check relawan, linimasa kronologi persisten, dan panduan evakuasi.",
};

export default async function KejadianDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id ?? "").trim();
  return <IncidentDetailPanel incidentId={decodedId} />;
}
