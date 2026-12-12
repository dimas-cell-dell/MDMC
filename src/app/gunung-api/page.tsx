import type { Metadata } from "next";
import { VolcanoDirectoryPanel } from "@/components/directory/VolcanoDirectoryPanel";

export const metadata: Metadata = {
  title: "Direktori Gunung Api & Darwin VAAC · MDIS MDMC",
  description:
    "Status resmi PVMBG/MAGMA Indonesia untuk 45 gunung api aktif (prioritas Gunung Merapi DIY–Jateng) serta riwayat buletin sebaran abu vulkanik Darwin VAAC.",
};

export default function GunungApiPage() {
  return <VolcanoDirectoryPanel />;
}
