import { z } from "zod";
import type { Issue } from "../schema.js";
import { IconLicenseStatusSchema } from "./schema.js";
import { parseAttrs } from "./svg.js";

/** Where logos come from: one-colour Simple Icons, or Gil Barbara's full-colour SVG Logos. */
export const LogoSourceIdSchema = z.enum(["simple-icons", "logos"]);
export type LogoSourceId = z.infer<typeof LogoSourceIdSchema>;

export interface LogoSource {
  id: LogoSourceId;
  name: string;
  /** mono logos take currentColor (or the brand hex); color logos keep their own colours. */
  kind: "mono" | "color";
  homepage: string;
  license: string;
  source: { package: string; version: string; tarball: string; integrity: string };
  notes: string;
}

/** Pinned logo packages; both CC0, checked against their npm integrity on download. */
export const LOGO_SOURCES: readonly LogoSource[] = [
  {
    id: "simple-icons",
    name: "Simple Icons",
    kind: "mono",
    homepage: "https://simpleicons.org",
    license: "CC0-1.0",
    source: {
      package: "simple-icons",
      version: "16.38.0",
      tarball: "https://registry.npmjs.org/simple-icons/-/simple-icons-16.38.0.tgz",
      integrity: "sha512-B0Wws90eL0Fm65aH35CA8kM+7/Zzgsaytt0DndBx7VFm3+o9HurVIVRQZ1hvqqYYIyNJq7ycn3kQm2v2FhiWSQ==",
    },
    notes: "One-colour brand marks on the 24 grid, with each brand's hex colour and guidelines. Some marks carry a license of their own.",
  },
  {
    id: "logos",
    name: "SVG Logos",
    kind: "color",
    homepage: "https://github.com/gilbarbara/logos",
    license: "CC0-1.0",
    source: {
      package: "@iconify-json/logos",
      version: "1.2.20",
      tarball: "https://registry.npmjs.org/@iconify-json/logos/-/logos-1.2.20.tgz",
      integrity: "sha512-HDSte2/+sgGNn9i/eYMiIRDbdigWxZe6EFauQGtxfRG/4sUtUBFgLIdxotKQysKNsFJlLYDFzPILOs3mh9viRQ==",
    },
    notes: "Full-colour logos by Gil Barbara. Names ending in -icon are the mark alone; the others include the wordmark.",
  },
];

export function getLogoSource(id: string): LogoSource | undefined {
  return LOGO_SOURCES.find((s) => s.id === id.trim().toLowerCase());
}

/** The line a marketing screen that shows logos carries. */
export const TRADEMARK_NOTE = "All product names, logos and brands are trademarks of their respective owners. Their use does not imply endorsement.";

export const LogoEntrySchema = z.object({
  name: z.string().min(1),
  source: LogoSourceIdSchema,
  /** Brand name as the source spells it. */
  title: z.string().min(1),
  file: z.string(),
  width: z.number().positive(),
  height: z.number().positive(),
  /** Brand colour without #, for mono logos. */
  hex: z.string().optional(),
  license: z.string(),
  licenseStatus: IconLicenseStatusSchema,
  licenseUrl: z.string().optional(),
  /** The brand's usage guidelines. */
  guidelines: z.string().optional(),
  usage: z.string().optional(),
  addedAt: z.string(),
});
export type LogoEntry = z.infer<typeof LogoEntrySchema>;

export const LogosFileSchema = z.object({
  version: z.literal(1),
  /** Package and version each logo source was loaded from. */
  sources: z.record(z.string(), z.object({ package: z.string(), version: z.string(), integrity: z.string().startsWith("sha512-") })),
  logos: z.array(LogoEntrySchema),
  updatedAt: z.string(),
});
export type LogosFile = z.infer<typeof LogosFileSchema>;

/** data-logo value of a logo: "source:name". */
export function logoRef(entry: Pick<LogoEntry, "source" | "name">): string {
  return `${entry.source}:${entry.name}`;
}

export interface LogoMarkup {
  path: string;
  html: string;
  /** Marketing screens that show logos carry the trademark line. */
  marketing?: boolean;
}

/** Every data-logo value on <svg> and <img> elements. */
export function findLogoRefs(html: string): string[] {
  const refs: string[] = [];
  for (const m of html.matchAll(/<(?:svg|img)\b[^>]*>/gi)) {
    const value = new Map(parseAttrs(m[0])).get("data-logo");
    if (value) refs.push(value);
  }
  return refs;
}

function visibleText(html: string): string {
  return html
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
}

/**
 * Logos must have been added with logos_add, and a marketing screen that shows
 * any carries a visible trademark line.
 */
export function validateLogos(items: LogoMarkup[], file: LogosFile | null): Issue[] {
  const issues: Issue[] = [];
  const added = new Set((file?.logos ?? []).map(logoRef));
  for (const item of items) {
    const refs = findLogoRefs(item.html);
    for (const ref of new Set(refs)) {
      if (added.has(ref)) continue;
      issues.push({
        rule: "logo-unknown",
        severity: "error",
        path: item.path,
        message: `Logo "${ref}" is not in design/logos.json.`,
        fix: `Call logos_add with "${ref}" and inline the svg it returns. Never draw or copy a logo.`,
      });
    }
    if (item.marketing && refs.length > 0 && !/trademark/i.test(visibleText(item.html))) {
      issues.push({
        rule: "logo-trademark",
        severity: "error",
        path: item.path,
        message: `The screen shows ${refs.length === 1 ? "a logo" : `${refs.length} logos`} but no trademark line.`,
        fix: `Add visible text near the logos or in the footer, for example: "${TRADEMARK_NOTE}"`,
      });
    }
  }
  return issues;
}
