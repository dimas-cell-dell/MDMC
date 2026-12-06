import fs from "node:fs";
import path from "node:path";
import { getDiyRegionDir } from "../src/lib/region/diy";
import { buildEnrichedDiyBoundaries } from "../src/lib/region/boundaries";

function main(): void {
  const targetDir = getDiyRegionDir();
  fs.mkdirSync(targetDir, { recursive: true });

  const bundle = buildEnrichedDiyBoundaries();

  fs.writeFileSync(
    path.join(targetDir, "province.geojson"),
    `${JSON.stringify(bundle.province, null, 2)}\n`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(targetDir, "kabupaten.geojson"),
    `${JSON.stringify(bundle.kabupaten, null, 2)}\n`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(targetDir, "kalurahan.geojson"),
    `${JSON.stringify(bundle.kalurahan, null, 2)}\n`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(targetDir, "rivers-7.geojson"),
    `${JSON.stringify(bundle.rivers7, null, 2)}\n`,
    "utf8"
  );

  console.log(
    `[enrich-diy-boundaries] Batas administratif DIY diperkaya di ${targetDir}: ` +
      `${bundle.province.features.length} provinsi, ` +
      `${bundle.kabupaten.features.length} kab/kota, ` +
      `${bundle.kalurahan.features.length} kalurahan koridor, ` +
      `${bundle.rivers7.features.length} sungai utama.`
  );
}

main();
