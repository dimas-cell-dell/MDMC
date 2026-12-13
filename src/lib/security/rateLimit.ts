/**
 * N24-2 - pembatas laju jendela-tetap dalam memori untuk rute tulis PUBLIK (laporan warga, tanggapan uji, Tanya Data).
 * Waktu disuntikkan (`nowMs`) sehingga murni dan dapat diuji; memori dibatasi (`maxKeys`) dan kunci kedaluwarsa dipangkas.
 * Bukan pengganti pembatas di tepi jaringan: satu proses, hilang saat server dimulai ulang (lihat LIMITATIONS).
 */
export interface RateLimitDecision {
  allowed: boolean;
  /** Detik hingga jendela berikutnya (>= 1) bila ditolak; 0 bila diizinkan. */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string, nowMs?: number): RateLimitDecision;
  size(): number;
}

export function createRateLimiter(options: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const { limit, windowMs } = options;
  const maxKeys = options.maxKeys ?? 5000;
  const windows = new Map<string, { start: number; count: number }>();

  function prune(nowMs: number): void {
    for (const [key, w] of windows) if (nowMs - w.start >= windowMs) windows.delete(key);
    // Masih melebihi batas: buang kunci tertua (Map menjaga urutan sisip).
    while (windows.size > maxKeys) {
      const oldest = windows.keys().next();
      if (oldest.done) break;
      windows.delete(oldest.value);
    }
  }

  return {
    check(key: string, nowMs: number = Date.now()): RateLimitDecision {
      if (windows.size >= maxKeys) prune(nowMs);
      const current = windows.get(key);
      if (!current || nowMs - current.start >= windowMs) {
        windows.delete(key);
        windows.set(key, { start: nowMs, count: 1 });
        if (windows.size > maxKeys) prune(nowMs);
        return { allowed: true, retryAfterSeconds: 0 };
      }
      if (current.count >= limit) {
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.start + windowMs - nowMs) / 1000)) };
      }
      current.count += 1;
      return { allowed: true, retryAfterSeconds: 0 };
    },
    size: () => windows.size,
  };
}

/** IP klien: entri pertama `x-forwarded-for` bila ada; selain itu `lokal` (server tunggal tanpa proksi). */
export function clientIpOf(request: { headers: Pick<Headers, "get"> }): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first && first.length <= 64 ? first : "lokal";
}
