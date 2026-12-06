import fs from "node:fs";
import path from "node:path";
import { buildDiyRegionFallback, getDiyRegionDir } from "../src/lib/region/diy";

async function tryCheckRemoteSource(url: string): Promise<boolean> {
  if (!process.argv.includes("--try-remote")) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url, { method: "HEAD", signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function main(): Promise<void> {
  const targetDir = getDiyRegionDir();
  fs.mkdirSync(targetDir, { recursive: true });

  const remoteOk = await tryCheckRemoteSource(
    "https://data.humdata.org/dataset/cod-ab-idn"
  );

  const bundle = buildDiyRegionFallback();
  if (remoteOk) {
    bundle.pack.sourceMode = "remote_open_data";
  }

  fs.writeFileSync(
    path.join(targetDir, "pack.json"),
    `${JSON.stringify(bundle.pack, null, 2)}\n`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(targetDir, "admin.geojson"),
    `${JSON.stringify(bundle.admin, null, 2)}\n`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(targetDir, "rivers.geojson"),
    `${JSON.stringify(bundle.rivers, null, 2)}\n`,
    "utf8"
  );
  fs.writeFileSync(path.join(targetDir, "SUMBER.md"), bundle.sumberMd, "utf8");

  console.log(
    `[fetch-diy-region] Paket wilayah DIY siap di ${targetDir} (${bundle.pack.totalKabupaten} kab/kota, ${bundle.pack.totalKapanewon} kapanewon/kemantren, ${bundle.admin.features.length} poligon, ${bundle.rivers.features.length} sungai, mode: ${bundle.pack.sourceMode}).`
  );
}

main().catch((err: unknown) => {
  console.error("[fetch-diy-region] Gagal menghasilkan paket wilayah DIY:", err);
  process.exit(1);
});
