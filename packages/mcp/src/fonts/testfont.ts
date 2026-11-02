import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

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
