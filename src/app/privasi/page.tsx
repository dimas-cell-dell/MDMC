import type { Metadata } from "next";
import React from "react";
import { ShieldCheck } from "lucide-react";
import {
  CURRENT_PRIVACY_POLICY_VERSION,
  PERSONAL_DATA_FIELDS,
  type PersonalDataCategory,
  type PersonalDataField,
  type PersonalDataVisibility,
} from "@/lib/privacy/classification";
import { LOCATION_COARSEN_DECIMALS } from "@/lib/privacy/coarsen";
import { resolveRetentionPolicy, type RetentionPolicy } from "@/lib/privacy/retentionPolicy";

// Masa simpan dibaca dari lingkungan saat permintaan (bukan dibekukan saat build).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privasi & Pelindungan Data Pribadi · MDIS MDMC",
  description:
    "Data pribadi apa yang diproses Mode Live MDIS, untuk apa, berapa lama disimpan, siapa yang dapat melihatnya, dan bagaimana subjek data menggunakan haknya. Draf — belum ditinjau penasihat hukum.",
};

const CATEGORY_LABEL: Record<PersonalDataCategory, string> = {
  identitas: "Identitas",
  kontak: "Kontak",
  kredensial: "Kredensial",
  teks_bebas: "Teks bebas",
  pseudonim: "Pengenal pseudonim",
};

const VISIBILITY_LABEL: Record<PersonalDataVisibility, string> = {
  berwenang: "Peran berwenang saja (unit MDMC dan Pimpinan PWM/PDM yang sudah masuk)",
  internal_sistem: "Sistem saja — tidak pernah ditampilkan maupun dicadangkan",
  pemilik_dan_admin: "Pemilik data dan Admin Pusat MDMC",
};

function retentionText(field: PersonalDataField, policy: RetentionPolicy): string {
  if (field.handling === "manual") {
    return "Tidak otomatis — dihapus/disamarkan atas permintaan subjek data oleh Admin Pusat MDMC";
  }
  const days: Record<NonNullable<PersonalDataField["retentionEnv"]>, number> = {
    MDIS_RETENTION_ASSIGNMENT_DAYS: policy.assignmentDays,
    MDIS_RETENTION_FIELD_REPORT_DAYS: policy.fieldReportDays,
    MDIS_RETENTION_INACTIVE_USER_DAYS: policy.inactiveUserDays,
    MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS: policy.consentWithdrawnDays,
  };
  const n = field.retentionEnv ? days[field.retentionEnv] : 0;
  const verb = field.handling === "hapus" ? "dihapus" : "dianonimkan";
  const basis =
    field.retentionEnv === "MDIS_RETENTION_INACTIVE_USER_DAYS"
      ? "setelah tidak ada aktivitas masuk selama"
      : field.retentionEnv === "MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS"
        ? "setelah persetujuan ditarik selama"
        : "setelah pembaruan terakhir selama";
  return `Otomatis ${verb} ${basis} ${n} hari`;
}

