import React from "react";
import type { Metadata } from "next";
import { UnitInboxPanel } from "@/components/notices/UnitInboxPanel";

export const metadata: Metadata = {
  title: "Kotak Masuk Unit · MDIS",
  description:
    "Notifikasi pengerahan QRD yang dialamatkan ke unit akun Anda: Koordinasi MDMC, tembusan Pimpinan, dan penerusan lewat Jalur Pimpinan (PDM → PCM → PRM).",
};

export default function KotakMasukPage() {
  return <UnitInboxPanel />;
}
