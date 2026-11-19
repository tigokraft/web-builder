import type { Issue, TokensFile } from "./schema.js";
import { flattenTokens } from "./schema.js";
import { parseHtml, findAll, textOf } from "./copy-html.js";

export interface MotionComponentInput {
  id: string;
  html: string;
}

export interface MotionScreenInput {
  id: string;
  html: string;
  components: string[] | readonly string[];
  marketing: boolean;
}

export function cssOf(html: string): string {
  const parts: string[] = [];
  const styleTagRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;

  for (const match of html.matchAll(styleTagRegex)) {
    const content = match[1];
    if (content !== undefined && content.trim().length > 0) {
      parts.push(content.trim());
    }
  }

  const root = parseHtml(html);

  const styleEls = findAll(root, (el) => el.tag === "style");
  for (const el of styleEls) {
    const text = textOf(el).trim();
    if (text.length > 0 && !parts.includes(text)) {
      parts.push(text);
    }
  }

  const elementsWithStyle = findAll(
    root,
    (el) =>
      typeof el.attrs.style === "string" && el.attrs.style.trim().length > 0
  );
  for (const el of elementsWithStyle) {
    const styleAttr = el.attrs.style;
    if (styleAttr !== undefined) {
      parts.push(styleAttr.trim());
    }
  }

  return parts.join("\n");
}

function hasInteractiveTarget(html: string): boolean {
  const root = parseHtml(html);
  const targets = findAll(root, (el) => {
    if (el.tag === "a" && "href" in el.attrs) return true;
    if (el.tag === "button") return true;
    if (el.attrs.role === "button") return true;
    return false;
  });
  return targets.length > 0;
}

function hasFocusRule(css: string): boolean {
  const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return /:focus-visible\b/i.test(cleanCss) || /:focus\b(?!-)/i.test(cleanCss);
}

function hasHoverRule(css: string): boolean {
  const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return /:hover\b(?!-)/i.test(cleanCss);
}

const MOVEMENT_TRANSITION_PROP_REGEX =
  /(?<![\w-])(all|transform|translate|rotate|scale|top|left|right|bottom|inset(-[a-z]+)*|margin(-[a-z]+)*)(?![\w-])/i;

function declaresMovement(css: string): boolean {
  const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, "");
  if (/@keyframes\b/i.test(cleanCss)) {
    return true;
  }
  const declRegex =
    /(?:^|[;{\s])(animation|animation-name|transition|transition-property)\s*:\s*([^;!}]+)/gi;
  for (const match of cleanCss.matchAll(declRegex)) {
    const prop = match[1]?.toLowerCase();
    const rawVal = match[2];
    if (!prop || !rawVal) continue;
    const val = rawVal.trim().toLowerCase();
    if (val.length === 0 || val === "none") continue;
    if (prop === "animation" || prop === "animation-name") {
      return true;
    }
    if (prop === "transition" || prop === "transition-property") {
      if (MOVEMENT_TRANSITION_PROP_REGEX.test(val)) {
        return true;
      }
    }
  }
  return false;
}

function hasReducedMotion(css: string): boolean {
  const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return /@media[^{]*prefers-reduced-motion\s*:\s*reduce/i.test(cleanCss);
}

function isRawMotionValue(val: string): boolean {
  const withoutMotionVars = val.replace(/var\(--motion-[^)]+\)/g, "");

  const hasDuration =
    /(?<![\w-])(?:\d*\.)?\d+ms(?![\w-])/i.test(withoutMotionVars) ||
    /(?<![\w-])(?:\d*\.)?\d+s(?![\w-])/i.test(withoutMotionVars);

  const hasEasing =
    /(?<![\w-])(ease-in-out|ease-in|ease-out|ease|linear)(?![\w-])/i.test(
      withoutMotionVars
    ) || /(?<![\w-])cubic-bezier\s*\([^)]*\)/i.test(withoutMotionVars);

  return hasDuration || hasEasing;
}

function findRawMotionIssues(css: string, path: string): Issue[] {
  const issues: Issue[] = [];
  const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const declRegex =
    /(?:^|[;{\s])(animation(?:-(?:duration|timing-function|delay))?|transition(?:-(?:duration|timing-function|delay))?)\s*:\s*([^;!}]+)/gi;

  for (const match of cleanCss.matchAll(declRegex)) {
    const prop = match[1]?.trim().toLowerCase();
    const rawVal = match[2]?.trim();
    if (!prop || !rawVal) continue;

    if (isRawMotionValue(rawVal)) {
      issues.push({
        rule: "raw-motion",
        severity: "warning",
        path,
        message: `Raw motion literal in declaration "${prop}: ${rawVal}".`,
        fix: "use var(--motion-duration-...) and var(--motion-easing-...)",
      });
    }
  }

  return issues;
}

