import type { IncidentRecord } from "@/lib/types/incident";

const EARTH_RADIUS_KM = 6371.0088;

/**
 * Menghitung jarak geodesik Haversine (kilometer) antara dua titik `[lng, lat]`.
 */
export function calculateHaversineDistanceKm(
  pointA: [number, number],
  pointB: [number, number]
): number {
  const [lng1, lat1] = pointA;
  const [lng2, lat2] = pointB;
  if (lng1 === lng2 && lat1 === lat2) return 0;

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinHalfLng * sinHalfLng;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

export type GpsSafetyLevel = "AMAN" | "WASPADA_DEKAT" | "ZONA_RISIKO";

export interface NearestIncidentSafetyReport {
  nearestIncident: IncidentRecord | null;
  distanceKm: number | null;
  safetyLevel: GpsSafetyLevel;
  statusMessage: string;
}

export function findNearestActiveIncident(
  userCoords: [number, number],
  incidents: readonly IncidentRecord[]
): NearestIncidentSafetyReport {
  const activeIncidents = incidents.filter((inc) => {
    const st = inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI";
    return st !== "SELESAI_ARSIP" && st !== "DITOLAK_NON_KEJADIAN";
  });

  if (activeIncidents.length === 0) {
    return {
      nearestIncident: null,
      distanceKm: null,
      safetyLevel: "AMAN",
      statusMessage:
        "Tidak ada kejadian bencana aktif terkonfirmasi di sekitar lokasi Anda saat ini.",
    };
  }

  let nearest: IncidentRecord = activeIncidents[0];
  let bestDist = calculateHaversineDistanceKm(userCoords, nearest.coordinates);

  for (let i = 1; i < activeIncidents.length; i += 1) {
    const candidate = activeIncidents[i];
    const dist = calculateHaversineDistanceKm(userCoords, candidate.coordinates);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = candidate;
    }
  }

  const safetyLevel: GpsSafetyLevel =
    bestDist <= 10 ? "ZONA_RISIKO" : bestDist <= 35 ? "WASPADA_DEKAT" : "AMAN";

  const statusMessage =
    safetyLevel === "ZONA_RISIKO"
      ? `Berada dalam radius dekat (${bestDist.toFixed(1)} km) dari "${nearest.title}". Ikuti arahan evakuasi BPBD/MDMC setempat.`
      : safetyLevel === "WASPADA_DEKAT"
        ? `Berjarak ${bestDist.toFixed(1)} km dari "${nearest.title}". Tetap pantau pembaruan peringatan dini.`
        : `Lokasi relatif aman — kejadian aktif terdekat berjarak ${bestDist.toFixed(1)} km ("${nearest.title}").`;

  return {
    nearestIncident: nearest,
    distanceKm: bestDist,
    safetyLevel,
    statusMessage,
  };
}

export type BrowserGpsResult =
  | { ok: true; lat: number; lng: number; accuracyM: number | null }
  | {
      ok: false;
      code: "UNSUPPORTED" | "PERMISSION_DENIED" | "TIMEOUT" | "UNAVAILABLE";
      message: string;
    };

/**
 * Meminta koordinat GPS peramban secara aman tanpa pernah melempar exception
 * pada browser headless, SSR, atau ketika pengguna menolak izin lokasi.
 */
export function requestBrowserGpsPosition(
  geoApi?: Pick<Geolocation, "getCurrentPosition"> | null,
  timeoutMs = 7000
): Promise<BrowserGpsResult> {
  const api =
    geoApi !== undefined
      ? geoApi
      : typeof navigator !== "undefined" && "geolocation" in navigator
        ? navigator.geolocation
        : null;

  if (!api || typeof api.getCurrentPosition !== "function") {
    return Promise.resolve({
      ok: false,
      code: "UNSUPPORTED",
      message:
        "Fitur GPS peramban tidak tersedia di perangkat ini. Anda tetap dapat mencari lokasi lewat kotak pencarian peta.",
    });
  }

  return new Promise<BrowserGpsResult>((resolve) => {
    try {
      api.getCurrentPosition(
        (pos) => {
          resolve({
            ok: true,
            lat: Number(pos.coords.latitude.toFixed(5)),
            lng: Number(pos.coords.longitude.toFixed(5)),
            accuracyM: Number.isFinite(pos.coords.accuracy)
              ? Math.round(pos.coords.accuracy)
              : null,
          });
        },
        (err) => {
          if (err?.code === 1) {
            resolve({
              ok: false,
              code: "PERMISSION_DENIED",
              message:
                "Izin akses lokasi GPS ditolak. Aktifkan izin lokasi pada browser bila ingin menghitung jarak otomatis.",
            });
          } else if (err?.code === 3) {
            resolve({
              ok: false,
              code: "TIMEOUT",
              message:
                "Waktu permintaan sinyal GPS habis. Coba ulangi di area terbuka.",
            });
          } else {
            resolve({
              ok: false,
              code: "UNAVAILABLE",
              message: "Posisi GPS sementara tidak tersedia pada perangkat ini.",
            });
          }
        },
        {
          enableHighAccuracy: false,
          timeout: timeoutMs,
          maximumAge: 60_000,
        }
      );
    } catch {
      resolve({
        ok: false,
        code: "UNAVAILABLE",
        message: "Gagal membaca GPS perangkat secara aman.",
      });
    }
  });
}
