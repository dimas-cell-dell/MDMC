import type { Metadata } from "next";
import { SourcesHealthPanel } from "@/components/directory/SourcesHealthPanel";

export const metadata: Metadata = {
  title: "Kesehatan Sumber Data · MDIS MDMC",
  description:
    "Dashboard transparansi kesehatan real-time 18+ feed sumber data kebencanaan MDIS, kebijakan Single-Flight/ETag/Backoff, dan pemisahan status resmi pemerintah vs internal MDMC.",
};

export default function SumberDataPage() {
  return <SourcesHealthPanel />;
}
