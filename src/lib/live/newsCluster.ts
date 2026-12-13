/**
 * Klaster kejadian berita (N25-2, Track G).
 *
 * Banyak artikel tentang kejadian yang SAMA (12 artikel banjir Jakarta Selatan yang sama) dahulu menjadi 12 insiden
 * berdiri sendiri dan menghabiskan batas cakupan. `clusterNewsEvents` menggabungkannya menjadi satu klaster dengan satu
 * artikel primer (terbit paling awal) dan anggota lain sebagai sumber penguat.
 *
 * Aturan penautan dua artikel (single linkage, union-find):
 *  1. bahaya sama (banjir dan banjir bandang dipandang satu kejadian banjir; selain itu harus persis sama). Presisi
 *     didahulukan: longsor di kabupaten yang sama dengan banjir TIDAK digabung — menggabungkan kejadian berbeda
 *     menyembunyikan satu insiden, sedangkan butir kembar hanya menambah baris (dan tetap digabung hilir oleh `trustEngine`);
 *  2. selisih waktu terbit <= 24 jam;
 *  3. provinsi sama, atau salah satunya belum terselesaikan (geocoder bisa gagal pada artikel yang tidak menyebut daerah);
 *  4. berbagi minimal satu TOKEN LOKASI dari judul (kata bermakna setelah membuang kata bahaya/dampak/administratif umum,
 *     arah mata angin, nama provinsi, angka); "Cipete" vs "Cipayeun" atau "Bima" vs "Dompu" tidak berbagi token, sehingga
 *     tidak digabung meski sebahaya dan satu provinsi. Zona Jakarta berbeda (Selatan/Barat/Timur/Utara/Pusat) tidak digabung.
 * Murni, deterministik, tidak bergantung urutan masukan; tanpa jam/acak/jaringan.
 */

export interface NewsClusterInput {
  id: string;
  title: string;
  hazard: string;
  provinceName?: string | null;
  occurredAtMs: number;
}

export interface NewsCluster {
  /** Urut (terbit paling awal, lalu id); `memberIds[0] === primaryId`. */
  memberIds: string[];
  primaryId: string;
}

export const CLUSTER_WINDOW_MS = 24 * 3_600_000;

const HAZARD_FAMILY: Readonly<Record<string, string>> = {
  banjir: "banjir",
  banjir_bandang: "banjir",
};

function hazardFamily(hazard: string): string {
  return HAZARD_FAMILY[hazard] ?? hazard;
}

const STOPWORDS: ReadonlySet<string> = new Set(
  (
    // bahaya & dampak
    "banjir bandang longsor tanah bergerak gerak pergerakan amblas retak retakan gempa bumi erupsi gunung api lahar awan panas " +
    "angin kencang puting beliung pohon tumbang kebakaran hutan lahan karhutla kekeringan gelombang tinggi abrasi rob " +
    "genangan genangi tergenang menggenangi luapan meluap meluapnya limpas air rendam merendam terendam perendaman tenggelam " +
    "hujan deras lebat intensitas picu memicu akibat susulan lagi terjadi landa melanda terjang menerjang hantam menghantam " +
    "rusak merusak kerusakan hancur parah ringan berat tewas meninggal korban luka hilang terdampak dampak mengungsi pengungsi " +
    "pengungsian evakuasi dievakuasi mengevakuasi selamat ancam mengancam terancam waspada siaga awas peringatan potensi " +
    "surut mulai tersisa masih setelah sebelum saat ketika sempat capai mencapai setinggi ketinggian tinggi naik turun meningkat " +
    "bertahan lumpuh terisolasi tutup menutup putus terputus akses " +
    // umum & administratif
    "warga masyarakat penduduk rumah permukiman pemukiman perumahan kampung dusun desa kelurahan kecamatan kabupaten kota " +
    "provinsi wilayah daerah lokasi area kawasan balai nagari jalan raya jalur sungai kali anak danau waduk bendungan tanggul " +
    "bpbd bnpb basarnas pemkab pemkot pemprov pemerintah petugas tim relawan posko bantuan laporan penanganan catat mencatat " +
    "sedang telah sudah akan hingga sekitar puluhan ratusan ribuan beberapa sejumlah seluruh semua kini hari ini kemarin " +
    "yang dan di ke dari pada untuk dengan oleh atas bagi sebagai karena agar serta atau juga lebih paling sangat kembali " +
    "tidak belum bukan ada adanya masuk keluar berita foto video update terbaru terkini live " +
    // arah, nama provinsi/singkatan, bilangan terbilang
    "utara selatan barat timur tengah pusat raya " +
    "aceh sumatra sumatera riau jambi bengkulu lampung bangka belitung kepulauan jawa bali ntb ntt nusa tenggara kalimantan " +
    "sulawesi maluku papua gorontalo banten yogyakarta diy " +
    "satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas belas puluh ratus ribu " +
    "jiwa orang kepala keluarga unit titik meter sentimeter"
  )
    .split(/\s+/)
    .filter(Boolean)
);

