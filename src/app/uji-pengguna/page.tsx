import React from "react";
import type { Metadata } from "next";
import { UsabilityStudy } from "@/components/usability/UsabilityStudy";

export const metadata: Metadata = {
  title: "Uji Pengguna · MDIS",
  description: "Sesi uji pengguna anonim: skrip tugas dengan pencatat waktu dan kuesioner SUS 10 butir.",
};

export default function UjiPenggunaPage() {
  return (
    <div className="py-4">
      <UsabilityStudy />
    </div>
  );
}