import React, { Suspense } from "react";
import type { Metadata } from "next";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { MdisProvider } from "@/components/shell/MdisProvider";
import { AppShell } from "@/components/shell/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "MDIS — MDMC Disaster Intelligence System",
  description:
    "Sistem Intelijen Kebencanaan & Komando Respons Cepat MDMC / LRB PP Muhammadiyah (Pilot DIY → 38 PWM).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body>
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
              Memuat MDIS...
            </div>
          }
        >
          <AppModeProvider>
            <MdisProvider>
              <AppShell>{children}</AppShell>
            </MdisProvider>
          </AppModeProvider>
        </Suspense>
      </body>
    </html>
  );
}
