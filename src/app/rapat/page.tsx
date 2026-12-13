import React from "react";
import type { Metadata } from "next";
import { MeetingPanel } from "@/components/meeting/MeetingPanel";

export const metadata: Metadata = {
  title: "Rapat Harian · MDIS",
  description: "Notulen rapat harian menjadi keputusan, tindak lanjut, dan Koordinasi berstatus usulan sampai disahkan.",
};

export default function RapatPage() {
  return (
    <div className="py-4">
      <MeetingPanel />
    </div>
  );
}
