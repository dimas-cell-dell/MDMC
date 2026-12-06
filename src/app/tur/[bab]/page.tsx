import React from "react";
import { notFound } from "next/navigation";
import { Player } from "@/components/tour/Player";

export const metadata = {
  title: 'Tur 20 Bab — "Satu Hari di MDMC DIY" | MDIS',
};

export default async function TurBabPage(props: {
  params: Promise<{ bab: string }>;
}) {
  const { bab: raw } = await props.params;
  const lower = raw.trim().toLowerCase();

  if (lower === "ringkasan" || lower === "summary" || lower === "21") {
    return <Player initialBab={20} initialView="summary" />;
  }

  const parsed = Number.parseInt(lower, 10);
  if (Number.isNaN(parsed) || parsed < 1 || parsed > 20 || String(parsed) !== lower) {
    notFound();
  }

  return <Player initialBab={parsed} initialView="chapter" />;
}
