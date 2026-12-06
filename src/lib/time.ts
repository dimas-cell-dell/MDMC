export const WORLD_DATE = "2026-12-07";
export const WORLD_TZ_OFFSET = "+07:00";
export const WORLD_START_HHMM = "05:30";
export const WORLD_END_HHMM = "22:00";
export const WORLD_START_ISO = `${WORLD_DATE}T${WORLD_START_HHMM}:00${WORLD_TZ_OFFSET}`;

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidHhmm(value: string): boolean {
  return HHMM_REGEX.test(value);
}

export function hhmmToMinutes(hhmm: string): number {
  const match = HHMM_REGEX.exec(hhmm);
  if (!match) {
    throw new Error(`Format jam dunia tidak valid (harus HH:MM): '${hhmm}'`);
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

export function minutesToHhmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function hhmmToIso(hhmm: string): string {
  if (!isValidHhmm(hhmm)) {
    throw new Error(`Format jam dunia tidak valid (harus HH:MM): '${hhmm}'`);
  }
  return `${WORLD_DATE}T${hhmm}:00${WORLD_TZ_OFFSET}`;
}

export function isoToHhmm(iso: string): string {
  const match = /T(\d{2}:\d{2})/.exec(iso);
  if (!match || !match[1]) {
    throw new Error(`Format timestamp dunia ISO tidak valid: '${iso}'`);
  }
  return match[1];
}

export function addMinutesToIso(iso: string, deltaMinutes: number): string {
  const current = hhmmToMinutes(isoToHhmm(iso));
  return hhmmToIso(minutesToHhmm(current + deltaMinutes));
}

export function isoToDate(iso: string): Date {
  if (!iso || iso.trim().length < 10) {
    throw new Error(`String ISO wajib diisi untuk konversi Date deterministik: '${iso}'`);
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`String ISO tidak valid: '${iso}'`);
  }
  return parsed;
}
