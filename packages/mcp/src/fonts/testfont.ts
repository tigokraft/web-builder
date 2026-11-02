import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { buildNameTable, readNames } from "./name-table.js";
import { readSfnt, writeSfnt } from "./sfnt.js";

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Inter (OFL, no Reserved Font Name) subset to " 0-9 a-g i l n o r s t x A H I Q . , é" and U+0301
 * with both variable axes and every layout feature. testdata/OFL.txt is its license.
 */
export function interSubset(): Buffer {
  return fs.readFileSync(path.join(here, "testdata", "inter-subset.ttf"));
}

export function interLicenseText(): string {
  return fs.readFileSync(path.join(here, "testdata", "OFL.txt"), "utf-8");
}

/**
 * The test font with name records replaced (Windows English; null removes the
 * ID) and an optional OS/2 fsType.
 */
export function interVariant(names: Record<number, string | null>, fsType?: number): Buffer {
  const sfnt = readSfnt(interSubset());
  const records = readNames(sfnt).filter((r) => !(r.nameID in names));
  for (const [id, value] of Object.entries(names)) {
    if (value === null) continue;
    records.push({ platformID: 3, encodingID: 1, languageID: 0x409, nameID: Number(id), value });
  }
  sfnt.tables.set("name", buildNameTable(records));
  if (fsType !== undefined) {
    const os2 = Buffer.from(sfnt.tables.get("OS/2") as Buffer);
    os2.writeUInt16BE(fsType, 8);
    sfnt.tables.set("OS/2", os2);
  }
  return writeSfnt(sfnt);
}
