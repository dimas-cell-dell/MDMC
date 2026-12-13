import React from "react";
import type { Metadata } from "next";
import { NotificationCenter } from "@/components/notify/NotificationCenter";

export const metadata: Metadata = {
  title: "Notifikasi Relawan · MDIS",
  description:
    "Kotak keluar notifikasi Koordinasi MDMC, persetujuan penerima, dan kanal (Web Push; Telegram/WhatsApp opsional). Mode DRY_RUN bawaan tidak mengirim pesan.",
};

export default function NotifikasiPage() {
  return (
    <div className="py-4">
      <NotificationCenter />
    </div>
  );
}
