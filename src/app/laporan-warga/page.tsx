import React from "react";
import type { Metadata } from "next";
import { CitizenReportPanel } from "@/components/citizen/CitizenReportPanel";

export const metadata: Metadata = {
  title: "Laporan Warga · MDIS",
  description: "Formulir publik ramah ponsel untuk laporan warga (teks, suara, foto) yang menjadi tiket, klaster, dan penugasan ground check.",
};

export default function LaporanWargaPage() {
  return (
    <div className="py-4">
      <CitizenReportPanel />
    </div>
  );
}
