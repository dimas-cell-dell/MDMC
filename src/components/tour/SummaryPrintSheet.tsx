import React from "react";
import type { TourSummaryResult } from "@/lib/world/facts";
import { TOUR_INDEX, TOUR_RINGKASAN } from "@/lib/tour/index";
import { formatFactValue } from "@/lib/tour/narration";
import { RINGKASAN_KEYS, formatRingkasan, ringkasanMeta } from "@/lib/tour/ringkasan";

export interface SummaryPrintSheetProps {
  summary: TourSummaryResult;
}

/**
 * Lembar cetak Ringkasan Hari (N19-5, G16): dua halaman terang untuk "Bawa pulang ringkasan".
 *
 * Disembunyikan di layar; aturan `@media print` di `globals.css` menyembunyikan segala hal selain
 * `#summary-print-sheet`. Isinya sama dengan layar dan PDF: enam angka dari
 * `getTourSummary().ringkasan` (satu sumber fakta), kronologi 20 bab dari indeks tunggal, dan sidik
 * jejak dunia. Watermark `DRAF · SIMULASI` tampil di setiap halaman cetak.
 */
export function SummaryPrintSheet({ summary }: SummaryPrintSheetProps) {
  const byKey = new Map(summary.ringkasan.map((item) => [item.key, item]));
  const activeClass =
    typeof summary.highlights.activeResponseClass === "string"
      ? summary.highlights.activeResponseClass
      : null;
  const quakeMagnitude =
    typeof summary.highlights.nightQuakeMagnitude === "number"
      ? formatFactValue("nightQuakeMagnitude", summary.highlights.nightQuakeMagnitude)
      : null;

  return (
    <div id="summary-print-sheet" data-testid="summary-print-sheet" aria-hidden="true">
      <div className="mdis-print-watermark" aria-hidden="true">
        DRAF · SIMULASI
      </div>

      <section data-print-page="1" className="mdis-print-page">
        <header className="mdis-print-header">
          <p className="mdis-print-kicker">MDMC DIY · DRAF · SIMULASI</p>
          <h1>{TOUR_RINGKASAN.judul}</h1>
          <p className="mdis-print-sub">
            Pukul {TOUR_RINGKASAN.waktu} WIB · jam dunia simulasi · seluruh angka berlabel SIMULASI
          </p>
        </header>

        <p className="mdis-print-note">
          Dokumen demonstrasi, bukan laporan operasi nyata. Tingkat Siaga dan Kelas Respons pada dokumen
          ini berstatus Internal MDMC (usulan) dan bukan status resmi BMKG, PVMBG, atau BNPB/BPBD.
        </p>

        <ol className="mdis-print-numbers" data-testid="summary-print-numbers">
          {RINGKASAN_KEYS.map((key) => {
            const item = byKey.get(key);
            const meta = ringkasanMeta(key);
            return (
              <li key={key} data-print-num={key}>
                <span className="mdis-print-num-label">{meta.label}</span>
                {item ? (
                  <>
                    <strong className="mdis-print-num-value">{formatRingkasan(item)}</strong>
                    {item.format === "angka" ? (
                      <span className="mdis-print-num-unit">{meta.satuan}</span>
                    ) : null}
                  </>
                ) : (
                  <strong className="mdis-print-num-wait">menunggu data</strong>
                )}
              </li>
            );
          })}
        </ol>

        <ul className="mdis-print-facts">
          {activeClass !== null ? (
            <li>
              Kelas Respons aktif: <strong>KELAS {activeClass}</strong> (Internal MDMC (usulan))
            </li>
          ) : null}
          {quakeMagnitude !== null ? (
            <li>
              Gempa simulasi malam hari: <strong>M{quakeMagnitude}</strong>; sinyal seluler putus, QRD dan
              naskah radio tetap berjalan.
            </li>
          ) : null}
          <li>Kapasitas unit berstatus unknown tidak pernah dihitung sebagai tersedia.</li>
        </ul>

        <footer className="mdis-print-footer">
          Angka sama dengan layar Ringkasan dan PDF Ringkasan Hari: satu dunia, satu angka.
        </footer>
      </section>

      <section data-print-page="2" className="mdis-print-page">
        <header className="mdis-print-header">
          <p className="mdis-print-kicker">MDMC DIY · DRAF · SIMULASI</p>
          <h1>Kronologi 20 bab</h1>
        </header>

        <table className="mdis-print-table">
          <thead>
            <tr>
              <th scope="col">Bab</th>
              <th scope="col">Jam</th>
              <th scope="col">Peristiwa</th>
            </tr>
          </thead>
          <tbody>
            {TOUR_INDEX.map((entry) => (
              <tr key={entry.bab} data-print-bab={entry.bab}>
                <td>{entry.bab}</td>
                <td>{entry.waktu}</td>
                <td>{entry.judul}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mdis-print-fingerprint">
          <p className="mdis-print-kicker">Sidik jejak dunia (SHA-256)</p>
          <code>{summary.fingerprint}</code>
          <p>
            Seed {summary.seed} · bab selesai {summary.chaptersCompleted} / {summary.totalChapters} ·{" "}
            {formatFactValue("totalEvents", summary.totalEvents)} peristiwa dunia. Seed dan jam dunia yang sama
            selalu menghasilkan sidik jejak yang sama.
          </p>
        </div>

        <footer className="mdis-print-footer">
          Tanpa nama orang nyata · tanpa nomor HP atau rekening nyata · DRAF · SIMULASI
        </footer>
      </section>
    </div>
  );
}