export default function PrivasiPage() {
  const { policy, warnings } = resolveRetentionPolicy();

  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-6 text-slate-900" data-testid="privasi-page">
      <header className="space-y-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-6 w-6 text-emerald-700" aria-hidden="true" />
          <h1 className="text-2xl font-extrabold">Privasi &amp; Pelindungan Data Pribadi</h1>
        </div>
        <p className="text-sm text-slate-700">
          Halaman ini menjelaskan data pribadi yang diproses MDIS pada <strong>Mode Live</strong>, tujuannya, masa simpannya,
          siapa yang dapat melihatnya, dan cara subjek data menggunakan haknya.
        </p>
        <p
          data-testid="privasi-draft-banner"
          role="note"
          className="rounded-lg border-2 border-amber-500 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-950"
        >
          DRAF kebijakan (versi {CURRENT_PRIVACY_POLICY_VERSION}) — belum ditinjau penasihat hukum dan belum disahkan
          sebagai kebijakan resmi Persyarikatan. Penilaian dampak pelindungan data (DPIA) dan uji penetrasi belum dilakukan.
        </p>
      </header>

      <section aria-labelledby="privasi-simulasi" className="space-y-1">
        <h2 id="privasi-simulasi" className="text-lg font-bold">
          Mode Simulasi tidak memproses data pribadi nyata
        </h2>
        <p className="text-sm text-slate-700">
          Seluruh relawan, warga, nomor telepon, dan rekening pada Mode Simulasi (&ldquo;Satu Hari di MDMC DIY&rdquo;) adalah
          data fiktif berlabel <strong>SIMULASI</strong>. Pejabat dan pengurus hanya ditulis jabatannya. Tidak ada data
          Simulasi yang dikirim ke pihak luar.
        </p>
      </section>

      {warnings.length > 0 && (
        <div role="alert" data-testid="privasi-retention-warnings" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
          <p className="font-bold">Peringatan konfigurasi masa simpan</p>
          <ul className="list-disc pl-5">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <section aria-labelledby="privasi-data" className="space-y-2">
        <h2 id="privasi-data" className="text-lg font-bold">
          Data pribadi pada Mode Live
        </h2>
        <ul className="space-y-3" data-testid="privasi-data-list">
          {PERSONAL_DATA_FIELDS.map((field) => (
            <li
              key={`${field.store}.${field.table}.${field.column}`}
              data-testid="privasi-data-item"
              className="rounded-lg border border-slate-300 bg-white p-3"
            >
              <h3 className="text-sm font-extrabold">
                {field.label}{" "}
                <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800">
                  {CATEGORY_LABEL[field.category]}
                </span>
              </h3>
              <dl className="mt-1 space-y-1 text-[13px] text-slate-800">
                <div>
                  <dt className="inline font-semibold">Tujuan: </dt>
                  <dd className="inline">{field.purpose}</dd>
                </div>
                <div>
                  <dt className="inline font-semibold">Masa simpan: </dt>
                  <dd className="inline">{retentionText(field, policy)}</dd>
                </div>
                <div>
                  <dt className="inline font-semibold">Siapa yang melihat: </dt>
                  <dd className="inline">{VISIBILITY_LABEL[field.visibility]}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-600">
          Pembulatan lokasi: tampilan untuk peran tidak berwenang dibulatkan ke {LOCATION_COARSEN_DECIMALS} desimal (±1,1 km).
          Saat ini MDIS tidak menyimpan lokasi presisi relawan; bila fitur itu ditambahkan, aturan pembulatan ini berlaku.
        </p>
      </section>

      <section aria-labelledby="privasi-dasar" className="space-y-1">
        <h2 id="privasi-dasar" className="text-lg font-bold">
          Dasar pemrosesan (draf)
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>Notifikasi kepada relawan hanya dikirim setelah <strong>persetujuan eksplisit</strong> per kanal; tanpa persetujuan pesan tidak pernah dikirim, dan persetujuan dapat ditarik kapan saja.</li>
          <li>Penugasan konfirmasi lapangan memproses nama dan kontak petugas seperlunya untuk koordinasi penanggulangan bencana oleh unit MDMC dan Pimpinan Persyarikatan.</li>
          <li>Pernyataan dasar hukum di atas masih draf dan menunggu telaah penasihat hukum; tidak ada pasal yang dikutip pada halaman ini.</li>
        </ul>
      </section>

      <section aria-labelledby="privasi-hak" className="space-y-1">
        <h2 id="privasi-hak" className="text-lg font-bold">
          Hak subjek data
        </h2>
        <p className="text-sm text-slate-700">
          Anda dapat meminta <strong>akses</strong> (ekspor data), <strong>koreksi</strong>, <strong>penghapusan/anonimisasi</strong>, dan
          <strong> penarikan persetujuan</strong>. Permintaan disampaikan kepada Admin Pusat MDMC melalui jalur organisasi Anda; hanya
          Admin Pusat yang sudah masuk yang dapat mengekspor atau menghapus data, dan setiap tindakan itu tercatat pada log audit
          tanpa memuat nama atau kontak Anda.
        </p>
      </section>

      <section aria-labelledby="privasi-aman" className="space-y-1">
        <h2 id="privasi-aman" className="text-lg font-bold">
          Langkah pengamanan
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>Kata sandi disimpan sebagai hash scrypt; sesi memakai cookie bertanda tangan, HttpOnly, dengan batas waktu.</li>
          <li>Nama dan kontak petugas disamarkan bagi pengunjung anonim, peran demo, PCM/PRM, relawan, Lazismu, dan AUM.</li>
          <li>Log audit bersifat tambah-saja dengan rantai hash; verifikasi rantai tersedia untuk Admin Pusat.</li>
          <li>Retensi terjadwal menganonimkan data yang melewati masa simpan; cadangan tidak memuat hash kata sandi maupun sesi.</li>
        </ul>
      </section>

      <section aria-labelledby="privasi-batas" className="space-y-1">
        <h2 id="privasi-batas" className="text-lg font-bold">
          Keterbatasan yang perlu diketahui
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>Laporan lapangan Live belum memiliki cap waktu nyata sehingga belum dapat dihapus otomatis menurut usia; penghapusan dilakukan atas permintaan.</li>
          <li>Berkas cadangan memuat nama pengguna dan data penugasan; simpan di tempat terlindungi.</li>
          <li>Penugasan dan linimasa lama (sebelum pembaruan ini) dapat masih memuat nama petugas sampai retensi atau penghapusan atas permintaan dijalankan.</li>
          <li>Pencocokan subjek tanpa akun berdasarkan nama/kontak persis; dua orang bernama sama dapat ikut tercakup.</li>
        </ul>
      </section>
    </article>
  );
}
