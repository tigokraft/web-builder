import type { IconEntry, IconsFile } from "@design-agent/rules";
import type { CanvasIcons } from "./types";

export interface IconCardStyle {
  style: string;
  active: boolean;
  file: string;
  svg: string | null;
}

export interface IconCard {
  name: string;
  custom: IconEntry["custom"];
  usage: string[];
  styles: IconCardStyle[];
}

/** One card per icon name: custom icons first, then library icons, each by name. */
export function iconCards(icons: CanvasIcons | null | undefined): IconCard[] {
  if (!icons) return [];
  const { file, svgs } = icons;
  const byName = new Map<string, IconCard>();
  for (const entry of file.icons) {
    let card = byName.get(entry.name);
    if (!card) {
      card = { name: entry.name, custom: undefined, usage: [], styles: [] };
      byName.set(entry.name, card);
    }
    if (entry.custom) card.custom = entry.custom;
    if (entry.usage && !card.usage.includes(entry.usage)) card.usage.push(entry.usage);
    card.styles.push({
      style: entry.style,
      active: entry.style === file.activeStyle,
      file: entry.file,
      svg: svgs[`${entry.name}|${entry.style}`] ?? null,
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

export function licenseStatusLabel(file: IconsFile): string | null {
  return file.licenseStatus ? LICENSE_STATUS[file.licenseStatus] : null;
}
