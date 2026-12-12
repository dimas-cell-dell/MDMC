import { PVMBG_VOLCANO_CATALOG } from "@/lib/constants/volcanoes";
import type { IncidentRecord, IncidentRegionScope } from "@/lib/types/incident";

export type LocalSearchCategory =
  | "insiden"
  | "gunung_api"
  | "kalurahan_diy"
  | "aset_aum"
  | "kabupaten"
  | "provinsi";

export interface LocalSearchItem {
  id: string;
  label: string;
  subtitle: string;
  category: LocalSearchCategory;
  coordinates: [number, number]; // [lng, lat]
  zoom: number;
  regionScope: IncidentRegionScope;
  keywords: string;
  incident?: IncidentRecord;
}

interface StaticPlaceEntry {
  id: string;
  label: string;
  subtitle: string;
  category: Exclude<LocalSearchCategory, "insiden" | "gunung_api">;
  lng: number;
  lat: number;
  zoom: number;
  regionScope: IncidentRegionScope;
  aliases?: string;
}

const INDONESIA_38_PROVINCE_ENTRIES: readonly StaticPlaceEntry[] = [
  { id: "prov_aceh", label: "Aceh", subtitle: "Provinsi · Banda Aceh", category: "provinsi", lng: 95.3238, lat: 5.5483, zoom: 7.5, regionScope: "NASIONAL", aliases: "nad banda aceh" },
  { id: "prov_sumut", label: "Sumatra Utara", subtitle: "Provinsi · Medan", category: "provinsi", lng: 98.6722, lat: 3.5952, zoom: 7.5, regionScope: "NASIONAL", aliases: "sumatera utara medan sumut" },
  { id: "prov_sumbar", label: "Sumatra Barat", subtitle: "Provinsi · Padang", category: "provinsi", lng: 100.3543, lat: -0.9471, zoom: 7.8, regionScope: "NASIONAL", aliases: "sumatera barat padang sumbar" },
  { id: "prov_riau", label: "Riau", subtitle: "Provinsi · Pekanbaru", category: "provinsi", lng: 101.4478, lat: 0.5071, zoom: 7.5, regionScope: "NASIONAL", aliases: "pekanbaru" },
  { id: "prov_kepri", label: "Kepulauan Riau", subtitle: "Provinsi · Tanjungpinang", category: "provinsi", lng: 104.4583, lat: 0.9169, zoom: 7.8, regionScope: "NASIONAL", aliases: "batam bintan kepri" },
  { id: "prov_jambi", label: "Jambi", subtitle: "Provinsi · Jambi", category: "provinsi", lng: 103.6131, lat: -1.6101, zoom: 7.8, regionScope: "NASIONAL" },
  { id: "prov_bengkulu", label: "Bengkulu", subtitle: "Provinsi · Bengkulu", category: "provinsi", lng: 102.2655, lat: -3.7928, zoom: 8.0, regionScope: "NASIONAL" },
  { id: "prov_sumsel", label: "Sumatra Selatan", subtitle: "Provinsi · Palembang", category: "provinsi", lng: 104.7458, lat: -2.9761, zoom: 7.6, regionScope: "NASIONAL", aliases: "sumatera selatan palembang sumsel" },
  { id: "prov_babel", label: "Kepulauan Bangka Belitung", subtitle: "Provinsi · Pangkalpinang", category: "provinsi", lng: 106.1169, lat: -2.1291, zoom: 8.0, regionScope: "NASIONAL", aliases: "bangka belitung babel" },
  { id: "prov_lampung", label: "Lampung", subtitle: "Provinsi · Bandar Lampung", category: "provinsi", lng: 105.2667, lat: -5.4292, zoom: 8.0, regionScope: "NASIONAL" },
  { id: "prov_banten", label: "Banten", subtitle: "Provinsi · Serang", category: "provinsi", lng: 106.1503, lat: -6.12, zoom: 8.5, regionScope: "NASIONAL", aliases: "serang tangerang lebak pandeglang" },
  { id: "prov_dki", label: "DKI Jakarta", subtitle: "Provinsi · Jakarta", category: "provinsi", lng: 106.8456, lat: -6.2088, zoom: 10.5, regionScope: "NASIONAL", aliases: "jakarta" },
  { id: "prov_jabar", label: "Jawa Barat", subtitle: "Provinsi · Bandung", category: "provinsi", lng: 107.6191, lat: -6.9175, zoom: 8.2, regionScope: "NASIONAL", aliases: "bandung jabar" },
  { id: "prov_jateng", label: "Jawa Tengah", subtitle: "Provinsi · Semarang", category: "provinsi", lng: 110.4203, lat: -6.9667, zoom: 8.2, regionScope: "NASIONAL", aliases: "semarang jateng" },
  { id: "prov_diy", label: "Daerah Istimewa Yogyakarta", subtitle: "Provinsi Pilot MDIS · Yogyakarta", category: "provinsi", lng: 110.3695, lat: -7.8014, zoom: 9.8, regionScope: "DIY", aliases: "diy jogja yogyakarta" },
  { id: "prov_jatim", label: "Jawa Timur", subtitle: "Provinsi · Surabaya", category: "provinsi", lng: 112.7521, lat: -7.2575, zoom: 8.0, regionScope: "NASIONAL", aliases: "surabaya jatim" },
  { id: "prov_bali", label: "Bali", subtitle: "Provinsi · Denpasar", category: "provinsi", lng: 115.2126, lat: -8.6705, zoom: 9.0, regionScope: "NASIONAL", aliases: "denpasar" },
  { id: "prov_ntb", label: "Nusa Tenggara Barat", subtitle: "Provinsi · Mataram", category: "provinsi", lng: 116.117, lat: -8.5833, zoom: 8.2, regionScope: "NASIONAL", aliases: "lombok sumbawa mataram ntb" },
  { id: "prov_ntt", label: "Nusa Tenggara Timur", subtitle: "Provinsi · Kupang", category: "provinsi", lng: 123.607, lat: -10.1772, zoom: 7.4, regionScope: "NASIONAL", aliases: "kupang flores timor ntt" },
  { id: "prov_kalbar", label: "Kalimantan Barat", subtitle: "Provinsi · Pontianak", category: "provinsi", lng: 109.3425, lat: -0.0263, zoom: 7.4, regionScope: "NASIONAL", aliases: "pontianak kalbar" },
  { id: "prov_kalteng", label: "Kalimantan Tengah", subtitle: "Provinsi · Palangka Raya", category: "provinsi", lng: 113.9213, lat: -2.2136, zoom: 7.4, regionScope: "NASIONAL", aliases: "palangka raya kalteng" },
  { id: "prov_kalsel", label: "Kalimantan Selatan", subtitle: "Provinsi · Banjarmasin", category: "provinsi", lng: 114.5908, lat: -3.3194, zoom: 7.8, regionScope: "NASIONAL", aliases: "banjarmasin banjarbaru kalsel" },
  { id: "prov_kaltim", label: "Kalimantan Timur", subtitle: "Provinsi · Samarinda", category: "provinsi", lng: 117.1536, lat: -0.5022, zoom: 7.4, regionScope: "NASIONAL", aliases: "samarinda balikpapan ikn kaltim" },
  { id: "prov_kaltara", label: "Kalimantan Utara", subtitle: "Provinsi · Tanjung Selor", category: "provinsi", lng: 117.365, lat: 2.8375, zoom: 7.6, regionScope: "NASIONAL", aliases: "tarakan kaltara" },
  { id: "prov_sulut", label: "Sulawesi Utara", subtitle: "Provinsi · Manado", category: "provinsi", lng: 124.8421, lat: 1.4748, zoom: 8.0, regionScope: "NASIONAL", aliases: "manado sulut" },
  { id: "prov_gorontalo", label: "Gorontalo", subtitle: "Provinsi · Gorontalo", category: "provinsi", lng: 123.0595, lat: 0.5435, zoom: 8.5, regionScope: "NASIONAL" },
  { id: "prov_sulteng", label: "Sulawesi Tengah", subtitle: "Provinsi · Palu", category: "provinsi", lng: 119.8707, lat: -0.8917, zoom: 7.6, regionScope: "NASIONAL", aliases: "palu donggala sigi sulteng" },
  { id: "prov_sulbar", label: "Sulawesi Barat", subtitle: "Provinsi · Mamuju", category: "provinsi", lng: 118.8885, lat: -2.6748, zoom: 8.0, regionScope: "NASIONAL", aliases: "mamuju majene sulbar" },
  { id: "prov_sulsel", label: "Sulawesi Selatan", subtitle: "Provinsi · Makassar", category: "provinsi", lng: 119.4327, lat: -5.1477, zoom: 7.8, regionScope: "NASIONAL", aliases: "makassar luwu sulsel" },
  { id: "prov_sultra", label: "Sulawesi Tenggara", subtitle: "Provinsi · Kendari", category: "provinsi", lng: 122.5151, lat: -3.9985, zoom: 7.8, regionScope: "NASIONAL", aliases: "kendari sultra" },
  { id: "prov_maluku", label: "Maluku", subtitle: "Provinsi · Ambon", category: "provinsi", lng: 128.1814, lat: -3.6954, zoom: 7.6, regionScope: "NASIONAL", aliases: "ambon seram" },
  { id: "prov_malut", label: "Maluku Utara", subtitle: "Provinsi · Sofifi / Ternate", category: "provinsi", lng: 127.3845, lat: 0.7893, zoom: 7.6, regionScope: "NASIONAL", aliases: "ternate halmahera malut" },
  { id: "prov_papua", label: "Papua", subtitle: "Provinsi · Jayapura", category: "provinsi", lng: 140.7181, lat: -2.5916, zoom: 7.6, regionScope: "NASIONAL", aliases: "jayapura" },
  { id: "prov_papbar", label: "Papua Barat", subtitle: "Provinsi · Manokwari", category: "provinsi", lng: 134.062, lat: -0.8615, zoom: 7.6, regionScope: "NASIONAL", aliases: "manokwari" },
  { id: "prov_papsel", label: "Papua Selatan", subtitle: "Provinsi · Merauke", category: "provinsi", lng: 140.4018, lat: -8.4932, zoom: 7.5, regionScope: "NASIONAL", aliases: "merauke" },
  { id: "prov_papteng", label: "Papua Tengah", subtitle: "Provinsi · Nabire", category: "provinsi", lng: 135.4964, lat: -3.3666, zoom: 7.5, regionScope: "NASIONAL", aliases: "nabire mimika timika" },
  { id: "prov_pappeg", label: "Papua Pegunungan", subtitle: "Provinsi · Wamena", category: "provinsi", lng: 138.9437, lat: -4.0994, zoom: 7.8, regionScope: "NASIONAL", aliases: "wamena jayawijaya" },
  { id: "prov_papbarda", label: "Papua Barat Daya", subtitle: "Provinsi · Sorong", category: "provinsi", lng: 131.261, lat: -0.8762, zoom: 7.8, regionScope: "NASIONAL", aliases: "sorong raja ampat" },
];

