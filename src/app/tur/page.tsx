import React from "react";
import { Player } from "@/components/tour/Player";

export const metadata = {
  title: 'Tur 20 Bab — "Satu Hari di MDMC DIY" | MDIS',
};

export default function TurPage() {
  return <Player initialBab={1} initialView="chapter" />;
}
