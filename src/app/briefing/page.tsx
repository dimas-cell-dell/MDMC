import React from "react";
import type { Metadata } from "next";
import { BriefingPanel } from "@/components/briefing/BriefingPanel";

export const metadata: Metadata = {
  title: "Briefing Pagi · MDIS",
  description: "Briefing pagi Ketua MDMC yang disusun otomatis dan bersumber, dengan Tanya Data berbasis aturan.",
};

export default function BriefingPage() {
  return (
    <div className="py-4">
      <BriefingPanel />
    </div>
  );
}