const PRIORITY_KABUPATEN_AND_KALURAHAN: readonly StaticPlaceEntry[] = [
  // 5 Kabupaten/Kota DIY
  { id: "kab_sleman", label: "Kabupaten Sleman", subtitle: "DIY · Lereng Merapi & Kali Gendol–Boyong", category: "kabupaten", lng: 110.3556, lat: -7.716, zoom: 11.2, regionScope: "DIY" },
  { id: "kab_bantul", label: "Kabupaten Bantul", subtitle: "DIY · DAS Opak–Oyo & Pesisir Selatan", category: "kabupaten", lng: 110.3324, lat: -7.8897, zoom: 11.2, regionScope: "DIY" },
  { id: "kab_jogja", label: "Kota Yogyakarta", subtitle: "DIY · Koridor Kali Code & Kali Winongo", category: "kabupaten", lng: 110.3695, lat: -7.7956, zoom: 12.2, regionScope: "DIY", aliases: "jogja kota jogja" },
  { id: "kab_kulonprogo", label: "Kabupaten Kulon Progo", subtitle: "DIY · Perbukitan Menoreh & Kali Progo", category: "kabupaten", lng: 110.1645, lat: -7.8266, zoom: 11.2, regionScope: "DIY", aliases: "wates menoreh" },
  { id: "kab_gunungkidul", label: "Kabupaten Gunungkidul", subtitle: "DIY · Karst & Pesisir Selatan", category: "kabupaten", lng: 110.6169, lat: -7.9912, zoom: 11.0, regionScope: "DIY", aliases: "wonosari" },
  // Kalurahan Koridor Prioritas DIY (selain 438+ kalurahan dinamis dari GeoJSON)
  { id: "kal_glagaharjo", label: "Kalurahan Glagaharjo", subtitle: "Cangkringan, Sleman · Koridor Kali Gendol / Merapi", category: "kalurahan_diy", lng: 110.459, lat: -7.604, zoom: 13.2, regionScope: "DIY", aliases: "cangkringan gendol merapi" },
  { id: "kal_kepuharjo", label: "Kalurahan Kepuharjo", subtitle: "Cangkringan, Sleman · Lereng Merapi", category: "kalurahan_diy", lng: 110.445, lat: -7.619, zoom: 13.2, regionScope: "DIY", aliases: "cangkringan" },
  { id: "kal_umbulharjo", label: "Kalurahan Umbulharjo", subtitle: "Cangkringan, Sleman · Kali Kuning / Merapi", category: "kalurahan_diy", lng: 110.431, lat: -7.628, zoom: 13.2, regionScope: "DIY" },
  { id: "kal_argomulyo", label: "Kalurahan Argomulyo", subtitle: "Cangkringan, Sleman · Koridor Kali Gendol", category: "kalurahan_diy", lng: 110.453, lat: -7.665, zoom: 13.2, regionScope: "DIY" },
  { id: "kal_hargobinangun", label: "Kalurahan Hargobinangun", subtitle: "Pakem, Sleman · Kali Boyong / Kaliurang", category: "kalurahan_diy", lng: 110.422, lat: -7.605, zoom: 13.2, regionScope: "DIY", aliases: "kaliurang pakem" },
  { id: "kal_cokrodiningratan", label: "Kelurahan Cokrodiningratan", subtitle: "Jetis, Kota Yogyakarta · Bantaran Kali Code", category: "kalurahan_diy", lng: 110.368, lat: -7.779, zoom: 13.5, regionScope: "DIY", aliases: "kali code gondolayu" },
  { id: "kal_prawirodirjan", label: "Kelurahan Prawirodirjan", subtitle: "Gondomanan, Kota Yogyakarta · Bantaran Kali Code", category: "kalurahan_diy", lng: 110.371, lat: -7.804, zoom: 13.5, regionScope: "DIY", aliases: "kali code" },
  { id: "kal_imogiri", label: "Kalurahan Imogiri", subtitle: "Imogiri, Bantul · DAS Opak–Oyo", category: "kalurahan_diy", lng: 110.382, lat: -7.921, zoom: 13.2, regionScope: "DIY" },
  { id: "kal_sriharjo", label: "Kalurahan Sriharjo", subtitle: "Imogiri, Bantul · Pertemuan Kali Oyo–Opak", category: "kalurahan_diy", lng: 110.374, lat: -7.949, zoom: 13.2, regionScope: "DIY" },
  { id: "kal_parangtritis", label: "Kalurahan Parangtritis", subtitle: "Kretek, Bantul · Pesisir Selatan", category: "kalurahan_diy", lng: 110.332, lat: -8.024, zoom: 13.0, regionScope: "DIY" },
  { id: "kal_samigaluh", label: "Kapanewon Samigaluh", subtitle: "Kulon Progo · Rawan Longsor Menoreh", category: "kalurahan_diy", lng: 110.172, lat: -7.694, zoom: 12.8, regionScope: "DIY" },
  { id: "kal_tepus", label: "Kalurahan Tepus", subtitle: "Tepus, Gunungkidul · Rawan Kekeringan", category: "kalurahan_diy", lng: 110.678, lat: -8.133, zoom: 12.8, regionScope: "DIY" },
  // Kabupaten / Kota Utama Nasional
  { id: "kab_bener_meriah", label: "Kabupaten Bener Meriah", subtitle: "Aceh · Lampahan & Dataran Tinggi Gayo", category: "kabupaten", lng: 96.861, lat: 4.731, zoom: 10.6, regionScope: "NASIONAL", aliases: "lampahan aceh gayo timang gajah" },
  { id: "kab_aceh_tengah", label: "Kabupaten Aceh Tengah", subtitle: "Aceh · Takengon", category: "kabupaten", lng: 96.847, lat: 4.628, zoom: 10.6, regionScope: "NASIONAL", aliases: "takengon" },
  { id: "kab_pidie_jaya", label: "Kabupaten Pidie Jaya", subtitle: "Aceh", category: "kabupaten", lng: 96.219, lat: 5.239, zoom: 10.6, regionScope: "NASIONAL" },
  { id: "kab_agam", label: "Kabupaten Agam", subtitle: "Sumatra Barat · Sekitar Gunung Marapi", category: "kabupaten", lng: 100.167, lat: -0.256, zoom: 10.6, regionScope: "NASIONAL", aliases: "bukittinggi" },
  { id: "kab_tanah_datar", label: "Kabupaten Tanah Datar", subtitle: "Sumatra Barat · Batusangkar", category: "kabupaten", lng: 100.596, lat: -0.456, zoom: 10.6, regionScope: "NASIONAL" },
  { id: "kab_padang", label: "Kota Padang", subtitle: "Sumatra Barat · Pesisir Megathrust Mentawai", category: "kabupaten", lng: 100.3543, lat: -0.9471, zoom: 11.0, regionScope: "NASIONAL" },
  { id: "kab_lahat", label: "Kabupaten Lahat", subtitle: "Sumatra Selatan", category: "kabupaten", lng: 103.541, lat: -3.786, zoom: 10.4, regionScope: "NASIONAL" },
  { id: "kab_jaktim", label: "Kota Jakarta Timur", subtitle: "DKI Jakarta · Koridor Kali Ciliwung", category: "kabupaten", lng: 106.9004, lat: -6.225, zoom: 11.6, regionScope: "NASIONAL", aliases: "kampung melayu ciliwung" },
  { id: "kab_bekasi", label: "Kabupaten & Kota Bekasi", subtitle: "Jawa Barat", category: "kabupaten", lng: 107.001, lat: -6.238, zoom: 11.2, regionScope: "NASIONAL" },
  { id: "kab_cianjur", label: "Kabupaten Cianjur", subtitle: "Jawa Barat · Sesar Cugenang", category: "kabupaten", lng: 107.142, lat: -6.822, zoom: 10.8, regionScope: "NASIONAL" },
  { id: "kab_garut", label: "Kabupaten Garut", subtitle: "Jawa Barat", category: "kabupaten", lng: 107.908, lat: -7.227, zoom: 10.6, regionScope: "NASIONAL" },
  { id: "kab_sukabumi", label: "Kabupaten Sukabumi", subtitle: "Jawa Barat", category: "kabupaten", lng: 106.927, lat: -6.927, zoom: 10.6, regionScope: "NASIONAL" },
  { id: "kab_demak", label: "Kabupaten Demak", subtitle: "Jawa Tengah · Rawan Banjir & Rob", category: "kabupaten", lng: 110.638, lat: -6.894, zoom: 10.8, regionScope: "NASIONAL", aliases: "karanganyar demak" },
  { id: "kab_magelang", label: "Kabupaten Magelang", subtitle: "Jawa Tengah · Lereng Barat Merapi", category: "kabupaten", lng: 110.217, lat: -7.479, zoom: 10.8, regionScope: "NASIONAL" },
  { id: "kab_klaten", label: "Kabupaten Klaten", subtitle: "Jawa Tengah · Lereng Timur Merapi", category: "kabupaten", lng: 110.606, lat: -7.705, zoom: 11.0, regionScope: "NASIONAL" },
  { id: "kab_lumajang", label: "Kabupaten Lumajang", subtitle: "Jawa Timur · Sekitar Gunung Semeru", category: "kabupaten", lng: 113.224, lat: -8.133, zoom: 10.6, regionScope: "NASIONAL" },
  { id: "kab_lombok_timur", label: "Kabupaten Lombok Timur", subtitle: "Nusa Tenggara Barat · Rinjani", category: "kabupaten", lng: 116.533, lat: -8.533, zoom: 10.5, regionScope: "NASIONAL" },
  { id: "kab_flores_timur", label: "Kabupaten Flores Timur", subtitle: "NTT · Sekitar Gunung Lewotobi", category: "kabupaten", lng: 122.968, lat: -8.348, zoom: 10.5, regionScope: "NASIONAL", aliases: "larantuka lewotobi" },
  { id: "kab_samarinda", label: "Kota Samarinda", subtitle: "Kalimantan Timur", category: "kabupaten", lng: 117.1536, lat: -0.5022, zoom: 11.0, regionScope: "NASIONAL" },
  { id: "kab_balikpapan", label: "Kota Balikpapan", subtitle: "Kalimantan Timur", category: "kabupaten", lng: 116.8529, lat: -1.2379, zoom: 11.0, regionScope: "NASIONAL" },
  { id: "kab_kukar", label: "Kabupaten Kutai Kartanegara", subtitle: "Kalimantan Timur · Tenggarong", category: "kabupaten", lng: 116.988, lat: -0.44, zoom: 9.8, regionScope: "NASIONAL", aliases: "tenggarong kutai" },
  { id: "kab_palangkaraya", label: "Kota Palangka Raya", subtitle: "Kalimantan Tengah · Gambut & Karhutla", category: "kabupaten", lng: 113.9213, lat: -2.2136, zoom: 10.8, regionScope: "NASIONAL" },
  { id: "kab_palu", label: "Kota Palu", subtitle: "Sulawesi Tengah · Sesar Palu-Koro", category: "kabupaten", lng: 119.8707, lat: -0.8917, zoom: 11.0, regionScope: "NASIONAL" },
  { id: "kab_halbar", label: "Kabupaten Halmahera Barat", subtitle: "Maluku Utara · Gunung Ibu", category: "kabupaten", lng: 127.55, lat: 1.38, zoom: 10.2, regionScope: "NASIONAL" },
];

