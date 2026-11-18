import type { IconUploadSummary } from "./types";

/** Files an icon drop sends: SVGs, zips, license files and package.json. */
export function isIconUploadFile(name: string): boolean {
  const base = name.split("/").pop() ?? name;
  if (base.startsWith(".")) return false;
  return /\.(svg|zip)$/i.test(base) || /^(licen[cs]e|copying|unlicense)([.-][\w.-]*)?$/i.test(base) || base === "package.json";
}

/** Minimal shape of the File and Directory Entries API that drops expose. */
interface Entry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (ok: (f: File) => void, fail: (e: unknown) => void) => void;
  createReader?: () => { readEntries: (ok: (entries: Entry[]) => void, fail: (e: unknown) => void) => void };
}

async function walk(entry: Entry, prefix: string, out: Array<{ path: string; file: File }>): Promise<void> {
  const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (entry.isFile && entry.file) {
    if (!isIconUploadFile(rel)) return;
    const file = await new Promise<File>((ok, fail) => entry.file?.(ok, fail));
    out.push({ path: rel, file });
    return;
  }
  if (!entry.isDirectory || !entry.createReader || entry.name.startsWith(".") || entry.name === "__MACOSX") return;
  const reader = entry.createReader();
  // readEntries returns at most 100 entries per call; read until it returns none.
  for (;;) {
    const batch = await new Promise<Entry[]>((ok, fail) => reader.readEntries(ok, fail));
    if (batch.length === 0) break;
    for (const child of batch) await walk(child, rel, out);
  }
}

/** Every icon file in a drop, folders included, with paths relative to what was dropped. */
export async function droppedIconFiles(transfer: DataTransfer | null): Promise<Array<{ path: string; file: File }>> {
  if (!transfer) return [];
  const out: Array<{ path: string; file: File }> = [];
  const entries = [...transfer.items]
    .map((item) => (item.kind === "file" && "webkitGetAsEntry" in item ? (item.webkitGetAsEntry() as Entry | null) : null))
    .filter((e): e is Entry => e !== null);
  if (entries.length > 0) {
    for (const entry of entries) await walk(entry, "", out);
    return out;
  }
  return [...transfer.files].filter((f) => isIconUploadFile(f.name)).map((file) => ({ path: file.name, file }));
}

const STATUS: Record<IconUploadSummary["licenseStatus"], string> = {
  allowed: "used without asking",
  attribution: "credit required",
  approval: "needs your approval",
};

export function uploadLicenseLabel(upload: Pick<IconUploadSummary, "license" | "licenseStatus">): string {
  return `${upload.license.id === "unknown" ? "No license found" : upload.license.id}, ${STATUS[upload.licenseStatus]}`;
}

/** An uploaded icon at a display size; stored files carry a viewBox but no width or height. */
export function sampleSvg(svg: string, size: number): string {
  return svg.replace(/^<svg\b/, `<svg width="${size}" height="${size}" aria-hidden="true"`);
}

/** Skipped files grouped by reason, so a large drop reads as a short list. */
export function skippedByReason(skipped: IconUploadSummary["skipped"]): Array<{ reason: string; files: string[] }> {
  const groups = new Map<string, string[]>();
  for (const s of skipped) {
    const plain = s.reason.replace(/\s*\([^)]*\)/g, "").replace(/drawn on [\d.]+;/, "drawn on another size;").replace(/^is /, "").trim();
    const reason = plain.charAt(0).toUpperCase() + plain.slice(1);
    groups.set(reason, [...(groups.get(reason) ?? []), s.file]);
  }
  return [...groups].map(([reason, files]) => ({ reason, files }));
}
