export interface PwmProvince {
  code: string;
  name: string;
  region: "Sumatra" | "Jawa" | "Bali & Nusa Tenggara" | "Kalimantan" | "Sulawesi" | "Maluku & Papua";
  status: "pilot_aktif" | "siap_replikasi" | "tahap_pemetaan";
  pilotNote: string;
  lat: number;
  lng: number;
}

export const PWM_38_LIST: readonly PwmProvince[] = [
  { code: "ID-AC", name: "PWM Aceh", region: "Sumatra", status: "siap_replikasi", pilotNote: "Gelombang 2 · Pesisir & Gempa", lat: 5.55, lng: 95.32 },
  { code: "ID-SU", name: "PWM Sumatera Utara", region: "Sumatra", status: "siap_replikasi", pilotNote: "Gelombang 2 · Vulkanik & Banjir", lat: 3.59, lng: 98.67 },
  { code: "ID-SB", name: "PWM Sumatera Barat", region: "Sumatra", status: "siap_replikasi", pilotNote: "Gelombang 2 · Gempa & Lahar", lat: -0.95, lng: 100.35 },
  { code: "ID-RI", name: "PWM Riau", region: "Sumatra", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Karhutla & Banjir", lat: 0.51, lng: 101.45 },
  { code: "ID-KR", name: "PWM Kepulauan Riau", region: "Sumatra", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Cuaca Ekstrem", lat: 0.92, lng: 104.45 },
  { code: "ID-JA", name: "PWM Jambi", region: "Sumatra", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Karhutla & Banjir", lat: -1.61, lng: 103.61 },
  { code: "ID-SS", name: "PWM Sumatera Selatan", region: "Sumatra", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Karhutla & Banjir", lat: -2.99, lng: 104.76 },
  { code: "ID-BB", name: "PWM Bangka Belitung", region: "Sumatra", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Hidrometeorologi", lat: -2.13, lng: 106.11 },
  { code: "ID-BE", name: "PWM Bengkulu", region: "Sumatra", status: "siap_replikasi", pilotNote: "Gelombang 2 · Megathrust & Longsor", lat: -3.80, lng: 102.26 },
  { code: "ID-LA", name: "PWM Lampung", region: "Sumatra", status: "siap_replikasi", pilotNote: "Gelombang 2 · Selat Sunda & Banjir", lat: -5.43, lng: 105.26 },
  { code: "ID-JK", name: "PWM DKI Jakarta", region: "Jawa", status: "siap_replikasi", pilotNote: "Gelombang 2 · Banjir Perkotaan", lat: -6.20, lng: 106.82 },
  { code: "ID-BT", name: "PWM Banten", region: "Jawa", status: "siap_replikasi", pilotNote: "Gelombang 2 · Tsunami & Banjir", lat: -6.12, lng: 106.15 },
  { code: "ID-JB", name: "PWM Jawa Barat", region: "Jawa", status: "siap_replikasi", pilotNote: "Gelombang 2 · Longsor & Gempa", lat: -6.91, lng: 107.61 },
  { code: "ID-JT", name: "PWM Jawa Tengah", region: "Jawa", status: "siap_replikasi", pilotNote: "Gelombang 2 · Koridor Merapi & Banjir", lat: -6.99, lng: 110.42 },
  { code: "ID-YO", name: "PWM Daerah Istimewa Yogyakarta", region: "Jawa", status: "pilot_aktif", pilotNote: "PILOT 3 BULAN · Region Pack Percontohan (5 PDM)", lat: -7.80, lng: 110.37 },
  { code: "ID-JI", name: "PWM Jawa Timur", region: "Jawa", status: "siap_replikasi", pilotNote: "Gelombang 2 · Semeru, Banjir & Gempa", lat: -7.25, lng: 112.75 },
  { code: "ID-BA", name: "PWM Bali", region: "Bali & Nusa Tenggara", status: "siap_replikasi", pilotNote: "Gelombang 2 · Vulkanik & Gempa", lat: -8.65, lng: 115.22 },
  { code: "ID-NB", name: "PWM Nusa Tenggara Barat", region: "Bali & Nusa Tenggara", status: "siap_replikasi", pilotNote: "Gelombang 2 · Gempa & Kekeringan", lat: -8.58, lng: 116.12 },
  { code: "ID-NT", name: "PWM Nusa Tenggara Timur", region: "Bali & Nusa Tenggara", status: "siap_replikasi", pilotNote: "Gelombang 2 · Siklon, Erupsi & Kekeringan", lat: -10.18, lng: 123.60 },
  { code: "ID-KB", name: "PWM Kalimantan Barat", region: "Kalimantan", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Banjir & Karhutla", lat: -0.02, lng: 109.34 },
  { code: "ID-KT", name: "PWM Kalimantan Tengah", region: "Kalimantan", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Karhutla & Banjir", lat: -2.21, lng: 113.92 },
  { code: "ID-KS", name: "PWM Kalimantan Selatan", region: "Kalimantan", status: "siap_replikasi", pilotNote: "Gelombang 2 · Banjir Besar DAS Barito", lat: -3.32, lng: 114.59 },
  { code: "ID-KI", name: "PWM Kalimantan Timur", region: "Kalimantan", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Hidrometeorologi", lat: -0.50, lng: 117.15 },
  { code: "ID-KU", name: "PWM Kalimantan Utara", region: "Kalimantan", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Banjir & Longsor", lat: 2.84, lng: 117.36 },
  { code: "ID-SA", name: "PWM Sulawesi Utara", region: "Sulawesi", status: "siap_replikasi", pilotNote: "Gelombang 2 · Vulkanik & Gempa", lat: 1.49, lng: 124.84 },
  { code: "ID-GO", name: "PWM Gorontalo", region: "Sulawesi", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Banjir & Gempa", lat: 0.54, lng: 123.06 },
  { code: "ID-ST", name: "PWM Sulawesi Tengah", region: "Sulawesi", status: "siap_replikasi", pilotNote: "Gelombang 2 · Sesar Palu-Koro", lat: -0.90, lng: 119.87 },
  { code: "ID-SR", name: "PWM Sulawesi Barat", region: "Sulawesi", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Gempa & Longsor", lat: -2.68, lng: 118.89 },
  { code: "ID-SN", name: "PWM Sulawesi Selatan", region: "Sulawesi", status: "siap_replikasi", pilotNote: "Gelombang 2 · Banjir & Longsor", lat: -5.14, lng: 119.43 },
  { code: "ID-SG", name: "PWM Sulawesi Tenggara", region: "Sulawesi", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Banjir & Cuaca Ekstrem", lat: -3.99, lng: 122.51 },
  { code: "ID-MA", name: "PWM Maluku", region: "Maluku & Papua", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Gempa & Kepulauan", lat: -3.70, lng: 128.18 },
  { code: "ID-MU", name: "PWM Maluku Utara", region: "Maluku & Papua", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Erupsi & Gempa", lat: 0.79, lng: 127.38 },
  { code: "ID-PA", name: "PWM Papua", region: "Maluku & Papua", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Gempa & Banjir", lat: -2.59, lng: 140.67 },
  { code: "ID-PB", name: "PWM Papua Barat", region: "Maluku & Papua", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Gempa & Longsor", lat: -0.86, lng: 134.06 },
  { code: "ID-PD", name: "PWM Papua Barat Daya", region: "Maluku & Papua", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Gempa & Kepulauan", lat: -0.88, lng: 131.26 },
  { code: "ID-PT", name: "PWM Papua Tengah", region: "Maluku & Papua", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Longsor & Akses Terbatas", lat: -3.36, lng: 135.50 },
  { code: "ID-PE", name: "PWM Papua Pegunungan", region: "Maluku & Papua", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Kekeringan & Cuaca Ekstrem", lat: -4.10, lng: 138.94 },
  { code: "ID-PS", name: "PWM Papua Selatan", region: "Maluku & Papua", status: "tahap_pemetaan", pilotNote: "Gelombang 3 · Banjir & Pesisir", lat: -8.49, lng: 140.40 },
] as const;