const STATIC_AUM_ASSET_ENTRIES: readonly StaticPlaceEntry[] = [
  { id: "aum_rs_pku_jogja", label: "RS PKU Muhammadiyah Yogyakarta", subtitle: "Aset AUM Kesehatan · Kota Yogyakarta", category: "aset_aum", lng: 110.3624, lat: -7.8004, zoom: 14.0, regionScope: "DIY", aliases: "rs pku jogja rumah sakit muhammadiyah" },
  { id: "aum_rs_pku_gamping", label: "RS PKU Muhammadiyah Gamping", subtitle: "Aset AUM Kesehatan · Sleman", category: "aset_aum", lng: 110.3176, lat: -7.8001, zoom: 14.0, regionScope: "DIY", aliases: "rs pku sleman gamping" },
  { id: "aum_rs_pku_bantul", label: "RS PKU Muhammadiyah Bantul", subtitle: "Aset AUM Kesehatan · Bantul", category: "aset_aum", lng: 110.3318, lat: -7.8886, zoom: 14.0, regionScope: "DIY", aliases: "rs pku bantul" },
  { id: "aum_klinik_cangkringan", label: "Klinik Pratama Muhammadiyah Cangkringan", subtitle: "Aset AUM Kesehatan · Sleman", category: "aset_aum", lng: 110.4495, lat: -7.655, zoom: 13.8, regionScope: "DIY" },
  { id: "aum_klinik_pakem", label: "Klinik Pratama Muhammadiyah Pakem", subtitle: "Aset AUM Kesehatan · Sleman", category: "aset_aum", lng: 110.4182, lat: -7.6645, zoom: 13.8, regionScope: "DIY" },
  { id: "aum_klinik_imogiri", label: "Klinik Pratama Muhammadiyah Imogiri", subtitle: "Aset AUM Kesehatan · Bantul", category: "aset_aum", lng: 110.383, lat: -7.921, zoom: 13.8, regionScope: "DIY" },
  { id: "aum_umy", label: "Universitas Muhammadiyah Yogyakarta (UMY)", subtitle: "Aset AUM PTMA · Kasihan, Bantul", category: "aset_aum", lng: 110.3219, lat: -7.8114, zoom: 13.8, regionScope: "DIY", aliases: "umy kampus" },
  { id: "aum_uad", label: "Universitas Ahmad Dahlan (UAD)", subtitle: "Aset AUM PTMA · Kota Yogyakarta", category: "aset_aum", lng: 110.3831, lat: -7.8332, zoom: 13.8, regionScope: "DIY", aliases: "uad kampus" },
  { id: "aum_gdm_pwm_diy", label: "Gedung Dakwah Muhammadiyah PWM DIY", subtitle: "Poskorwil · Jl. Gedongkuning, Yogyakarta", category: "aset_aum", lng: 110.3992, lat: -7.8065, zoom: 14.0, regionScope: "DIY", aliases: "pwm diy mdmc diy" },
  { id: "aum_gdm_sleman", label: "Gedung Dakwah Muhammadiyah PDM Sleman", subtitle: "Poskorda · Sleman", category: "aset_aum", lng: 110.3515, lat: -7.7168, zoom: 13.8, regionScope: "DIY", aliases: "pdm sleman mdmc sleman" },
  { id: "aum_gdm_bantul", label: "Gedung Dakwah Muhammadiyah PDM Bantul", subtitle: "Poskorda · Bantul", category: "aset_aum", lng: 110.3358, lat: -7.8878, zoom: 13.8, regionScope: "DIY", aliases: "pdm bantul mdmc bantul" },
];

