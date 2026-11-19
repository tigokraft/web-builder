import type { CopyIssue } from "./copy.js";
import type { Brief } from "./schema.js";
import {
  parseHtml,
  textOf,
  findAll,
  decodeHtmlEntities,
  BLOCK_ELEMENTS,
  type HtmlElement,
  type HtmlNode,
} from "./copy-html.js";

export interface LintScreenCopyOptions {
  label: string;
  marketing: boolean;
  brief?: Brief | undefined;
  projectName?: string | undefined;
}

function resolvePath(label?: string): string {
  if (!label) {
    return "copy";
  }
  return label.startsWith(".") ? `copy${label}` : `copy.${label}`;
}

const FIGURE_REGEX =
  /(?<![a-zA-Z])([$€£]?\s*\d+(?:,\d{3})*(?:\.\d+)?(?:\s*[-–]\s*[$€£]?\d+(?:,\d{3})*(?:\.\d+)?)?(?:(?:hrs|mins|hr|min|ms|bn|am|pm|[xkmhs])\b|[%+]|(?!\w)))/gi;

function isBareSmallInteger(token: string): boolean {
  const trimmed = token.trim();
  if (/^\d+$/.test(trimmed)) {
    const val = parseInt(trimmed, 10);
    return val >= 0 && val <= 12;
  }
  return false;
}

export function figuresIn(
  text: string,
  options?: { includeBareSmallIntegers?: boolean }
): string[] {
  const results: string[] = [];
  const matches = text.matchAll(FIGURE_REGEX);
  for (const match of matches) {
    const token = match[1]?.trim();
    if (!token) continue;
    if (!options?.includeBareSmallIntegers && isBareSmallInteger(token)) {
      continue;
    }
    results.push(token);
  }
  return results;
}

function normalizeFactString(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s,]+/g, "")
    .replace(/[–—]/g, "-");
}

export function isBriefFact(
  figure: string,
  facts: readonly string[]
): boolean {
  const normFig = normalizeFactString(figure);
  if (!normFig) return false;
  return facts.some((fact) => normalizeFactString(fact).includes(normFig));
}

function isFragmentHeading(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed.endsWith(".")) {
    return false;
  }
  const parts = trimmed.split(".");
  // Trailing empty part after the last '.'
  parts.pop();
  if (parts.length < 2) {
    return false;
  }
  for (const part of parts) {
    const words = part.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0 || words.length > 4) {
      return false;
    }
  }
  return true;
}

function isProofFigure(fig: string): boolean {
  const norm = fig.trim().toLowerCase();
  return norm.endsWith("%") || norm.endsWith("+") || norm.endsWith("x");
}

