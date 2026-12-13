import React from "react";
import type { Metadata } from "next";
import { PostDisasterWorkspace } from "@/components/postdisaster/PostDisasterWorkspace";

export const metadata: Metadata = {
  title: "Ruang Kerja Pascabencana · MDIS",
  description: "AAR, tindak lanjut berpenanggung jawab jabatan, dan rehabilitasi-rekonstruksi untuk satu insiden.",
};

export default async function ArsipWorkspacePage({ params }: { params: Promise<{ incidentId: string }> }) {
  const { incidentId } = await params;
  return (
    <div className="py-4">
      <PostDisasterWorkspace incidentId={decodeURIComponent(incidentId)} />
    </div>
  );
}