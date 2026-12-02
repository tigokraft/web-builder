import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type { CraftFontMetrics, FontsFile } from "@design-agent/rules";
import { inspectFont } from "../fonts/inspect.js";
import { readSfnt } from "../fonts/sfnt.js";
import { toSfntBytes } from "../fonts/woff2.js";

/**
 * Loads cap-height, x-height, and optical-sizing axis metadata from the first
 * file of each approved font pick (heading, body, mono). Missing or unreadable
 * picks are skipped silently so rules fall back to defaults.
 */
export async function loadCraftFontMetrics(
  root: string,
  fonts: FontsFile | null
): Promise<Record<string, CraftFontMetrics>> {
  const out: Record<string, CraftFontMetrics> = {};
  if (!fonts) {
    return out;
  }

  const { heading, body, mono } = fonts.selection;
  const picks = [heading, body, ...(mono ? [mono] : [])];

  for (const pick of picks) {
    if (Object.hasOwn(out, pick.family)) {
      continue;
    }
    const firstFile = pick.files[0];
    if (!firstFile) {
      continue;
    }
    try {
      const rawBytes = await fsPromises.readFile(
        path.resolve(root, firstFile.path)
      );
      const sfntBytes = await toSfntBytes(rawBytes);
      const info = inspectFont(readSfnt(sfntBytes));
      out[pick.family] = {
        capHeightRatio: info.metrics.capHeightRatio,
        xHeightRatio: info.metrics.xHeightRatio,
        hasOpsz: info.axes.some((axis) => axis.tag === "opsz"),
      };
    } catch {
      // Skip missing or invalid font files silently; callers fall back to defaults.
    }
  }

  return out;
}
