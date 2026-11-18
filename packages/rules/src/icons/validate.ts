import type { Issue } from "../schema.js";
import type { IconsFile } from "./schema.js";
import { findSvgRefs } from "./svg.js";

export interface IconMarkup {
  /** Issue path prefix, e.g. components.button or screens.overview. */
  path: string;
  html: string;
}

/**
 * Checks that every inline icon comes from the chosen library or one of its
 * secondary sets and was added with icons_add. SVGs that are not icons carry
 * data-allow-svg.
 */
export function validateIcons(items: IconMarkup[], icons: IconsFile | null): Issue[] {
  const issues: Issue[] = [];
  const added = new Set((icons?.icons ?? []).filter((i) => !i.custom).map((i) => `${i.set ?? icons?.library}:${i.name}`));
  const secondary = new Set((icons?.secondary ?? []).map((s) => s.library));
  const custom = new Set((icons?.icons ?? []).filter((i) => i.custom).map((i) => i.name));
  let reportedUnset = false;

  for (const item of items) {
    for (const control of unlabeledCustomIcons(item.html)) {
      issues.push({
        rule: "custom-icon-unlabeled",
        severity: "error",
        path: item.path,
        message: `<${control.tag}> shows custom icon "${control.icon}" with no visible text.`,
        fix: "Add a visible text label next to the icon. Custom icons are new metaphors users have not learned; an aria-label alone does not explain them.",
      });
    }
    const refs = findSvgRefs(item.html);
    const unregistered = refs.filter((r) => !r.allowed && r.name === undefined).length;
    if (unregistered > 0) {
      issues.push({
        rule: "icon-unregistered",
        severity: "warning",
        path: item.path,
        message: `${unregistered} inline <svg> without data-icon.`,
        fix: "Use the markup icons_add returns, or add data-allow-svg to an SVG that is not an icon.",
      });
    }
    for (const ref of refs) {
      if (ref.allowed || ref.name === undefined) continue;
      if (!icons) {
        if (!reportedUnset) {
          issues.push({
            rule: "icons-not-set",
            severity: "error",
            path: item.path,
            message: `Icon "${ref.name}" is used before an icon library is chosen.`,
            fix: "Call icons_libraries, then icons_set, then icons_add.",
          });
          reportedUnset = true;
        }
        continue;
      }
      if (ref.library === "custom") {
        if (!custom.has(ref.name)) {
          issues.push({
            rule: "icon-unknown",
            severity: "error",
            path: item.path,
            message: `Custom icon "${ref.name}" is not in design/icons.json.`,
            fix: `Draw it with icons_create as "${ref.name}", or use a library icon.`,
          });
        }
        continue;
      }
      const library = ref.library ?? icons.library;
      if (library !== icons.library && !secondary.has(library)) {
        const sets = [icons.library, ...secondary].join(", ");
        issues.push({
          rule: "icon-mixed-library",
          severity: "error",
          path: item.path,
          message: `Icon "${library}:${ref.name}" is not from the chosen library "${icons.library}"${secondary.size > 0 ? " or its secondary sets" : ""}.`,
          fix: `Replace it with an icon from ${sets} via icons_search and icons_add, or list ${library} as a secondary set in icons_set if its style matches.`,
        });
      } else if (!added.has(`${library}:${ref.name}`)) {
        const name = library === icons.library ? ref.name : `${library}:${ref.name}`;
        issues.push({
          rule: "icon-unknown",
          severity: "error",
          path: item.path,
          message: `Icon "${name}" is not in design/icons.json.`,
          fix: `Call icons_add with "${name}".`,
        });
      }
    }
  }
  return issues;
}

function visibleText(html: string): string {
  return html
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .trim();
}

/** Buttons and links whose only content is a custom icon. */
export function unlabeledCustomIcons(html: string): Array<{ tag: string; icon: string }> {
  const out: Array<{ tag: string; icon: string }> = [];
  for (const m of html.matchAll(/<(button|a)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const body = m[2] ?? "";
    const icon = body.match(/data-icon="custom:([^"]+)"/)?.[1];
    if (icon && visibleText(body) === "") out.push({ tag: (m[1] ?? "button").toLowerCase(), icon });
  }
  return out;
}