export function validateMotion(
  components: readonly MotionComponentInput[],
  screens: readonly MotionScreenInput[],
  tokens: TokensFile | null
): Issue[] {
  const issues: Issue[] = [];

  const componentMap = new Map<string, MotionComponentInput>();
  for (const comp of components) {
    componentMap.set(comp.id, comp);
  }

  for (const comp of components) {
    const compPath = `components.${comp.id}`;
    const compCss = cssOf(comp.html);

    if (hasInteractiveTarget(comp.html)) {
      if (!hasFocusRule(compCss)) {
        issues.push({
          rule: "focus-style",
          severity: "error",
          path: compPath,
          message: `Component "${comp.id}" contains interactive elements but its CSS has no :focus-visible or :focus rule.`,
          fix: "add a :focus-visible rule with a visible outline or ring from the tokens",
        });
      }

      if (!hasHoverRule(compCss)) {
        issues.push({
          rule: "hover-style",
          severity: "warning",
          path: compPath,
          message: `Component "${comp.id}" contains interactive elements but its CSS has no :hover rule.`,
          fix: "add a :hover rule",
        });
      }
    }

    if (declaresMovement(compCss) && !hasReducedMotion(compCss)) {
      issues.push({
        rule: "reduced-motion",
        severity: "error",
        path: compPath,
        message: `Component "${comp.id}" declares CSS motion without an @media (prefers-reduced-motion: reduce) block.`,
        fix: "add an @media (prefers-reduced-motion: reduce) block that turns movement off",
      });
    }

    issues.push(...findRawMotionIssues(compCss, compPath));
  }

  for (const screen of screens) {
    const screenPath = `screens.${screen.id}`;
    const screenOwnCss = cssOf(screen.html);

    const combinedParts: string[] = [screenOwnCss];
    for (const compId of screen.components) {
      const comp = componentMap.get(compId);
      if (comp) {
        combinedParts.push(cssOf(comp.html));
      }
    }
    const screenCombinedCss = combinedParts.filter(Boolean).join("\n");

    if (hasInteractiveTarget(screen.html)) {
      if (!hasFocusRule(screenCombinedCss)) {
        issues.push({
          rule: "focus-style",
          severity: "error",
          path: screenPath,
          message: `Screen "${screen.id}" contains interactive elements but its CSS has no :focus-visible or :focus rule.`,
          fix: "add a :focus-visible rule with a visible outline or ring from the tokens",
        });
      }

      if (!hasHoverRule(screenCombinedCss)) {
        issues.push({
          rule: "hover-style",
          severity: "warning",
          path: screenPath,
          message: `Screen "${screen.id}" contains interactive elements but its CSS has no :hover rule.`,
          fix: "add a :hover rule",
        });
      }
    }

    if (declaresMovement(screenOwnCss) && !hasReducedMotion(screenCombinedCss)) {
      issues.push({
        rule: "reduced-motion",
        severity: "error",
        path: screenPath,
        message: `Screen "${screen.id}" declares CSS motion without an @media (prefers-reduced-motion: reduce) block.`,
        fix: "add an @media (prefers-reduced-motion: reduce) block that turns movement off",
      });
    }

    issues.push(...findRawMotionIssues(screenOwnCss, screenPath));

    if (screen.marketing) {
      const root = parseHtml(screen.html);

      const momentEls = findAll(root, (el) => "data-moment" in el.attrs);
      const momentCount = momentEls.length;
      if (momentCount < 1 || momentCount > 2) {
        issues.push({
          rule: "moments",
          severity: "warning",
          path: screenPath,
          message:
            momentCount === 0
              ? `Marketing screen "${screen.id}" has 0 data-moment elements (expected 1 to 2).`
              : `Marketing screen "${screen.id}" has ${momentCount} data-moment elements (expected 1 to 2).`,
          fix:
            momentCount === 0
              ? "add one or two moments drawn from the brief"
              : "keep the best two",
        });
      }

      const heroSections = findAll(
        root,
        (el) => el.attrs["data-section"] === "hero"
      );
      for (const hero of heroSections) {
        const entranceEls = findAll(hero, (el) => "data-entrance" in el.attrs);
        if (entranceEls.length === 0) {
          issues.push({
            rule: "hero-entrance",
            severity: "warning",
            path: screenPath,
            message: `Marketing screen "${screen.id}" hero section has no element with data-entrance.`,
            fix: "add a data-entrance element inside the hero section",
          });
        }
      }

      const hasMoment = momentCount > 0;
      const hasEntrance =
        findAll(root, (el) => "data-entrance" in el.attrs).length > 0;
      if (hasMoment || hasEntrance) {
        let hasMotionToken = false;
        if (tokens) {
          const flattened = flattenTokens(tokens);
          hasMotionToken = flattened.some(
            (t) => t.path === "motion" || t.path.startsWith("motion.")
          );
        }
        if (!hasMotionToken) {
          issues.push({
            rule: "motion-tokens",
            severity: "warning",
            path: screenPath,
            message: `Screen "${screen.id}" has data-moment or data-entrance but tokens have no path starting with motion.`,
            fix: "add motion tokens under motion.*",
          });
        }
      }
    }
  }

  return issues;
}
