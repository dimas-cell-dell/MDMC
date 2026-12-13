import type { Metadata } from "next";
import { SourcesHealthPanel } from "@/components/directory/SourcesHealthPanel";
import { summarizeRegistry } from "@/lib/live/sourceRegistry";

// Jumlah sumber dibaca dari registri sumber tunggal (N20-4), bukan angka tetap.
const registry = summarizeRegistry();

export const metadata: Metadata = {
  title: "Kesehatan Sumber Data · MDIS MDMC",
  description: `Dashboard transparansi kesehatan real-time ${registry.tersedia} sumber data kebencanaan MDIS (adaptor resmi, media lokal & nasional, siaran pers BPBD, dan kanal Persyarikatan), kebijakan Single-Flight/ETag/Backoff, sumber yang tidak tersedia, dan pemisahan status resmi pemerintah vs internal MDMC.`,
};

export default function SumberDataPage() {
  return <SourcesHealthPanel />;
}
