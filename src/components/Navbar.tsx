"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Archive,
  BellRing,
  Inbox,
  Layers,
  BookOpen,
  Building2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Compass,
  Database,
  FileText,
  FlaskConical,
  GraduationCap,
  GitBranch,
  HandCoins,
  HeartHandshake,
  LogIn,
  LifeBuoy,
  LogOut,
  Megaphone,
  Mountain,
  Newspaper,
  PlayCircle,
  Radar,
  Radio,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { useAppMode } from "@/contexts/AppModeContext";
import { shouldShowTourNavItem } from "@/lib/radar/commandHelpers";
import type { RoleId } from "@/lib/auth/roles";

interface DropdownItem {
  href: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
}

interface DropdownGroup {
  id: "direktori" | "tata-kelola" | "lapangan" | "laporan";
  label: string;
  items: readonly DropdownItem[];
}

const DROPDOWN_GROUPS: readonly DropdownGroup[] = [
  {
    id: "direktori",
    label: "Direktori",
    items: [
      {
        href: "/kejadian",
        label: "Direktori Bencana",
        description: "4 KPI, filter 38 provinsi & 12 bahaya, CSV",
        icon: Database,
      },
      {
        href: "/gunung-api",
        label: "Gunung Api & VAAC",
        description: "Profil Merapi, 45 gunung PVMBG, buletin VAAC",
        icon: Mountain,
      },
      {
        href: "/sumber-data",
        label: "Sumber Data",
        description: "Status real-time seluruh sumber & Single-Flight",
        icon: Activity,
      },
    ],
  },
  {
    id: "tata-kelola",
    label: "Tata Kelola",
    items: [
      {
        href: "/aturan",
        label: "Pustaka Aturan",
        description: "Korpus aturan, kutipan, & konflik SK264",
        icon: BookOpen,
      },
      {
        href: "/jalur",
        label: "Dua Jalur",
        description: "Koordinasi MDMC vs. Instruksi Pimpinan",
        icon: GitBranch,
      },
      {
        href: "/posko",
        label: "Posko & Draf",
        description: "Poskor/Posyan, relawan, & DOCX/PDF",
        icon: Building2,
      },
      {
        href: "/privasi",
        label: "Privasi Data",
        description: "Data pribadi Mode Live, retensi, & hak subjek",
        icon: ShieldCheck,
      },
    ],
  },
  {
    id: "lapangan",
    label: "Lapangan",
    items: [
      {
        href: "/field",
        label: "Laporan Relawan",
        description: "Input lapangan luring & verifikasi",
        icon: Send,
      },
      {
        href: "/notifikasi",
        label: "Notifikasi Relawan",
        description: "Kotak keluar, persetujuan & kanal",
        icon: BellRing,
      },
      {
        href: "/kotak-masuk",
        label: "Kotak Masuk Unit",
        description: "Notifikasi pengerahan QRD untuk unit akun",
        icon: Inbox,
      },
      {
        href: "/sumber-daya",
        label: "Sumber Daya Unit",
        description: "Registri kapasitas Live & kedaluwarsa",
        icon: Layers,
      },
      {
        href: "/uji-pengguna",
        label: "Uji Pengguna",
        description: "Tugas berwaktu & kuesioner SUS (anonim)",
        icon: ClipboardCheck,
      },
      {
        href: "/latihan",
        label: "Mode Latihan",
        description: "Tabletop berpemandu (Simulasi)",
        icon: GraduationCap,
      },
      {
        href: "/arsip",
        label: "Arsip Pascabencana",
        description: "AAR, tindak lanjut & rehabilitasi-rekonstruksi",
        icon: Archive,
      },
      {
        href: "/asesmen",
        label: "Asesmen I–X",
        description: "Kaji cepat 3–12 jam & kondisi AUM",
        icon: ClipboardList,
      },
      {
        href: "/qrd",
        label: "Radio & Sinyal Putus",
        description: "QRD ≤ 5 dtk & naskah ORARI/RAPI",
        icon: Zap,
      },
    ],
  },
  {
    id: "laporan",
    label: "Laporan & Dana",
    items: [
      {
        href: "/briefing",
        label: "Briefing Pagi",
        description: "Ringkasan harian bersumber & Tanya Data",
        icon: Newspaper,
      },
      {
        href: "/rapat",
        label: "Rapat Harian",
        description: "Notulen, tindak lanjut, & Koordinasi",
        icon: ClipboardList,
      },
      {
        href: "/laporan-warga",
        label: "Laporan Warga",
        description: "Suara & foto menjadi tiket dan klaster",
        icon: Megaphone,
      },
      {
        href: "/bantuan",
        label: "Bantuan & Cerita Modul",
        description: "Misi terpandu, cerita modul, Ctrl+K",
        icon: LifeBuoy,
      },
      {
        href: "/sitrep",
        label: "SITREP A–L",
        description: "Laporan harian & versi WA ≤ 1.500 kar",
        icon: FileText,
      },
      {
        href: "/lazismu",
        label: "Lazismu",
        description: "Donasi, logistik, & laporan publik",
        icon: HandCoins,
      },
      {
        href: "/meal",
        label: "MEAL & Hoaks",
        description: "Suara warga (Fikih) & klarifikasi isu",
        icon: HeartHandshake,
      },
    ],
  },
] as const;