function isCopyrightFigure(token: string, text: string): boolean {
  const isYearOrRange =
    /^(?:19|20)\d{2}$/.test(token) ||
    /^(?:19|20)\d{2}\s*[-–]\s*(?:19|20)\d{2}$/.test(token);
  if (!isYearOrRange) return false;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(?:©|&copy;|\\([cC]\\)|copyright)\\s*(?:(?:19|20)?\\d{2}\\s*[-–]\\s*)?${escaped}\\b`,
    "i"
  );
  return pattern.test(text);
}

function textOutsideDataSample(node: HtmlNode): string {
  if ("text" in node) {
    return node.text;
  }
  if ("data-sample" in node.attrs) {
    return "";
  }
  if (node.tag === "br") {
    return " ";
  }
  let inner = "";
  for (const child of node.children) {
    inner += textOutsideDataSample(child);
  }
  if (BLOCK_ELEMENTS.has(node.tag)) {
    return ` ${inner} `;
  }
  return inner;
}

function textExcludingDataSample(node: HtmlNode): string {
  return decodeHtmlEntities(textOutsideDataSample(node))
    .replace(/\s+/g, " ")
    .trim();
}

function extractAttributionName(text: string): string {
  const match = text.match(/^([^,–—·|]+)/);
  if (!match || !match[1]) {
    return text.trim();
  }
  return match[1].trim();
}

function findAttributionSpots(root: HtmlNode): HtmlElement[] {
  const spots: HtmlElement[] = [];

  function visit(node: HtmlNode, insideBlockquote: boolean) {
    if (!("tag" in node)) return;
    if ("data-sample" in node.attrs) return;

    const isBq = node.tag === "blockquote";
    const currentInsideBq = insideBlockquote || isBq;

    if (node.tag === "cite" || node.tag === "figcaption") {
      spots.push(node);
    } else if (node.tag === "footer" && insideBlockquote) {
      spots.push(node);
    }

    for (const child of node.children) {
      visit(child, currentInsideBq);
    }
  }

  visit(root, false);
  return spots;
}

function isNumberedSteps(children: HtmlElement[]): boolean {
  for (let idx = 0; idx < children.length; idx++) {
    const child = children[idx];
    if (!child) return false;
    const cText = textExcludingDataSample(child);
    const nums = cText.match(/\d+/g);
    if (!nums || nums.length !== 1) {
      return false;
    }
    const numStr = nums[0];
    if (numStr === undefined) return false;
    const expected = idx + 1;
    const parsed = parseInt(numStr, 10);
    if (parsed !== expected) {
      return false;
    }
  }
  return true;
}

function findStatStrips(root: HtmlNode): HtmlElement[] {
  const strips: HtmlElement[] = [];

  function visit(node: HtmlNode) {
    if (!("tag" in node)) return;
    if ("data-sample" in node.attrs) return;

    if (node.tag === "ol") {
      for (const child of node.children) {
        visit(child);
      }
      return;
    }

    const elementChildren = node.children.filter(
      (c): c is HtmlElement => "tag" in c
    );
    if (elementChildren.length === 3 || elementChildren.length === 4) {
      let allMatch = true;
      for (const child of elementChildren) {
        const cText = textExcludingDataSample(child);
        if (!/\d/.test(cText)) {
          allMatch = false;
          break;
        }
        const textWithoutNumbers = cText.replace(/\d+/g, "").trim();
        const words = textWithoutNumbers.split(/\s+/).filter(Boolean);
        if (words.length > 6) {
          allMatch = false;
          break;
        }
      }
      if (allMatch && !isNumberedSteps(elementChildren)) {
        strips.push(node);
      }
    }

    for (const child of node.children) {
      visit(child);
    }
  }

  visit(root);
  return strips;
}

export function lintScreenCopy(
  html: string,
  options: LintScreenCopyOptions
): CopyIssue[] {
  const root = parseHtml(html);
  const issues: CopyIssue[] = [];
  const path = resolvePath(options.label);

  const headings = findAll(
    root,
    (el) => el.tag === "h1" || el.tag === "h2" || el.tag === "h3"
  );

  // a. fragment-heading (warning, all screens)
  const fragmentHeadings: { element: HtmlElement; text: string }[] = [];
  for (const heading of headings) {
    const headingText = textOf(heading);
    if (isFragmentHeading(headingText)) {
      fragmentHeadings.push({ element: heading, text: headingText });
    }
  }

  if (fragmentHeadings.length > 1) {
    const first = fragmentHeadings[0];
    if (first) {
      issues.push({
        rule: "fragment-heading",
        severity: "warning",
        path,
        message: `${fragmentHeadings.length} headings use staccato fragments ("X. Y."). Max 1 per screen.`,
        excerpt: first.text,
        fix: "Write the heading as one plain sentence.",
      });
    }
  }

  // b. number-pair-heading (warning, all screens)
  for (const heading of headings) {
    const headingText = textOf(heading);
    const figures = figuresIn(headingText, { includeBareSmallIntegers: true });
    if (figures.length >= 2) {
      issues.push({
        rule: "number-pair-heading",
        severity: "warning",
        path,
        message: `Heading contains multiple figures (${figures.join(", ")}). Lead with one claim.`,
        excerpt: headingText,
        fix: "Lead with one claim and put figures in the body where they can be sourced.",
      });
    }
  }

  // Rules c to f only run on marketing screens
  if (!options.marketing) {
    return issues;
  }

  const facts = options.brief?.facts ?? [];
  const people = options.brief?.people ?? [];
  const projectName = options.projectName;

  // e. invented-name (error, marketing, outside data-sample)
  const allowedNames = [...people];
  if (projectName && projectName.trim().length > 0) {
    allowedNames.push(projectName.trim());
  }

  const attributionSpots = findAttributionSpots(root);
  const seenInventedNames = new Set<string>();

  for (const spot of attributionSpots) {
    const spotText = textOf(spot);
    const candidateName = extractAttributionName(spotText);
    const words = candidateName.split(/\s+/).filter(Boolean);
    if (words.length < 2) {
      continue;
    }

    const normCandidate = candidateName.toLowerCase();
    const matched = allowedNames.some((allowed) => {
      const normAllowed = allowed.toLowerCase().trim();
      if (!normAllowed) return false;
      return (
        normCandidate.includes(normAllowed) ||
        normAllowed.includes(normCandidate)
      );
    });

    if (!matched) {
      if (!seenInventedNames.has(normCandidate)) {
        seenInventedNames.add(normCandidate);
        issues.push({
          rule: "invented-name",
          severity: "error",
          path,
          message: `Invented name "${candidateName}" is not in brief people or project name.`,
          excerpt: candidateName,
          fix: "Use a name from brief.people or remove the attribution.",
        });
      }
    }
  }

  // f. stat-strip (error, marketing, outside data-sample)
  const statStrips = findStatStrips(root);
  for (const strip of statStrips) {
    const stripText = textExcludingDataSample(strip);
    const stripFigures = figuresIn(stripText, {
      includeBareSmallIntegers: true,
    });
    const allVerified =
      stripFigures.length > 0 &&
      stripFigures.every((fig) => isBriefFact(fig, facts));

    if (!allVerified) {
      issues.push({
        rule: "stat-strip",
        severity: "error",
        path,
        message:
          "Stat strip contains unverified figures. All figures must be in brief facts.",
        excerpt: stripText,
        fix: "Drop the strip, or use only figures listed in brief facts.",
      });
    }
  }

  // c. proof-figure & d. invented-figure (warning, marketing, outside data-sample)
  const visibleText = textExcludingDataSample(root);
  const screenFigures = figuresIn(visibleText);
  const seenFigures = new Set<string>();

  for (const fig of screenFigures) {
    const norm = fig.toLowerCase();
    if (seenFigures.has(norm)) {
      continue;
    }
    seenFigures.add(norm);

    if (isBriefFact(fig, facts)) {
      continue;
    }

    if (isProofFigure(fig)) {
      issues.push({
        rule: "proof-figure",
        severity: "warning",
        path,
        message: `Proof figure "${fig}" is not in brief facts.`,
        excerpt: fig,
        fix: "Use a figure from the brief facts or drop it.",
      });
    } else {
      if (isCopyrightFigure(fig, visibleText)) {
        continue;
      }
      issues.push({
        rule: "invented-figure",
        severity: "warning",
        path,
        message: `Invented figure "${fig}" is not in brief facts.`,
        excerpt: fig,
        fix: "Add it to brief facts if it is true, or drop it.",
      });
    }
  }

  return issues;
}
