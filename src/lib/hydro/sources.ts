/**
 * N22-1 — status sumber hidrologi & cuaca (prosedur wajib L4: bukti akses tanpa API key atau `tidak_tersedia`).
 * Sengaja terpisah dari `src/lib/live/sourceRegistry.ts` (registri berita/otoritas N20-4) agar daftar tersebut tidak
 * berubah; tampil pada panel Pemantauan Dini. `verifiedAt` = tanggal probe respons nyata.
 */
export interface HydroSourceStatus {
  id: string;
  name: string;
  provider: string;
  availability: "tersedia" | "tidak_tersedia";
  /** Apa yang diberikan sumber ini (tersedia) atau alasan nyata (tidak tersedia). */
  note: string;
  url: string;
  verifiedAt: string;
  requiresKey: false;
}

export const HYDRO_SOURCES: readonly HydroSourceStatus[] = [
  {
    id: "open_meteo_precip",
    name: "Open-Meteo — curah hujan per jam (analisis model)",
    provider: "Open-Meteo",
    availability: "tersedia",
    note: "JSON tanpa API key (HTTP 200). Hujan hasil model numerik per titik acuan DAS — BUKAN pembacaan pos hujan. Dihitung kumulatif 1/3/6 jam.",
    url: "https://api.open-meteo.com/v1/forecast",
    verifiedAt: "2026-12-13",
    requiresKey: false,
  },
  {
    id: "open_meteo_flood",
    name: "Open-Meteo Flood — debit sungai model (GloFAS)",
    provider: "Open-Meteo / Copernicus GloFAS",
    availability: "tersedia",
    note: "JSON tanpa API key (HTTP 200). Debit model harian pada sel grid terdekat (±5 km) — BUKAN tinggi muka air pos duga air dan tidak memiliki ambang resmi.",
    url: "https://flood-api.open-meteo.com/v1/flood",
    verifiedAt: "2026-12-13",
    requiresKey: false,
  },
  {
    id: "bmkg_nowcast",
    name: "BMKG — peringatan dini cuaca (CAP nowcast)",
    provider: "BMKG",
    availability: "tersedia",
    note: "RSS/CAP resmi tanpa API key; adaptor N-lama. Tampil pada kolom Status Resmi, tidak pernah disalin ke status internal.",
    url: "https://www.bmkg.go.id/alerts/nowcast/id",
    verifiedAt: "2026-12-13",
    requiresKey: false,
  },
  {
    id: "bbws_serayu_opak_tma",
    name: "BBWS Serayu-Opak — pos duga air / tinggi muka air (TMA)",
    provider: "Kementerian PU (BBWS Serayu-Opak)",
    availability: "tidak_tersedia",
    note: "Tidak terbukti ada feed mesin tanpa API key: situs sda.pu.go.id hanya halaman HTML dan berkas PDF tabel harian; domain bbwsso.pu.go.id dan hidrologi.pu.go.id tidak dapat di-resolve. Tidak dikarang dan tidak di-scrape.",
    url: "https://sda.pu.go.id",
    verifiedAt: "2026-12-13",
    requiresKey: false,
  },
  {
    id: "pos_hujan_pu",
    name: "Pos curah hujan (PUPR/BBWS)",
    provider: "Kementerian PU",
    availability: "tidak_tersedia",
    note: "Tidak ditemukan API publik tanpa kunci untuk pos hujan DAS DIY; yang terbukti hanya hujan model Open-Meteo (berlabel analisis model).",
    url: "https://sda.pu.go.id",
    verifiedAt: "2026-12-13",
    requiresKey: false,
  },
  {
    id: "bpptkg_merapi",
    name: "BPPTKG — aktivitas Merapi (data hidrometeorologi/lahar)",
    provider: "BPPTKG (Badan Geologi)",
    availability: "tidak_tersedia",
    note: "Domain bpptkg.esdm.go.id tidak dapat di-resolve saat probe dan tidak ada API publik yang terbukti; status gunung api resmi tetap lewat adaptor PVMBG/MAGMA yang sudah ada.",
    url: "https://www.bpptkg.esdm.go.id",
    verifiedAt: "2026-12-13",
    requiresKey: false,
  },
  {
    id: "bmkg_prakiraan_adm4",
    name: "BMKG — prakiraan cuaca per kelurahan (adm4)",
    provider: "BMKG",
    availability: "tidak_tersedia",
    note: "Endpoint publik terbukti (HTTP 200) tetapi kode adm4 yang mewakili tiap DAS tidak diverifikasi; tidak dipakai agar tidak mengarang pemetaan wilayah. Peringatan dini tetap lewat CAP nowcast.",
    url: "https://api.bmkg.go.id/publik/prakiraan-cuaca",
    verifiedAt: "2026-12-13",
    requiresKey: false,
  },
];