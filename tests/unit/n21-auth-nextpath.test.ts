/**
 * N21-2 — parameter `next` pada halaman masuk hanya boleh mengarah ke jalur DI DALAM aplikasi (cegah open redirect).
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_AFTER_LOGIN_PATH, sanitizeNextPath } from "@/lib/auth/nextPath";

describe("N21-2 · sanitizeNextPath", () => {
  it("menerima jalur relatif aplikasi (dengan query/hash)", () => {
    expect(sanitizeNextPath("/")).toBe("/");
    expect(sanitizeNextPath("/sumber-data")).toBe("/sumber-data");
    expect(sanitizeNextPath("/kejadian/live_x?tab=2#atas")).toBe("/kejadian/live_x?tab=2#atas");
  });

  it.each([
    "//evil.example/path",
    "///evil.example",
    "https://evil.example/",
    "http://evil.example",
    "javascript:alert(1)",
    "/\\evil.example",
    "\\\\evil.example",
    "evil.example/path",
    "/ok\r\nSet-Cookie: x=1",
    "/ok\u0000",
    "",
    "   ",
  ])("menolak %j ⇒ jalur bawaan", (value) => {
    expect(sanitizeNextPath(value)).toBe(DEFAULT_AFTER_LOGIN_PATH);
  });

  it("menolak nilai bukan teks dan yang terlalu panjang", () => {
    expect(sanitizeNextPath(null)).toBe(DEFAULT_AFTER_LOGIN_PATH);
    expect(sanitizeNextPath(undefined)).toBe(DEFAULT_AFTER_LOGIN_PATH);
    expect(sanitizeNextPath(`/${"a".repeat(400)}`)).toBe(DEFAULT_AFTER_LOGIN_PATH);
  });

  it("tidak mengarahkan kembali ke halaman masuk itu sendiri (hindari putaran)", () => {
    expect(sanitizeNextPath("/masuk")).toBe(DEFAULT_AFTER_LOGIN_PATH);
    expect(sanitizeNextPath("/masuk?next=%2Fsumber-data")).toBe(DEFAULT_AFTER_LOGIN_PATH);
  });
});
