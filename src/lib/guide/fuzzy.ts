/**
 * N23-4 - pencarian fuzzy deterministik untuk Palet Perintah. Murni; urutan hasil stabil (skor turun, lalu urutan registri).
 */
import type { Permission } from "@/lib/auth/roles";
import { GUIDE_COMMANDS, type GuideCommand } from "./registry";

export function normalizeQuery(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j += 1) {
    if (haystack[j] === needle[i]) i += 1;
  }
  return i === needle.length;
}

/** Skor satu token terhadap satu perintah; 0 = tidak cocok. */
function tokenScore(token: string, label: string, keywords: readonly string[]): number {
  const words = label.split(/[\s&:()/-]+/).filter(Boolean);
  let best = 0;
  if (label === token) best = Math.max(best, 40);
  if (words.some((w) => w === token)) best = Math.max(best, 24);
  if (words.some((w) => w.startsWith(token))) best = Math.max(best, 18);
  if (label.includes(token)) best = Math.max(best, 12);
  for (const k of keywords) {
    if (k === token) best = Math.max(best, 16);
    else if (k.startsWith(token)) best = Math.max(best, 11);
    else if (k.includes(token)) best = Math.max(best, 7);
  }
  if (best === 0 && token.length >= 3 && isSubsequence(token, label.replace(/\s+/g, ""))) best = 2;
  return best;
}

export function scoreCommand(query: string, command: GuideCommand): number {
  const q = normalizeQuery(query);
  if (!q) return 1;
  const label = normalizeQuery(command.label);
  const keywords = command.keywords.map(normalizeQuery);
  let total = 0;
  for (const token of q.split(" ")) {
    const s = tokenScore(token, label, keywords);
    if (s === 0) return 0;
    total += s;
  }
  if (label.startsWith(q)) total += 10;
  return total;
}

export function canUseCommand(command: GuideCommand, permissions: readonly Permission[]): boolean {
  return command.requires === undefined || permissions.includes(command.requires);
}

export interface SearchResult {
  command: GuideCommand;
  score: number;
}

/**
 * Cari perintah untuk satu peran. Perintah yang membutuhkan izin yang tidak dimiliki peran TIDAK dikembalikan.
 * Tanpa kueri: urutan registri (aksi cepat lebih dulu), dibatasi `limit`.
 */
export function searchCommands(
  query: string,
  permissions: readonly Permission[],
  limit = 8,
  commands: readonly GuideCommand[] = GUIDE_COMMANDS
): SearchResult[] {
  const scored: Array<SearchResult & { order: number }> = [];
  commands.forEach((command, order) => {
    if (!canUseCommand(command, permissions)) return;
    const score = scoreCommand(query, command);
    if (score > 0) scored.push({ command, score, order });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, limit).map(({ command, score }) => ({ command, score }));
}
