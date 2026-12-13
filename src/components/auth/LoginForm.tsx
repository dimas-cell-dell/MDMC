"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, LogIn, LogOut, ShieldCheck } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { sanitizeNextPath } from "@/lib/auth/nextPath";

type Phase = "login" | "change";

interface ApiError {
  error?: string;
  code?: string;
  retryAfterSeconds?: number;
}

const MIN_NEW_PASSWORD = 12;

const inputClass =
  "mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm focus:border-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";
const primaryButtonClass =
  "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white transition hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButtonClass =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2";

function formatWait(seconds: number | undefined): string {
  if (!seconds || seconds <= 0) return "";
  if (seconds < 90) return ` Coba lagi dalam ${seconds} detik.`;
  return ` Coba lagi dalam ${Math.ceil(seconds / 60)} menit.`;
}

/**
 * Formulir masuk Mode Live (N21-2). Hanya Mode Live yang memerlukan login; Mode Simulasi tetap tanpa login.
 * Kata sandi sekali pakai (akun baru / setel ulang admin) memaksa langkah ganti kata sandi sebelum lanjut.
 */
export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams?.get("next"));
  const { session, authConfigured, sessionReady, refreshSession, logout } = useMdis();

  const [phase, setPhase] = useState<Phase>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function readError(res: Response): Promise<string> {
    try {
      const body = (await res.json()) as ApiError;
      return `${body.error ?? "Permintaan gagal."}${res.status === 423 || res.status === 429 ? formatWait(body.retryAfterSeconds) : ""}`;
    } catch {
      return "Permintaan gagal. Periksa koneksi lalu coba lagi.";
    }
  }

  async function onLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        setError(await readError(res));
        return;
      }
      const body = (await res.json()) as { mustChangePassword?: boolean };
      await refreshSession();
      if (body.mustChangePassword) {
        setPhase("change");
        return;
      }
      setPassword("");
      router.replace(nextPath);
    } catch {
      setError("Tidak dapat menghubungi server. Periksa koneksi lalu coba lagi.");
    } finally {
      setPending(false);
    }
  }

  async function onChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (newPassword.length < MIN_NEW_PASSWORD) {
      setError(`Kata sandi baru minimal ${MIN_NEW_PASSWORD} karakter.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak sama.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword: password, newPassword }),
      });
      if (!res.ok) {
        setError(await readError(res));
        return;
      }
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await refreshSession();
      router.replace(nextPath);
    } catch {
      setError("Tidak dapat menghubungi server. Periksa koneksi lalu coba lagi.");
    } finally {
      setPending(false);
    }
  }

  async function onLogout() {
    await logout();
    setPhase("login");
    setError(null);
  }

  // Sesi dengan kata sandi sekali pakai (mis. muat ulang halaman setelah masuk) tetap diarahkan ke langkah ganti.
  const mustChange = phase === "change" || session?.mustChangePassword === true;
  const alreadySignedIn = session !== null && !mustChange;

  return (
    <div className="mx-auto w-full max-w-md" data-testid="login-page">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-white">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-extrabold leading-tight text-slate-950">Masuk — Mode Live</h1>
            <p className="text-xs text-slate-600">Hanya aksi tulis pada Mode Live yang memerlukan login.</p>
          </div>
        </div>

        {!sessionReady ? (
          <p className="mt-6 text-sm text-slate-600" role="status">
            Memeriksa sesi…
          </p>
        ) : !authConfigured ? (
          <div
            data-testid="login-not-configured"
            role="alert"
            className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
          >
            Login belum dikonfigurasi di server ini (<code>MDIS_SESSION_SECRET</code> belum diatur). Mode Simulasi tetap
            dapat dipakai tanpa login.
          </div>
        ) : alreadySignedIn && session ? (
          <div data-testid="login-already" className="mt-6 space-y-3">
            <p className="text-sm text-slate-800">
              Anda sudah masuk sebagai <strong>{session.user.displayName}</strong> — {session.user.jabatan} (
              {session.user.unit}).
            </p>
            <div className="flex flex-wrap gap-2">
              <Link href={nextPath} data-testid="login-continue" className={secondaryButtonClass}>
                Lanjutkan
              </Link>
              <button type="button" data-testid="login-logout" onClick={() => void onLogout()} className={secondaryButtonClass}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Keluar
              </button>
            </div>
          </div>
        ) : mustChange ? (
          <form data-testid="login-change-form" onSubmit={(e) => void onChangePassword(e)} className="mt-6 space-y-4" noValidate>
            <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
              Kata sandi sekali pakai Anda wajib diganti sebelum melanjutkan. Pilih kata sandi baru minimal{" "}
              {MIN_NEW_PASSWORD} karakter yang tidak dipakai di tempat lain.
            </p>
            <div>
              <label htmlFor="login-current-password" className="text-sm font-semibold text-slate-900">
                Kata sandi saat ini (sekali pakai)
              </label>
              <input
                id="login-current-password"
                data-testid="login-current-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            <div>
              <label htmlFor="login-new-password" className="text-sm font-semibold text-slate-900">
                Kata sandi baru
              </label>
              <input
                id="login-new-password"
                data-testid="login-new-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            <div>
              <label htmlFor="login-confirm-password" className="text-sm font-semibold text-slate-900">
                Ulangi kata sandi baru
              </label>
              <input
                id="login-confirm-password"
                data-testid="login-confirm-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                data-testid="login-show-password-change"
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
                className="h-4 w-4"
              />
              Tampilkan kata sandi
            </label>
            {error ? (
              <p data-testid="login-error" role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
                {error}
              </p>
            ) : null}
            <button type="submit" data-testid="login-change-submit" disabled={pending} className={primaryButtonClass}>
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              {pending ? "Menyimpan…" : "Simpan kata sandi baru"}
            </button>
            <button type="button" data-testid="login-change-logout" onClick={() => void onLogout()} className={secondaryButtonClass}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Keluar
            </button>
          </form>
        ) : (
          <form data-testid="login-form" onSubmit={(e) => void onLogin(e)} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="login-username" className="text-sm font-semibold text-slate-900">
                Nama pengguna
              </label>
              <input
                id="login-username"
                data-testid="login-username"
                type="text"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            <div>
              <label htmlFor="login-password" className="text-sm font-semibold text-slate-900">
                Kata sandi
              </label>
              <input
                id="login-password"
                data-testid="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                data-testid="login-show-password"
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
                className="h-4 w-4"
              />
              Tampilkan kata sandi
            </label>
            {error ? (
              <p data-testid="login-error" role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              data-testid="login-submit"
              disabled={pending || username.trim().length === 0 || password.length === 0}
              className={primaryButtonClass}
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {pending ? "Memeriksa…" : "Masuk"}
            </button>
          </form>
        )}
      </div>

      <p className="mt-4 text-xs leading-relaxed text-slate-600">
        Akun dibuat oleh admin pusat; kata sandi disimpan hanya sebagai hash dan tidak pernah ditampilkan kembali. Peran demo
        (sakelar di bilah atas) hanya untuk Mode Simulasi dan tidak memberi akses tulis ke data Live.
      </p>
    </div>
  );
}
