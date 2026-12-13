/**
 * N23-1 - penjaga nama orang. Teks briefing/jawaban hanya boleh memuat jabatan, bukan nama orang nyata (AGENTS.md §4.8).
 * Penjaga ini heuristik: menandai gelar/sapaan yang lazim mengawali atau mengikuti nama pribadi.
 */
const HONORIFIC = /\b(?:Dr|Drs|Dra|Prof|Ir|Hj?|Bapak|Ibu|Sdr|Sdri|Ust|Ustaz|Ustadz|Kyai|Kiai)\.?\s+[A-Z][a-z]+/;
const DEGREE_SUFFIX = /,\s*(?:S|M)\.[A-Za-z]{1,6}\b/;

export function findPersonNameHints(text: string): string[] {
  const hits: string[] = [];
  const honorific = HONORIFIC.exec(text);
  if (honorific) hits.push(honorific[0]);
  const degree = DEGREE_SUFFIX.exec(text);
  if (degree) hits.push(degree[0]);
  return hits;
}
