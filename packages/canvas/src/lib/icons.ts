import type { IconEntry, IconSecondarySet, IconsFile, Review } from "@design-agent/rules";
import { approvedCustomIcons, CUSTOM_REFERENCE_MIN, iconEntryKey } from "@design-agent/rules";
import type { CanvasIcons } from "./types";

export interface IconCardStyle {
  style: string;
  active: boolean;
  file: string;
  svg: string | null;
}

export interface IconCard {
  /** The icon name, "set:name" for a secondary set. */
  name: string;
  set?: string;
  custom: IconEntry["custom"];
  usage: string[];
  styles: IconCardStyle[];
}

/** One card per icon name and set: custom icons first, then library icons, each by name. */
export function iconCards(icons: CanvasIcons | null | undefined): IconCard[] {
  if (!icons) return [];
  const { file, svgs } = icons;
  const byName = new Map<string, IconCard>();
  for (const entry of file.icons) {
    const name = entry.set ? `${entry.set}:${entry.name}` : entry.name;
    let card = byName.get(name);
    if (!card) {
      card = { name, ...(entry.set ? { set: entry.set } : {}), custom: undefined, usage: [], styles: [] };
      byName.set(name, card);
    }
    if (entry.custom) card.custom = entry.custom;
    if (entry.usage && !card.usage.includes(entry.usage)) card.usage.push(entry.usage);
    card.styles.push({
      style: entry.style,
      active: entry.style === file.activeStyle,
      file: entry.file,
      svg: svgs[iconEntryKey(entry)] ?? null,
    });
  }
  for (const card of byName.values()) card.styles.sort((a, b) => Number(a.active) - Number(b.active));
  return [...byName.values()].sort(
    (a, b) => Number(Boolean(b.custom)) - Number(Boolean(a.custom)) || a.name.localeCompare(b.name)
  );
}

export function customCount(icons: CanvasIcons | null | undefined): number {
  return iconCards(icons).filter((c) => c.custom).length;
}

/** Sets the rendered size of stored icon markup (stored files are 24px). */
export function sizedSvg(svg: string, size: number): string {
  return svg.replace(/\swidth="[^"]*"/, ` width="${size}"`).replace(/\sheight="[^"]*"/, ` height="${size}"`);
}

export function libraryLabel(file: IconsFile): string {
  if (file.name) return file.name;
  const names: Record<string, string> = {
    neat: "Neat Icons",
    lucide: "Lucide",
    phosphor: "Phosphor",
    hugeicons: "Hugeicons",
    iconoir: "Iconoir",
    tabler: "Tabler Icons",
    lineicons: "Lineicons",
  };
  return names[file.library] ?? file.library;
}

/** Keyline overlay for the 24 unit grid: unit lines, the 1 to 23 live area, and the center cross. */
export const KEYLINE_GRID = Array.from({ length: 23 }, (_, i) => i + 1);
export const LIVE_AREA = { min: 1, max: 23 };

/** Where the set comes from, as the board shows it: "Iconify mdi 1.2.3" or the npm package. */
export function sourceLabel(file: IconsFile): string {
  if (file.origin === "iconify") return `Iconify ${file.library} ${file.source.version}`;
  if (file.origin === "upload") return `Your upload, ${file.source.package}`;
  return `${file.source.package} ${file.source.version}`;
}

const LICENSE_STATUS: Record<NonNullable<IconsFile["licenseStatus"]>, string> = {
  allowed: "used without asking",
  attribution: "credit required",
  approved: "approved by you",
};

export function licenseStatusLabel(file: Pick<IconsFile, "licenseStatus">): string | null {
  return file.licenseStatus ? LICENSE_STATUS[file.licenseStatus] : null;
}

export interface SecondarySetSummary {
  library: string;
  /** "Tabler Icons outline, 2px line" */
  label: string;
  source: string;
  license: string;
  licenseUrl?: string;
  /** Each measure compared with the primary style when the set was accepted. */
  match: string[];
}

/** The secondary sets beside the primary, as the board lists them. */
export function secondarySets(file: IconsFile): SecondarySetSummary[] {
  return (file.secondary ?? []).map((s: IconSecondarySet) => {
    const status = licenseStatusLabel(s);
    return {
      library: s.library,
      label: `${s.name ?? s.library} ${s.style}, ${s.strokeWidth}px line`,
      source: s.origin === "iconify" ? `Iconify ${s.library} ${s.source.version}` : s.origin === "upload" ? `Your upload, ${s.source.package}` : `${s.source.package} ${s.source.version}`,
      license: status ? `${s.license}, ${status}` : s.license,
      ...(s.licenseUrl ? { licenseUrl: s.licenseUrl } : {}),
      match: s.match,
    };
  });
}

export interface CustomSetSummary {
  /** "Stroke, sharp corners, square caps, 2px line" */
  spec: string;
  approved: number;
  /** What the next icon is checked against. */
  reference: string;
}

/** The spec of a custom set and what its icons are measured against; null for library sets. */
export function customSetSummary(file: IconsFile, reviews: Review[]): CustomSetSummary | null {
  if (file.origin !== "custom") return null;
  const base = file.styles?.[file.style];
  if (!base) return null;
  const spec = [
    base.kind === "stroke" ? "Stroke" : "Filled",
    `${base.corners} corners`,
    ...(base.caps ? [`${base.caps} caps`] : []),
    `${file.strokeWidth}px line`,
  ].join(", ");
  const approved = approvedCustomIcons(file.icons.filter((e) => e.style === file.style), reviews).length;
  const reference =
    approved >= CUSTOM_REFERENCE_MIN
      ? `your ${approved} approved icons`
      : `curated ${base.kind === "stroke" ? "stroke" : "filled"} icon bands until ${CUSTOM_REFERENCE_MIN} are approved at the kit gate (${approved} so far)`;
  return { spec, approved, reference };
}
