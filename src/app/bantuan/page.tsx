import React from "react";
import type { Metadata } from "next";
import { GuidePanel } from "@/components/guide/GuidePanel";

export const metadata: Metadata = {
  title: "Bantuan · MDIS",
  description: "Misi Terpandu, Cerita Modul 60-90 detik, dan Palet Perintah (Ctrl+K) untuk mempelajari modul MDIS.",
};

export default function BantuanPage() {
  return (
    <div className="py-4">
      <GuidePanel />
    </div>
  );
}
