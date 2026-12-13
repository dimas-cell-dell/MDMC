import { randomBytes } from "node:crypto";

/**
 * N21-2 — `npm.cmd run auth:gen-secret`: mencetak nilai acak 64 heksa untuk `MDIS_SESSION_SECRET`. Nilai TIDAK ditulis
 * ke berkas mana pun; pasang sebagai variabel lingkungan hosting/PowerShell Anda (jangan di-commit).
 */
const secret = randomBytes(32).toString("hex");
console.log("[auth:gen-secret] Nilai acak untuk MDIS_SESSION_SECRET (pasang sebagai variabel lingkungan; jangan di-commit):");
console.log(secret);
console.log('[auth:gen-secret] PowerShell (sesi ini): $env:MDIS_SESSION_SECRET = "<nilai di atas>"');