const JAKARTA_ZONES = ["selatan", "barat", "timur", "utara", "pusat"] as const;

function normalizeWords(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Token lokasi: kata bermakna (>= 3 huruf, bukan angka, bukan kata umum). Terurut dan unik. */
export function extractPlaceTokens(title: string): string[] {
  const out = new Set<string>();
  for (const word of normalizeWords(title)) {
    if (word.length < 3) continue;
    if (/\d/.test(word)) continue;
    if (STOPWORDS.has(word)) continue;
    out.add(word);
  }
  return [...out].sort();
}

function jakartaZone(title: string): string | null {
  const words = normalizeWords(title);
  for (let i = 0; i < words.length - 1; i += 1) {
    if (words[i] === "jakarta" && (JAKARTA_ZONES as readonly string[]).includes(words[i + 1])) return words[i + 1];
  }
  return null;
}

interface Prepared {
  input: NewsClusterInput;
  tokens: ReadonlySet<string>;
  family: string;
  zone: string | null;
}

function linked(a: Prepared, b: Prepared): boolean {
  if (a.family !== b.family) return false;
  if (Math.abs(a.input.occurredAtMs - b.input.occurredAtMs) > CLUSTER_WINDOW_MS) return false;
  const pa = a.input.provinceName ?? null;
  const pb = b.input.provinceName ?? null;
  if (pa && pb && pa !== pb) return false;
  if (a.zone && b.zone && a.zone !== b.zone) return false;
  for (const token of a.tokens) if (b.tokens.has(token)) return true;
  return false;
}

function compareMembers(a: NewsClusterInput, b: NewsClusterInput): number {
  return a.occurredAtMs - b.occurredAtMs || a.id.localeCompare(b.id);
}

export function clusterNewsEvents(inputs: readonly NewsClusterInput[]): NewsCluster[] {
  const items: Prepared[] = [...inputs].sort(compareMembers).map((input) => ({
    input,
    tokens: new Set(extractPlaceTokens(input.title)),
    family: hazardFamily(input.hazard),
    zone: jakartaZone(input.title),
  }));
  const parent = items.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    let cursor = index;
    while (parent[cursor] !== root) {
      const next = parent[cursor];
      parent[cursor] = root;
      cursor = next;
    }
    return root;
  };
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (items[j].input.occurredAtMs - items[i].input.occurredAtMs > CLUSTER_WINDOW_MS) break;
      if (!linked(items[i], items[j])) continue;
      const ri = find(i);
      const rj = find(j);
      if (ri !== rj) parent[Math.max(ri, rj)] = Math.min(ri, rj);
    }
  }
  const groups = new Map<number, NewsClusterInput[]>();
  items.forEach((item, index) => {
    const root = find(index);
    const list = groups.get(root);
    if (list) list.push(item.input);
    else groups.set(root, [item.input]);
  });
  return [...groups.values()]
    .map((members) => {
      const sorted = [...members].sort(compareMembers);
      return { memberIds: sorted.map((m) => m.id), primaryId: sorted[0].id };
    })
    .sort((a, b) => a.primaryId.localeCompare(b.primaryId));
}
