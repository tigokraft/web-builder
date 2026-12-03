import * as crypto from "node:crypto";
import type {
  ArtDirectionFile,
  FontPick,
  FontsFile,
  GuardrailsFile,
  IconLicenseRequest,
  LandingDeal,
} from "@design-agent/rules";

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? "null" : stableStringify(item))).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts: string[] = [];
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined) {
      parts.push(`${JSON.stringify(key)}:${stableStringify(val)}`);
    }
  }
  return `{${parts.join(",")}}`;
}

export function guardrailsHash(
  guardrails: GuardrailsFile,
  deal?: LandingDeal | null,
  artDirection?: ArtDirectionFile | null
): string {
  const dealSubject = deal
    ? {
        kind: deal.kind,
        parts: deal.parts,
        vetoes: deal.vetoes.map((v) => ({
          part: v.part,
          option: v.option,
          reason: v.reason,
        })),
      }
    : undefined;
  const subject =
    dealSubject || artDirection
      ? {
          ...guardrails,
          ...(dealSubject ? { deal: dealSubject } : {}),
          ...(artDirection ? { artDirection } : {}),
        }
      : guardrails;
  const json = stableStringify(subject);
  return crypto.createHash("sha256").update(json).digest("hex").slice(0, 16);
}

export function fontsHash(fonts: FontsFile): string {
  const { heading, body, mono } = fonts.selection;
  // Customizations and upload license confirmations change what is approved;
  // the key is absent otherwise so earlier approvals keep their hash.
  const extra = (pick: FontPick | undefined): unknown =>
    pick && (pick.customized || pick.source === "upload")
      ? {
          family: pick.family,
          operations: pick.customized?.operations,
          customizedAt: pick.customized?.customizedAt,
          licenseConfirmed: pick.licenseConfirmed,
        }
      : undefined;
  const custom = { heading: extra(heading), body: extra(body), mono: extra(mono) };
  const json = stableStringify({
    heading: heading.id,
    body: body.id,
    mono: mono?.id,
    rationale: fonts.rationale,
    custom: Object.values(custom).some((v) => v !== undefined) ? custom : undefined,
  });
  return crypto.createHash("sha256").update(json).digest("hex").slice(0, 16);
}

/** What the user approves at the icon-license gate: the set, its pinned version and its license. */
export function iconLicenseHash(request: IconLicenseRequest): string {
  const { library, package: pkg, version, license } = request;
  return crypto.createHash("sha256").update(stableStringify({ library, package: pkg, version, license })).digest("hex").slice(0, 16);
}
