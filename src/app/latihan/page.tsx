import React from "react";
import type { Metadata } from "next";
import { ExercisePanel } from "@/components/exercise/ExercisePanel";

export const metadata: Metadata = {
  title: "Mode Latihan · MDIS",
  description: "Latihan tabletop berpemandu di Mode Simulasi: inject bertahap, jalur keputusan tercatat, dan lembar penilaian otomatis.",
};

export default function LatihanPage() {
  return (
    <div className="py-4">
      <ExercisePanel />
    </div>
  );
}