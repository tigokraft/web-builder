/** How a license lets the skill use an icon set. */
export interface IconLicensePolicy {
  /** allowed: use it; attribution: use it and credit the author; approval: ask the user first. */
  status: "allowed" | "attribution" | "approval";
  /** Free for commercial use in a product. */
  commercial: boolean;
  reason: string;
  obligations: string[];
}

const PERMISSIVE = new Set(["MIT", "ISC", "Apache-2.0", "CC0-1.0", "0BSD", "BSD-2-Clause", "BSD-3-Clause", "Unlicense"]);

/**
 * Sorts an icon set's SPDX license id into the policy the user chose (2026-11-18):
 * permissive licenses are used, CC BY is used with credits, anything else
 * (copyleft, share-alike, non-commercial, unknown) waits for the user's approval.
 */
export function iconLicensePolicy(spdx: string | undefined, title?: string): IconLicensePolicy {
  const raw = (spdx ?? "").trim();
  const id = raw.toLowerCase() === "unknown" ? "" : raw;
  const label = id || (title?.trim().toLowerCase() === "unknown" ? "" : title?.trim()) || "no license";
  if (PERMISSIVE.has(id)) {
    return { status: "allowed", commercial: true, reason: `${label} is permissive`, obligations: ["Keep the license notice (design/icons/LICENSE.txt)."] };
  }
  if (/^CC-BY-\d/.test(id)) {
    return {
      status: "attribution",
      commercial: true,
      reason: `${label} allows use with credit to the author`,
      obligations: ["Credit the author and license where the product lists credits (design/icons/credits.json)."],
    };
  }
  if (/^CC-BY-(NC|ND)/.test(id) || /-NC-/.test(id)) {
    return { status: "approval", commercial: false, reason: `${label} forbids commercial use or changes`, obligations: ["Non-commercial use only, or no changes, per the license."] };
  }
  if (/^CC-BY-SA/.test(id)) {
    return { status: "approval", commercial: true, reason: `${label} is share-alike`, obligations: ["Credit the author; changed icons must be shared under the same license."] };
  }
  if (/^(A|L)?GPL/.test(id)) {
    return { status: "approval", commercial: true, reason: `${label} is copyleft`, obligations: ["Distributing the icons may require the product or the icons to be released under the same license."] };
  }
  if (id) return { status: "approval", commercial: true, reason: `${label} is not on the list of licenses used without asking`, obligations: [`Follow the terms of ${label}.`] };
  return { status: "approval", commercial: false, reason: "the set states no license", obligations: ["Confirm with the author that the icons may be used."] };
}
