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
  /(?<![a-zA-Z])([$€£]?\s*\d+(?:,\d{3})*(?:\.\d+)?(?:\s*\/\s*\d+(?:,\d{3})*(?:\.\d+)?)?(?:\s*[-–]\s*[$€£]?\d+(?:,\d{3})*(?:\.\d+)?)?(?:(?:hrs|mins|hr|min|ms|bn|am|pm|[xkmhs])\b|[%+]|(?!\w)))/gi;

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
  for (const fact of facts) {
    const factFigures = figuresIn(fact, { includeBareSmallIntegers: true });
    for (const factFig of factFigures) {
      if (normalizeFactString(factFig) === normFig) {
        return true;
      }
    }
  }
  return false;
}

function isFragmentHeading(text: string): boolean {
  const trimmed = text.trim();
  const cleaned = trimmed.replace(/^\d+\.?\s+/, "");

  const fullStops = (cleaned.match(/\./g) ?? []).length;
  if (fullStops < 2) {
    return false;
  }

  const parts = cleaned.split(".").map((p) => p.trim());
  if (parts[parts.length - 1] === "") {
    parts.pop();
  }
  if (parts.length < 2) {
    return false;
  }
  for (const part of parts) {
    const words = part.split(/\s+/).filter(Boolean);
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
    /^\d{4}$/.test(token) ||
    /^\d{4}\s*[-–]\s*\d{4}$/.test(token);
  if (!isYearOrRange) return false;

  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`\\b${escaped}\\b`, "g");
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const idx = match.index;
    const window = text.slice(Math.max(0, idx - 40), idx);
    const cpMatch = window.match(
      /(?:©|&copy;|\([cC]\)|copyright)(?!.*[\r\n])(.*)$/i
    );
    if (cpMatch && cpMatch[1] !== undefined) {
      const between = cpMatch[1];
      const digitRuns = between.match(/\d+/g);
      if (!digitRuns || digitRuns.every((run) => /^\d{4}$/.test(run))) {
        return true;
      }
    }
  }

  return false;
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
  const match = text.search(/,|\s+-\s+|[–—·|]/);
  if (match === -1) {
    return text.trim();
  }
  return text.slice(0, match).trim();
}

function findAttributionSpots(root: HtmlNode): HtmlElement[] {
  const spots: HtmlElement[] = [];

  function hasBlockquoteDescendant(el: HtmlElement): boolean {
    for (const child of el.children) {
      if ("tag" in child) {
        if (child.tag === "blockquote" || hasBlockquoteDescendant(child)) {
          return true;
        }
      }
    }
    return false;
  }

  function visit(
    node: HtmlNode,
    insideBlockquote: boolean,
    figureHasBlockquote: boolean
  ) {
    if (!("tag" in node)) return;
    if ("data-sample" in node.attrs) return;

    const isBq = node.tag === "blockquote";
    const currentInsideBq = insideBlockquote || isBq;

    let currentFigureHasBq = figureHasBlockquote;
    if (node.tag === "figure") {
      currentFigureHasBq = hasBlockquoteDescendant(node);
    }

    if (node.tag === "cite") {
      spots.push(node);
    } else if (node.tag === "figcaption" && currentFigureHasBq) {
      spots.push(node);
    } else if (node.tag === "footer" && currentInsideBq) {
      spots.push(node);
    }

    for (const child of node.children) {
      visit(child, currentInsideBq, currentFigureHasBq);
    }
  }

  visit(root, false, false);
  return spots;
}

function isNumberedSteps(children: HtmlElement[]): boolean {
  for (let idx = 0; idx < children.length; idx++) {
    const child = children[idx];
    if (!child) return false;
    const cText = textExcludingDataSample(child);
    const match = cText.match(/\b\d+\b/);
    if (!match) {
      return false;
    }
    const parsed = parseInt(match[0], 10);
    if (parsed !== idx + 1) {
      return false;
    }
  }
  return true;
}

function isPricingRow(children: HtmlElement[]): boolean {
  const allFigs: string[] = [];
  for (const child of children) {
    const cText = textExcludingDataSample(child);
    const figs = figuresIn(cText, { includeBareSmallIntegers: true });
    allFigs.push(...figs);
  }
  return (
    allFigs.length > 0 &&
    allFigs.every((fig) => /^[$€£]/.test(fig.trim()))
  );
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
      if (
        allMatch &&
        !isNumberedSteps(elementChildren) &&
        !isPricingRow(elementChildren)
      ) {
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

function matchesAllowedName(candidate: string, allowed: string): boolean {
  const candidateTokens = candidate
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean);
  const allowedTokens = allowed
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean);

  if (candidateTokens.length === 0 || allowedTokens.length === 0) {
    return false;
  }

  const allowedInCandidate = allowedTokens.every((tok) =>
    candidateTokens.includes(tok)
  );
  const candidateInAllowed = candidateTokens.every((tok) =>
    allowedTokens.includes(tok)
  );

  return allowedInCandidate || candidateInAllowed;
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
    const matched = allowedNames.some((allowed) =>
      matchesAllowedName(candidateName, allowed)
    );

    if (!matched) {
      if (!seenInventedNames.has(normCandidate)) {
        seenInventedNames.add(normCandidate);
        issues.push({
          rule: "invented-name",
          severity: "error",
          path,
          message: `Invented name "${candidateName}" is not in brief people or project name.`,
          excerpt: candidateName,
          fix: "Use a name from brief.people, add the person or publication to brief.people if it is real, or remove the attribution.",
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
