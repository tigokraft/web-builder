import { z } from "zod";
import { verdictFor, wantedCorners, type IconBrief, type IconLibraryScore } from "./choose.js";
import { IconCornersSchema, type IconStyleSnapshot } from "./schema.js";

/** The library id of a set drawn entirely with icons_create. */
export const CUSTOM_SET_ID = "custom";

/** What every icon in a custom set is drawn to. */
export const CustomSetSpecSchema = z.object({
  kind: z.enum(["stroke", "fill"]),
  /** Line weight on the 24 grid; fill sets keep it for the active style and spacing rules. */
  strokeWidth: z.number().positive().max(4),
  corners: IconCornersSchema,
  /** Sharp sets only: the one line end allowed. */
  caps: z.enum(["butt", "square"]).optional(),
});
export type CustomSetSpec = z.infer<typeof CustomSetSpecSchema>;

/** Style ids of a custom set. */
export const CUSTOM_STYLE = { stroke: "outline", fill: "solid" } as const;

/** Parses a font file weight ("400", "100 900") into its range. */
function weightRange(weight: string): [number, number] | undefined {
  const nums = weight.trim().split(/\s+/).map(Number).filter((n) => Number.isFinite(n));
  const [a, b] = nums;
  if (a === undefined) return undefined;
  return [a, b ?? a];
}

/** The weight body text is set in: 400 when the files cover it, else the upright weight nearest 400. */
export function bodyTextWeight(files: Array<{ style: string; weight: string }>): number | undefined {
  const ranges = files.filter((f) => f.style === "normal").map((f) => weightRange(f.weight)).filter((r): r is [number, number] => r !== undefined);
  if (ranges.length === 0) return undefined;
  if (ranges.some(([lo, hi]) => lo <= 400 && hi >= 400)) return 400;
  return ranges.map(([lo, hi]) => (Math.abs(lo - 400) < Math.abs(hi - 400) ? lo : hi)).sort((a, b) => Math.abs(a - 400) - Math.abs(b - 400))[0];
}

/** Line weight that sits with body text of this weight: 1.5 at 400, 2 at 500 to 600. */
export function strokeForWeight(weight: number): number {
  if (weight < 350) return 1.25;
  if (weight < 450) return 1.5;
  if (weight <= 650) return 2;
  return 2.5;
}

export interface CustomSetChoice {
  spec: CustomSetSpec;
  /** Where each default came from, for the reply and the rationale. */
  sources: string[];
}

/**
 * Fills a custom set's spec from the brief and the design: corners from the
 * brief or guardrails radius.maxPx, line weight from the brief or the body
 * font weight, stroke unless the caller asks for fill.
 */
export function customSetSpec(input: Partial<CustomSetSpec>, brief: IconBrief, bodyWeight?: number): CustomSetChoice {
  const sources: string[] = [];
  const kind = input.kind ?? "stroke";
  if (!input.kind) sources.push("stroke icons (default)");

  let corners = input.corners;
  if (!corners) {
    corners = wantedCorners(brief) ?? "rounded";
    sources.push(
      brief.corners
        ? `${corners} corners from the brief`
        : brief.radiusPx !== undefined
          ? `${corners} corners from radius.maxPx ${brief.radiusPx}px`
          : "rounded corners (no radius guardrail)"
    );
  }

  let strokeWidth = input.strokeWidth;
  if (strokeWidth === undefined) {
    if (brief.strokeWidth !== undefined) {
      strokeWidth = brief.strokeWidth;
      sources.push(`${strokeWidth}px line from the brief`);
    } else {
      const weight = bodyWeight ?? 400;
      strokeWidth = strokeForWeight(weight);
      sources.push(`${strokeWidth}px line for ${bodyWeight === undefined ? "400 (no body font yet)" : `body text at ${weight}`}`);
    }
  }
  const caps = corners === "sharp" ? input.caps : undefined;
  return { spec: { kind, strokeWidth, corners, ...(caps ? { caps } : {}) }, sources };
}

/** The styles a custom set offers: its own, plus a filled active style for stroke sets that need one. */
export function customSetStyles(spec: CustomSetSpec, activeState: boolean): { style: string; activeStyle?: string; styles: Record<string, IconStyleSnapshot> } {
  const base: IconStyleSnapshot = {
    kind: spec.kind,
    corners: spec.corners,
    strokeWidth: spec.strokeWidth,
    strokeAdjustable: spec.kind === "stroke",
    ...(spec.caps ? { caps: spec.caps } : {}),
  };
  const style = CUSTOM_STYLE[spec.kind];
  if (!activeState || spec.kind === "fill") return { style, styles: { [style]: base } };
  const active: IconStyleSnapshot = { kind: "fill", corners: spec.corners, strokeWidth: spec.strokeWidth, strokeAdjustable: false };
  return { style, activeStyle: CUSTOM_STYLE.fill, styles: { [style]: base, [CUSTOM_STYLE.fill]: active } };
}

/** Scores a custom set against the brief the way libraries are scored, without the parts that do not apply (coverage, voice, packages). */
export function scoreCustomSet(spec: CustomSetSpec, brief: IconBrief, name = "Custom set"): IconLibraryScore {
  const reasons = ["drawn for this product with icons_create: 60"];
  let score = 60;
  const corners = wantedCorners(brief);
  if (corners) {
    const ok = corners === spec.corners;
    score += ok ? 10 : -25;
    reasons.push(ok ? `${corners} corners match: +10` : `${spec.corners} corners, brief wants ${corners}: -25`);
  }
  if (brief.strokeWidth !== undefined) {
    const ok = Math.abs(brief.strokeWidth - spec.strokeWidth) <= 0.25;
    score += ok ? 10 : -10;
    reasons.push(ok ? `${spec.strokeWidth}px line weight matches ${brief.strokeWidth}px: +10` : `${spec.strokeWidth}px line, brief wants ${brief.strokeWidth}px: -10`);
  }
  const styles = customSetStyles(spec, brief.activeState ?? false);
  if (brief.activeState) {
    score += 8;
    reasons.push(`"${styles.activeStyle ?? styles.style}" for active states, drawn to the same spec: +8`);
  }
  if (brief.duotone) {
    score -= 10;
    reasons.push("no two-tone style: -10");
  }
  score = Math.max(0, Math.min(100, score));
  return {
    library: CUSTOM_SET_ID,
    name,
    style: styles.style,
    ...(styles.activeStyle ? { activeStyle: styles.activeStyle } : {}),
    strokeWidth: spec.strokeWidth,
    score,
    verdict: verdictFor(score),
    reasons,
  };
}