export interface DynamicAumInput {
  id: string;
  name: string;
  category: string;
  kabupaten: string;
  kalurahan: string;
  lat: number;
  lng: number;
}

export interface DynamicKalurahanInput {
  name: string;
  kapanewon?: string;
  kabupaten?: string;
  coordinates: [number, number];
}

/**
 * Membangun indeks pencarian 100% lokal/luring (0 panggilan jaringan eksternal) yang mencakup:
 * - Kejadian aktif di peta
 * - 45 Gunung Api aktif PVMBG/MAGMA
 * - 38 Provinsi & Kabupaten/Kota penting Indonesia
 * - Kalurahan DIY (statis + 438+ dinamis dari GeoJSON lokal)
 * - 20+ Aset AUM / RS PKU Muhammadiyah
 */
export function buildLocalMapSearchIndex(options: {
  incidents?: readonly IncidentRecord[];
  aumAssets?: readonly DynamicAumInput[];
  kalurahanList?: readonly DynamicKalurahanInput[];
} = {}): LocalSearchItem[] {
  const items: LocalSearchItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: LocalSearchItem) => {
    const key = `${item.category}:${item.label.toLowerCase().trim()}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push(item);
  };

  // 1. Insiden aktif saat ini
  for (const inc of options.incidents ?? []) {
    pushUnique({
      id: `search_inc_${inc.id}`,
      label: inc.title,
      subtitle: `${inc.sourceName} · ${inc.kabupatenNames.join(", ") || inc.provinceName || "Indonesia"}`,
      category: "insiden",
      coordinates: inc.coordinates,
      zoom: (inc.regionScope ?? "DIY") === "DIY" ? 12.2 : 8.8,
      regionScope: inc.regionScope ?? "DIY",
      keywords: [
        inc.title,
        inc.hazard,
        inc.provinceName ?? "",
        inc.localMention ?? "",
        ...inc.kabupatenNames,
        ...inc.kalurahanNames,
      ]
        .join(" ")
        .toLowerCase(),
      incident: inc,
    });
  }

  // 2. 45 Gunung Api Aktif PVMBG/MAGMA
  for (const v of PVMBG_VOLCANO_CATALOG) {
    pushUnique({
      id: `search_${v.id}`,
      label: v.name,
      subtitle: `${v.activityLevel} · ${v.provinceName} (Radius ${v.dangerRadiusKm} km)`,
      category: "gunung_api",
      coordinates: v.coordinates,
      zoom: 11.4,
      regionScope: v.regionScope,
      keywords: `${v.name} ${v.provinceName} ${v.kabupatenNames.join(" ")} gunung api vulkanik ${v.activityLevel}`.toLowerCase(),
    });
  }

  // 3. Aset AUM Dinamis dari DB DIY
  for (const a of options.aumAssets ?? []) {
    if (!Number.isFinite(a.lng) || !Number.isFinite(a.lat)) continue;
    pushUnique({
      id: `search_aum_${a.id}`,
      label: a.name,
      subtitle: `Aset AUM (${a.category}) · ${a.kalurahan}, ${a.kabupaten}`,
      category: "aset_aum",
      coordinates: [a.lng, a.lat],
      zoom: 14.0,
      regionScope: "DIY",
      keywords: `${a.name} ${a.category} ${a.kalurahan} ${a.kabupaten} aum muhammadiyah`.toLowerCase(),
    });
  }

  // 4. Aset AUM Statis (selalu tersedia luring / sebelum API DIY selesai)
  for (const entry of STATIC_AUM_ASSET_ENTRIES) {
    pushUnique({
      id: entry.id,
      label: entry.label,
      subtitle: entry.subtitle,
      category: entry.category,
      coordinates: [entry.lng, entry.lat],
      zoom: entry.zoom,
      regionScope: entry.regionScope,
      keywords: `${entry.label} ${entry.subtitle} ${entry.aliases ?? ""}`.toLowerCase(),
    });
  }

  // 5. Kalurahan prioritas + Kabupaten/Kota Indonesia + 38 Provinsi
  for (const entry of [
    ...PRIORITY_KABUPATEN_AND_KALURAHAN,
    ...INDONESIA_38_PROVINCE_ENTRIES,
  ]) {
    pushUnique({
      id: entry.id,
      label: entry.label,
      subtitle: entry.subtitle,
      category: entry.category,
      coordinates: [entry.lng, entry.lat],
      zoom: entry.zoom,
      regionScope: entry.regionScope,
      keywords: `${entry.label} ${entry.subtitle} ${entry.aliases ?? ""}`.toLowerCase(),
    });
  }

  // 6. Seluruh 438+ Kalurahan DIY dari GeoJSON lokal
  for (const k of options.kalurahanList ?? []) {
    if (!k.name.trim()) continue;
    pushUnique({
      id: `search_kal_${k.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_${(k.kabupaten ?? "diy").toLowerCase()}`,
      label: `Kalurahan ${k.name}`,
      subtitle: `${k.kapanewon ? `Kap. ${k.kapanewon}, ` : ""}${k.kabupaten ?? "DIY"}`,
      category: "kalurahan_diy",
      coordinates: k.coordinates,
      zoom: 13.2,
      regionScope: "DIY",
      keywords: `${k.name} ${k.kapanewon ?? ""} ${k.kabupaten ?? ""} kalurahan diy`.toLowerCase(),
    });
  }

  return items;
}

const CATEGORY_BOOST: Record<LocalSearchCategory, number> = {
  insiden: 25,
  gunung_api: 20,
  aset_aum: 18,
  kalurahan_diy: 16,
  kabupaten: 14,
  provinsi: 12,
};

export function searchLocalMapIndex(
  index: readonly LocalSearchItem[],
  query: string,
  limit = 10
): LocalSearchItem[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [];
  const tokens = clean.split(/\s+/).filter(Boolean);

  const scored: Array<{ item: LocalSearchItem; score: number }> = [];
  for (const item of index) {
    const labelLower = item.label.toLowerCase();
    const hay = `${labelLower} ${item.keywords}`;
    if (!tokens.every((t) => hay.includes(t))) continue;

    let score = CATEGORY_BOOST[item.category];
    if (labelLower === clean) score += 100;
    else if (labelLower.startsWith(clean)) score += 60;
    else if (labelLower.includes(clean)) score += 40;
    else score += 15;

    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
  return scored.slice(0, limit).map((s) => s.item);
}
