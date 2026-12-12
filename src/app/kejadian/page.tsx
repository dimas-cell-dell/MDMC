import type { Metadata } from "next";
import { IncidentDirectoryPanel } from "@/components/directory/IncidentDirectoryPanel";

export const metadata: Metadata = {
  title: "Direktori Kejadian Bencana · MDIS MDMC",
  description:
    "Direktori kejadian bencana nasional & DIY dengan 4 KPI, filter 38 provinsi & 12 bahaya, ekspor CSV, dan arsip persisten hingga 30 hari.",
};

export default function KejadianDirectoryPage() {
  return <IncidentDirectoryPanel />;
}
