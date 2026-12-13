import React from "react";
import type { Metadata } from "next";
import { PostDisasterArchive } from "@/components/postdisaster/PostDisasterArchive";

export const metadata: Metadata = {
  title: "Arsip Pascabencana · MDIS",
  description: "After Action Review, tindak lanjut, dan rencana rehabilitasi-rekonstruksi setelah insiden ditutup (Simulasi dan Live terpisah).",
};

export default function ArsipPage() {
  return (
    <div className="py-4">
      <PostDisasterArchive />
    </div>
  );
}