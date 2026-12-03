import { z } from "zod";
import type { Issue } from "../schema.js";

export const WordmarkInputSchema = z.object({
  text: z.string().min(1).max(40).describe("The brand name as it should read"),
  role: z.enum(["heading", "body", "mono"]).optional().describe("Which selected font to draw it in; default heading"),
  axes: z.record(z.string().regex(/^[a-zA-Z0-9]{4}$/), z.number()).optional().describe("Variable axis values, e.g. {\"wght\": 650}"),
  tracking: z.number().min(-150).max(300).optional().describe("Letter spacing in thousandths of an em; default 0"),
  kerning: z
    .record(z.string().length(2), z.number().min(-300).max(300))
    .optional()
    .describe("Extra space for letter pairs in thousandths of an em, e.g. {\"Av\": -20}"),
  features: z.array(z.string().regex(/^[-+]?[a-z0-9]{4}(=\d+)?$/)).optional().describe("OpenType features, e.g. [\"ss01\", \"-liga\"]"),
  name: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional().describe("File name; defaults to the text in kebab case"),
});

export type WordmarkInput = z.infer<typeof WordmarkInputSchema>;

/** Capitals set tight collide visually; wordmarks in caps open up by this much at least. */
export const CAPS_MIN_TRACKING = 20;
/** Below this, letters of most text faces touch. */
export const WORDMARK_MIN_TRACKING = -60;
/** Pair adjustments beyond this usually mean the wrong face or weight. */
export const WORDMARK_MAX_PAIR = 120;

function hasLetters(text: string): boolean {
  return /\p{L}/u.test(text);
}

function isAllCaps(text: string): boolean {
  return hasLetters(text) && text === text.toUpperCase() && text !== text.toLowerCase();
}

/** Spacing craft checks on wordmark settings, before drawing. */
export function wordmarkIssues(input: WordmarkInput, path = "brand.wordmark"): Issue[] {
  const issues: Issue[] = [];
  const tracking = input.tracking ?? 0;
  if (isAllCaps(input.text) && tracking < CAPS_MIN_TRACKING && input.text.replace(/\s/g, "").length > 1) {
    issues.push({
      rule: "wordmark-caps-tracking",
      severity: "warning",
      path,
      message: `"${input.text}" is set in capitals with tracking ${tracking}.`,
      fix: "Open capitals up to +30 to +80 thousandths; caps are drawn to sit next to lowercase and crowd each other on their own.",
    });
  }
  if (tracking < WORDMARK_MIN_TRACKING) {
    issues.push({
      rule: "wordmark-tracking",
      severity: "warning",
      path,
      message: `Tracking ${tracking} is tighter than ${WORDMARK_MIN_TRACKING}; letters will touch at small sizes.`,
      fix: "Tighten heavy lowercase by -10 to -30 and fix single pairs with kerning instead.",
    });
  }
  for (const [pair, value] of Object.entries(input.kerning ?? {})) {
    if (!input.text.includes(pair)) {
      issues.push({
        rule: "wordmark-kerning",
        severity: "error",
        path,
        message: `Kerning pair "${pair}" does not occur in "${input.text}".`,
        fix: "Kern only pairs of adjacent letters in the text, matching case.",
      });
    } else if (Math.abs(value) > WORDMARK_MAX_PAIR) {
      issues.push({
        rule: "wordmark-kerning",
        severity: "warning",
        path,
        message: `Pair "${pair}" moves ${value} thousandths of an em.`,
        fix: `Keep pair adjustments within ±${WORDMARK_MAX_PAIR}; larger gaps usually call for another weight or face.`,
      });
    }
  }
  return issues;
}

/** Kebab-case file name from wordmark text. */
export function wordmarkSlug(text: string): string {
  return (
    text
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "wordmark"
  );
}
