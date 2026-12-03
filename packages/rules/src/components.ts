import type {
  ComponentsFile,
  TokensFile,
  FlattenedToken,
  ValidationResult,
  Issue,
} from "./schema.js";
import { colorFormatHtmlIssues } from "./color/format.js";
import { flattenTokens } from "./schema.js";
import { parsePx } from "./tokens.js";

export function validateComponents(
  file: ComponentsFile,
  tokens: TokensFile | FlattenedToken[]
): ValidationResult {
  const flattened: FlattenedToken[] = Array.isArray(tokens)
    ? tokens
    : flattenTokens(tokens);

  const tokenMap = new Map<string, FlattenedToken>();
  for (const t of flattened) {
    tokenMap.set(t.path, t);
  }

  const issues: Issue[] = [];

  for (const comp of file.components) {
    // 1. (token-ref) every path in component.tokens must exist in tokens. error.
    for (const tokenPath of comp.tokens) {
      if (!tokenMap.has(tokenPath)) {
        issues.push({
          rule: "token-ref",
          severity: "error",
          path: `${comp.id}.tokens.${tokenPath}`,
          message: `Token path "${tokenPath}" used in component "${comp.id}" does not exist in design tokens.`,
        });
      }
    }

    const html = comp.html || "";

    // 2. (raw-color) html contains a hex color, rgb(, hsl( or oklch( literal: error, fix says use var(--color-...).
    const hexMatch = html.match(
      /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/
    );
    const fnColorMatch = html.match(/\b(rgb|rgba|hsl|hsla|oklch)\s*\(/i);
    if (hexMatch || fnColorMatch) {
      const matchStr = hexMatch ? hexMatch[0] : fnColorMatch![0];
      issues.push({
        rule: "raw-color",
        severity: "error",
        path: `${comp.id}.html`,
        message: `Component "${comp.id}" HTML contains raw color literal: "${matchStr}".`,
        fix: "use var(--color-...)",
      });
    } else {
      issues.push(...colorFormatHtmlIssues(`${comp.id}.html`, html));
    }

    // 3. (raw-radius) html contains border-radius with a px number not inside var(: error.
    const radiusRegex = /border(-[a-z]+)*-radius\s*:\s*([^;"]+)/gi;
    let radiusMatch: RegExpExecArray | null;
    while ((radiusMatch = radiusRegex.exec(html)) !== null) {
      const val = radiusMatch[2];
      if (!val) continue;
      const withoutVars = val.replace(/var\([^)]*\)/g, "");
      if (/\b\d+\s*px\b/i.test(withoutVars)) {
        issues.push({
          rule: "raw-radius",
          severity: "error",
          path: `${comp.id}.html`,
          message: `Component "${comp.id}" HTML contains raw border-radius px literal not inside var().`,
          fix: "use var(--radius-...)",
        });
        break;
      }
    }

    // 4. (raw-spacing) padding, margin or gap with px numbers other than 0 and 1px: warning.
    const spacingRegex = /\b(padding|margin|gap)(-[a-z]+)*\s*:\s*([^;"]+)/gi;
    let spacingMatch: RegExpExecArray | null;
    while ((spacingMatch = spacingRegex.exec(html)) !== null) {
      const val = spacingMatch[3];
      if (!val) continue;
      const withoutVars = val.replace(/var\([^)]*\)/g, "");
      const pxNumRegex = /\b(\d+(?:\.\d+)?)\s*px\b/gi;
      let pxMatch: RegExpExecArray | null;
      while ((pxMatch = pxNumRegex.exec(withoutVars)) !== null) {
        const pxStr = pxMatch[1];
        if (!pxStr) continue;
        const num = parseFloat(pxStr);
        if (num !== 0 && num !== 1) {
          issues.push({
            rule: "raw-spacing",
            severity: "warning",
            path: `${comp.id}.html`,
            message: `Component "${comp.id}" HTML contains raw spacing px literal (${num}px) other than 0 or 1px.`,
            fix: "use var(--space-...)",
          });
          break;
        }
      }
    }

    // 5. (concentric) for each nesting entry: inner must equal max(0, outer minus padding) within 1px. error, fix gives the correct value.
    if (comp.nesting && Array.isArray(comp.nesting)) {
      for (let i = 0; i < comp.nesting.length; i++) {
        const entry = comp.nesting[i];
        if (!entry) continue;
        const outerToken = tokenMap.get(entry.outer);
        const paddingToken = tokenMap.get(entry.padding);
        const innerToken = tokenMap.get(entry.inner);

        const outerVal = parsePx(outerToken?.resolvedValue);
        const paddingVal = parsePx(paddingToken?.resolvedValue);
        const innerVal = parsePx(innerToken?.resolvedValue);

        if (outerVal !== null && paddingVal !== null && innerVal !== null) {
          const expectedInner = Math.max(0, outerVal - paddingVal);
          if (Math.abs(innerVal - expectedInner) > 1) {
            issues.push({
              rule: "concentric",
              severity: "error",
              path: `${comp.id}.nesting[${i}]`,
              message: `Concentric radius violation in component "${comp.id}": inner radius (${innerVal}px from ${entry.inner}) must equal max(0, outer (${outerVal}px) - padding (${paddingVal}px)) = ${expectedInner}px (within 1px).`,
              fix: `${expectedInner}px`,
            });
          }
        }
      }
    }

    // 6. (states) interactive components (name or id contains button, input, link, select, checkbox, switch, tab) must list states default, hover, pressed, focus, disabled. error for each missing.
    const nameId = `${comp.name} ${comp.id}`.toLowerCase();
    const interactiveKeywords = [
      "button",
      "input",
      "link",
      "select",
      "checkbox",
      "switch",
      "tab",
    ];
    const isInteractive = interactiveKeywords.some((kw) =>
      nameId.includes(kw)
    );

    if (isInteractive) {
      const requiredStates = [
        "default",
        "hover",
        "pressed",
        "focus",
        "disabled",
      ];
      for (const st of requiredStates) {
        if (!comp.states.includes(st)) {
          issues.push({
            rule: "states",
            severity: "error",
            path: `${comp.id}.states`,
            message: `Interactive component "${comp.id}" is missing required state "${st}".`,
            fix: `Add state "${st}" to component states.`,
          });
        }
      }
    }
  }

  const ok = issues.every((i) => i.severity !== "error");
  return { ok, issues };
}
