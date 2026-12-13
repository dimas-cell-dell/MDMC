import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Masuk — Mode Live · MDIS",
  description: "Masuk untuk melakukan aksi tulis pada Mode Live MDIS. Mode Simulasi tidak memerlukan login.",
};

export default function MasukPage() {
  return (
    <div className="py-6">
      <Suspense fallback={<p className="text-center text-sm text-slate-600">Memuat…</p>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
