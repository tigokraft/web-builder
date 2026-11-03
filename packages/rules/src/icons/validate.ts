import type { Issue } from "../schema.js";
import type { IconsFile } from "./schema.js";
import { findSvgRefs } from "./svg.js";

export interface IconMarkup {
  /** Issue path prefix, e.g. components.button or screens.overview. */
  path: string;
  html: string;
}

/**
 * Checks that every inline icon comes from the chosen library and was added
 * with icons_add. SVGs that are not icons carry data-allow-svg.
 */
export function validateIcons(items: IconMarkup[], icons: IconsFile | null): Issue[] {
  const issues: Issue[] = [];
  const added = new Set((icons?.icons ?? []).map((i) => i.name));
  let reportedUnset = false;

  for (const item of items) {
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
      if (ref.library !== undefined && ref.library !== icons.library) {
        issues.push({
          rule: "icon-mixed-library",
          severity: "error",
          path: item.path,
          message: `Icon "${ref.library}:${ref.name}" is not from the chosen library "${icons.library}".`,
          fix: `Replace it with a ${icons.library} icon from icons_search and icons_add.`,
        });
      } else if (!added.has(ref.name)) {
        issues.push({
          rule: "icon-unknown",
          severity: "error",
          path: item.path,
          message: `Icon "${ref.name}" is not in design/icons.json.`,
          fix: `Call icons_add with "${ref.name}".`,
        });
      }
    }
  }
  return issues;
}
