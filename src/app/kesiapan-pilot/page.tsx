import React from "react";
import { PilotReadinessPanel } from "@/components/PilotReadinessPanel";
import { UsabilityAggregate } from "@/components/usability/UsabilityAggregate";

export default function KesiapanPilotPage() {
  return (
    <>
      <PilotReadinessPanel />
      <UsabilityAggregate />
    </>
  );
}