import fs from "node:fs";
import path from "node:path";

const MALE_FIRST: readonly string[] = [
  "Adi",
  "Agus",
  "Arif",
  "Bagus",
  "Bambang",
  "Bayu",
  "Danang",
  "Dimas",
  "Eko",
  "Fajar",
  "Galih",
  "Hendra",
  "Ilham",
  "Joko",
  "Kurnia",
  "Lutfi",
  "Nugroho",
  "Rizky",
];

const MALE_LAST: readonly string[] = [
  "Pratama",
  "Santoso",
  "Wibowo",
  "Saputra",
  "Nugraha",
  "Hidayat",
  "Purnomo",
  "Ramadhan",
  "Kurniawan",
  "Wijaya",
];

const FEMALE_FIRST: readonly string[] = [
  "Anisa",
  "Ayu",
  "Citra",
  "Dewi",
  "Dian",
  "Endah",
  "Fitri",
  "Hana",
  "Indah",
  "Kartika",
  "Lestari",
  "Maya",
  "Nadia",
  "Putri",
  "Rahma",
  "Ratna",
  "Sari",
  "Wulan",
];

const FEMALE_LAST: readonly string[] = [
  "Kusuma",
  "Rahmawati",
  "Puspita",
  "Handayani",
  "Wulandari",
  "Permata",
  "Maharani",
  "Oktaviani",
  "Anggraini",
  "Setyowati",
];

const CATEGORIES: readonly string[] = [
  "relawan",
  "warga",
  "medis",
  "logistik",
];

function main(): void {
  const outDir = path.resolve(process.cwd(), "data", "fiktif");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "nama.csv");

  const lines: string[] = ["id,nama,jenis_kelamin,kategori,data_status"];
  let seq = 1;

  for (let i = 0; i < MALE_FIRST.length; i += 1) {
    for (let j = 0; j < MALE_LAST.length; j += 1) {
      const id = `FKT-${String(seq).padStart(3, "0")}`;
      const nama = `${MALE_FIRST[i]} ${MALE_LAST[j]}`;
      const kategori = CATEGORIES[(seq - 1) % CATEGORIES.length];
      lines.push(`${id},${nama},L,${kategori},SIMULASI`);
      seq += 1;
    }
  }

  for (let i = 0; i < FEMALE_FIRST.length; i += 1) {
    for (let j = 0; j < FEMALE_LAST.length; j += 1) {
      const id = `FKT-${String(seq).padStart(3, "0")}`;
      const nama = `${FEMALE_FIRST[i]} ${FEMALE_LAST[j]}`;
      const kategori = CATEGORIES[(seq - 1) % CATEGORIES.length];
      lines.push(`${id},${nama},P,${kategori},SIMULASI`);
      seq += 1;
    }
  }

  fs.writeFileSync(outPath, `${lines.join("\n")}\n`, "utf8");
  console.log(`[generate-fiktif-names] ${seq - 1} nama fiktif ditulis ke ${outPath}.`);
}

main();
