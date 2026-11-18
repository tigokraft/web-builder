import type { IconLicenseRequest } from "@design-agent/rules";
import { getLogoSource, logoRef } from "@design-agent/rules";
import { licenseStatusLabel } from "./icons";
import type { CanvasLogos } from "./types";

export interface LogoCard {
  ref: string;
  title: string;
  /** "Simple Icons 16.38.0" */
  source: string;
  svg: string | null;
  /** "CC0-1.0, used without asking" */
  license: string;
  licenseUrl?: string;
  guidelines?: string;
  hex?: string;
  usage?: string;
}

/** One card per logo, by title. */
export function logoCards(logos: CanvasLogos | null | undefined): LogoCard[] {
  if (!logos) return [];
  return logos.file.logos
    .map((l) => {
      const ref = logoRef(l);
      const status = licenseStatusLabel(l);
      const version = logos.file.sources[l.source]?.version;
      return {
        ref,
        title: l.title,
        source: `${getLogoSource(l.source)?.name ?? l.source}${version ? ` ${version}` : ""}`,
        svg: logos.svgs[ref] ?? null,
        license: status ? `${l.license}, ${status}` : l.license,
        ...(l.licenseUrl ? { licenseUrl: l.licenseUrl } : {}),
        ...(l.guidelines ? { guidelines: l.guidelines } : {}),
        ...(l.hex ? { hex: `#${l.hex}` } : {}),
        ...(l.usage ? { usage: l.usage } : {}),
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title) || a.ref.localeCompare(b.ref));
}

/** Where a license request's set or logo comes from, for the approval card. */
export function licenseRequestSource(request: IconLicenseRequest): string {
  const logo = getLogoSource(request.library);
  if (logo) return `the ${logo.name} package ${request.version}`;
  if (request.library.startsWith("upload-")) return `your upload in ${request.package}`;
  return `Iconify ${request.library} ${request.version}`;
}
