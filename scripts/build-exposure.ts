/**
 * `npm.cmd run exposure:build` - membangun `data/exposure/exposure.json` dari berkas CSV publik yang diletakkan pemilik di
 * `data/exposure/input/` (N25-6, Track G). TIDAK memakai jaringan dan tidak mengarang angka. Tanpa berkas masukan:
 * keluaran jujur "belum ada data" dan exit 0. Panduan berkas yang harus diunduh: `docs/DATA-PAPARAN.md`.
 */
import path from "node:path";
import { runExposureBuild } from "../src/lib/live/exposure/exposureBuild";

const root = process.cwd();
const result = runExposureBuild({
  inputDir: path.join(root, "data", "exposure", "input"),
  outFile: path.join(root, "data", "exposure", "exposure.json"),
});

console.log(`[exposure:build] ${result.status}: ${result.message}`);
if (result.files.length > 0) console.log(`[exposure:build] berkas: ${result.files.join(", ")}`);
for (const error of result.parseErrors.slice(0, 20)) console.log(`[exposure:build] galat baca - ${error}`);
for (const item of result.rejected.slice(0, 20)) {
  console.log(`[exposure:build] ditolak ${item.kode} (${item.nama})${item.berkas ? ` [${item.berkas}]` : ""}: ${item.reasons.join("; ")}`);
}
if (result.rejected.length > 20) console.log(`[exposure:build] ... ${result.rejected.length - 20} baris ditolak lainnya`);
if (result.coverage.length > 0) {
  console.log("[exposure:build] cakupan per provinsi (kelurahan/desa dengan data / total desa resmi):");
  for (const row of result.coverage) {
    console.log(
      `  ${row.kodeProvinsi} ${row.provinsi}: ${row.unitDenganData}${row.totalDesa ? ` / ${row.totalDesa} (${row.persen}%)` : " (total tidak diketahui)"}`
    );
  }
  console.log("[exposure:build] wilayah tanpa data => hitungan paparan TIDAK_ADA ('butuh data paparan <wilayah>').");
}
process.exit(0);