const TIER_LABELS: Record<string, string> = {
  pusat: "Tingkat Pusat (PP / MDMC PP)",
  wilayah: "Tingkat Wilayah (PWM DIY / MDMC DIY / Lazismu / AUM)",
  daerah: "Tingkat Daerah (PDM & MDMC Sleman / Bantul)",
  cabang: "Tingkat Cabang (PCM)",
  ranting: "Tingkat Ranting (PRM)",
};

export function Navbar() {
  const { activeRole, switchRole, isSwitchingRole, roles, session, authConfigured, sessionReady, logout } = useMdis();
  const { mode: appMode, setMode: setAppMode, isOnline } = useAppMode();
  const pathname = usePathname();

  const [openDropdown, setOpenDropdown] = useState<DropdownGroup["id"] | null>(null);
  const navContainerRef = useRef<HTMLDivElement | null>(null);

  const isLiveMode = appMode === "live";
  // N21-2: pada Mode Live, peran efektif = peran akun yang masuk (sama dengan yang ditegakkan server).
  const hasLiveSession = isLiveMode && session !== null;
  const showLoginLink = isLiveMode && sessionReady && authConfigured && session === null && pathname !== "/masuk";
  const showTourMenu = shouldShowTourNavItem(appMode);

  const groupedRoles = useMemo(() => {
    const order = ["pusat", "wilayah", "daerah", "cabang", "ranting"] as const;
    return order.map((tier) => ({
      tier,
      label: TIER_LABELS[tier],
      items: roles.filter((r) => r.tier === tier),
    }));
  }, [roles]);

  // Tutup dropdown saat berpindah rute
  useEffect(() => {
    setOpenDropdown(null);
  }, [pathname]);

  // Tutup dropdown saat klik di luar atau tekan Escape
  useEffect(() => {
    if (!openDropdown) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (
        navContainerRef.current &&
        !navContainerRef.current.contains(ev.target as Node)
      ) {
        setOpenDropdown(null);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setOpenDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openDropdown]);

  return (
    <header
      data-testid="app-header"
      data-app-mode={appMode}
      className={`sticky top-0 z-30 border-b backdrop-blur-md transition-colors ${
        isLiveMode
          ? "border-emerald-500/25 bg-[#060A13] text-[#F8FAFC]"
          : "border-amber-400/55 bg-[#0B1222] text-[#F8FAFC]"
      }`}
    >
      {/* Baris Tunggal Utama (56px) */}
      <div
        ref={navContainerRef}
        className="mx-auto flex min-h-14 max-w-[1640px] flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-1 sm:px-4"
      >
        {/* Kiri: Brand + Status Mode */}
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-lg shadow-sm ${
              isLiveMode
                ? "bg-gradient-to-br from-[#10B981] to-[#059669] text-slate-950 shadow-emerald-500/30"
                : "bg-gradient-to-br from-[#F59E0B] to-amber-500 text-slate-950 shadow-amber-500/30"
            }`}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-extrabold tracking-tight text-white">
                MDIS
              </span>
              {isLiveMode ? (
                <span
                  data-testid="live-mode-indicator"
                  className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-emerald-300"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  LIVE
                </span>
              ) : (
                <span
                  data-testid="sim-mode-indicator"
                  className="hidden sm:inline-flex items-center gap-1 rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-slate-950"
                >
                  <FlaskConical className="h-2.5 w-2.5" aria-hidden="true" />
                  SIMULASI
                </span>
              )}
            </div>
            <span className="hidden xl:block text-[10px] text-slate-400">
              MDMC · LRB PP Muhammadiyah
            </span>
          </div>
        </Link>

        {/* Tengah: Navigasi 1 Baris Bersih */}
        <nav
          aria-label="Navigasi Utama MDIS"
          data-testid="main-navbar"
          className="flex flex-wrap items-center gap-0.5 sm:gap-1"
        >
          {/* 1. Peta Radar */}
          <Link
            href="/"
            data-testid="nav-peta-radar"
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
              pathname === "/"
                ? isLiveMode
                  ? "bg-[#10B981] text-slate-950 font-bold shadow-xs shadow-emerald-500/25"
                  : "bg-[#F59E0B] text-slate-950 font-bold shadow-xs shadow-amber-500/25"
                : "text-slate-200 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Radar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Peta Radar</span>
          </Link>

          {/* 2-4. Dropdowns: Tata Kelola, Lapangan, Laporan & Dana */}
          {DROPDOWN_GROUPS.map((group) => {
            const isGroupActive = group.items.some((item) =>
              pathname.startsWith(item.href)
            );
            const isOpen = openDropdown === group.id;
            return (
              <div key={group.id} className="relative">
                <button
                  type="button"
                  data-testid={`nav-dropdown-${group.id}`}
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  onClick={() =>
                    setOpenDropdown((prev) => (prev === group.id ? null : group.id))
                  }
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                    isGroupActive || isOpen
                      ? isLiveMode
                        ? "bg-white/15 text-white"
                        : "bg-indigo-800 text-amber-200"
                      : "text-slate-200 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={`h-3 w-3 transition-transform ${
                      isOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {isOpen && (
                  <div
                    role="menu"
                    data-testid={`nav-menu-${group.id}`}
                    className="absolute left-0 top-full z-40 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-xl"
                  >
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = pathname.startsWith(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          role="menuitem"
                          onClick={() => setOpenDropdown(null)}
                          className={`flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-xs transition ${
                            active
                              ? "bg-emerald-50 text-emerald-950 font-semibold"
                              : "text-slate-800 hover:bg-slate-100"
                          }`}
                        >
                          <Icon
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              active ? "text-emerald-700" : "text-slate-500"
                            }`}
                            aria-hidden="true"
                          />
                          <div>
                            <div className="font-semibold leading-tight">
                              {item.label}
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-500 leading-snug">
                              {item.description}
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* 5. Kesiapan Pilot */}
          <Link
            href="/kesiapan-pilot"
            data-testid="nav-kesiapan-pilot"
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
              pathname.startsWith("/kesiapan-pilot")
                ? isLiveMode
                  ? "bg-emerald-700 text-white shadow-xs"
                  : "bg-amber-400 text-slate-950 shadow-xs"
                : "text-slate-200 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Kesiapan Pilot</span>
            <span className="lg:hidden">Pilot</span>
          </Link>

          {/* 6. Tur 20 Bab — HANYA DIRENDER SAAT MODE SIMULASI (TIDAK ADA DI DOM SAAT MODE LIVE) */}
          {showTourMenu && (
            <Link
              href="/tur"
              data-testid="nav-tur-20-bab"
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-extrabold transition ${
                pathname.startsWith("/tur")
                  ? "bg-amber-400 text-slate-950 shadow-sm ring-1 ring-amber-200"
                  : "bg-amber-400/20 text-amber-200 border border-amber-400/50 hover:bg-amber-400 hover:text-slate-950"
              }`}
            >
              <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tur 20 Bab</span>
            </Link>
          )}
        </nav>

        {/* Kanan: Koneksi + Sakelar Live <-> Simulasi + Role Switcher */}
        <div className="flex shrink-0 items-center gap-2">
          {isLiveMode && (
            <span
              data-testid="connection-status-badge"
              className={`hidden 2xl:inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                isOnline
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                  : "border-amber-400/40 bg-amber-500/15 text-amber-200"
              }`}
            >
              {isOnline ? (
                <>
                  <Wifi className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                  Wi-Fi
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3 text-amber-300" aria-hidden="true" />
                  Luring
                </>
              )}
            </span>
          )}

          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("mdis:open-palette"))}
            aria-label="Buka Palet Perintah (Ctrl+K)"
            title="Palet Perintah (Ctrl+K)"
            data-testid="palette-open-btn"
            className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-md border border-white/15 bg-black/30 px-1.5 text-slate-200 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <div
            role="group"
            aria-label="Sakelar Mode Aplikasi"
            className="inline-flex rounded-lg border border-white/15 bg-black/30 p-0.5"
          >
            <button
              type="button"
              onClick={() => setAppMode("live")}
              aria-pressed={isLiveMode}
              aria-label="Mode Pantau Live"
              data-testid="mode-switch-live"
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                isLiveMode
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "text-slate-300 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Radio className="h-3 w-3" aria-hidden="true" />
              <span>Live</span>
            </button>
            <button
              type="button"
              onClick={() => setAppMode("simulation")}
              aria-pressed={!isLiveMode}
              aria-label="Mode Simulasi DIY"
              data-testid="mode-switch-simulasi"
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                !isLiveMode
                  ? "bg-amber-400 text-slate-950 shadow-sm font-bold"
                  : "text-slate-300 hover:bg-white/10 hover:text-white"
              }`}
            >
              <FlaskConical className="h-3 w-3" aria-hidden="true" />
              <span>Simulasi</span>
            </button>
          </div>

          {hasLiveSession && session ? (
            <div
              data-testid="session-chip"
              className="flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1"
            >
              <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
              <span
                data-testid="session-chip-label"
                title={`${session.user.displayName} — ${session.user.jabatan} (${session.user.unit}) · sesi login Mode Live`}
                className="max-w-[120px] truncate text-[11px] font-medium text-white xl:max-w-[230px]"
              >
                {session.user.displayName}
                <span className="hidden text-emerald-200 xl:inline"> · {session.user.jabatan}</span>
              </span>
              <button
                type="button"
                data-testid="btn-logout"
                onClick={() => void logout()}
                className="inline-flex min-h-[28px] items-center gap-1 rounded bg-white/10 px-2 text-[11px] font-semibold text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <LogOut className="h-3 w-3" aria-hidden="true" />
                Keluar
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              {showLoginLink ? (
                <Link
                  href={`/masuk?next=${encodeURIComponent(pathname)}`}
                  data-testid="link-masuk"
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-emerald-400/50 bg-emerald-500/15 px-2 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <LogIn className="h-3 w-3" aria-hidden="true" />
                  Masuk
                </Link>
              ) : null}
              <label htmlFor="mdis-role-switcher" className="sr-only">
                Pilih Peran Aktif MDIS
              </label>
              <UserCheck
                className="hidden xl:block h-3.5 w-3.5 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <select
                id="mdis-role-switcher"
                data-testid="role-switcher"
                value={activeRole.id}
                disabled={isSwitchingRole}
                title={
                  isLiveMode
                    ? "Peran demo hanya mengatur tampilan. Aksi tulis pada Mode Live memerlukan masuk (login)."
                    : undefined
                }
                onChange={(e) => {
                  void switchRole(e.target.value as RoleId);
                }}
                className="max-w-[165px] xl:max-w-[215px] rounded-md border border-white/20 bg-slate-800/90 px-2 py-1 text-[11px] font-medium text-white shadow-xs focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
              >
                {groupedRoles.map((group) => (
                  <optgroup key={group.tier} label={group.label}>
                    {group.items.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.jabatan} — {role.unit}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Mode Isolation Banner Tipis & Kontras */}
      {isLiveMode ? (
        <div
          data-testid="banner-live-mode"
          className="border-t border-emerald-500/30 bg-gradient-to-r from-[#061816] via-[#07211d] to-[#081b26] px-3 py-1 text-[11px] text-emerald-100"
        >
          <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse" />
              <strong>MODE LIVE · MULTI-SUMBER</strong> — BMKG TEWS, Radar RainViewer, Berita Bencana, Relawan &amp; OSINT. Data simulasi fiktif disembunyikan.
            </span>
            <span className="rounded border border-cyan-400/40 bg-cyan-950/70 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
              Status Resmi ≠ Internal MDMC (usulan)
            </span>
          </div>
        </div>
      ) : (
        <div
          data-testid="banner-simulation-mode"
          className="border-t border-amber-400 bg-gradient-to-r from-[#F59E0B] via-amber-400 to-[#F59E0B] px-3 py-1 text-[11px] text-slate-950"
        >
          <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-extrabold">
              <FlaskConical className="h-3.5 w-3.5 text-indigo-950" aria-hidden="true" />
              MODE SIMULASI · DATA FIKTIF — DATA LIVE DINONAKTIFKAN
              <span className="hidden md:inline font-semibold text-slate-900">
                · Katalog 7 Bencana DIY &amp; Skenario 7 Des 2026 (Seed 2026)
              </span>
            </span>
            <button
              type="button"
              data-testid="banner-back-to-live"
              onClick={() => setAppMode("live")}
              className="rounded bg-indigo-950 px-2.5 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-indigo-900 transition"
            >
              Kembali ke Mode Live
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
