/**
 * N21-2 — parameter `next` halaman masuk. Hanya jalur DI DALAM aplikasi yang diterima (mulai dengan satu `/`,
 * tanpa `//`, tanpa `\`, tanpa karakter kontrol); selain itu kembali ke {@link DEFAULT_AFTER_LOGIN_PATH}.
 * Murni dan aman dipakai di klien maupun server.
 */
export const DEFAULT_AFTER_LOGIN_PATH = "/";

const MAX_NEXT_LENGTH = 300;
/** Sengaja menolak karakter kontrol (CR/LF/NUL) pada jalur. */
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function sanitizeNextPath(value: string | null | undefined): string {
  if (typeof value !== "string") return DEFAULT_AFTER_LOGIN_PATH;
  const candidate = value.trim();
  if (candidate.length === 0 || candidate.length > MAX_NEXT_LENGTH) return DEFAULT_AFTER_LOGIN_PATH;
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return DEFAULT_AFTER_LOGIN_PATH;
  if (candidate.includes("\\") || CONTROL_CHARS.test(candidate)) return DEFAULT_AFTER_LOGIN_PATH;
  // Halaman masuk tidak boleh mengarahkan ke dirinya sendiri.
  if (candidate === "/masuk" || candidate.startsWith("/masuk?") || candidate.startsWith("/masuk/")) {
    return DEFAULT_AFTER_LOGIN_PATH;
  }
  return candidate;
}
