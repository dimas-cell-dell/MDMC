import React, { Suspense } from "react";
import { FieldReportPanel } from "@/components/FieldReportPanel";

export default function FieldPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
          Memuat formulir laporan lapangan...
        </div>
      }
    >
      <FieldReportPanel />
    </Suspense>
  );
}
