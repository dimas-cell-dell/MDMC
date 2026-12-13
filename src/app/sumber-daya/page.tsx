import React from "react";
import type { Metadata } from "next";
import { ResourceRegistry } from "@/components/resources/ResourceRegistry";

export const metadata: Metadata = {
  title: "Sumber Daya Unit · MDIS",
  description:
    "Registri sumber daya Mode Live yang diisi sendiri oleh unit MDMC: jumlah, status, dan keyakinan. Entri basi dianggap unknown dan tidak dihitung tersedia.",
};

export default function SumberDayaPage() {
  return (
    <div className="py-4">
      <ResourceRegistry />
    </div>
  );
}