import type { Issue } from "../schema.js";
import {
  emitUsability,
  quote,
  type Rect,
  type UsabilityAction,
  type UsabilityContext,
  type UsabilityFindings,
  type UsabilityOffender,
} from "./types.js";

/** Destructive and confirming actions closer than this are one slip apart. */
export const DESTRUCTIVE_MIN_GAP_PX = 24;
/** WCAG 2.2 SC 1.4.1 (technique G183): a color-only link needs 3:1 against the text around it. */
export const LINK_MIN_CONTRAST = 3;

const DESTRUCTIVE_RE =
  /\b(delete|remove|destroy|discard|erase|revoke|deactivate|terminate|wipe|purge|cancel (?:subscription|plan|order|membership|account)|close (?:account|workspace)|leave (?:team|workspace|organi[sz]ation|group))\b/i;
const CONFIRM_RE =
  /\b(save|confirm|submit|update|apply|publish|continue|done|create|send|pay|place order|check ?out|ok|yes|accept|add)\b/i;

export function isDestructiveLabel(text: string): boolean {
  return DESTRUCTIVE_RE.test(text);
}

export function isConfirmLabel(text: string): boolean {
  return CONFIRM_RE.test(text) && !DESTRUCTIVE_RE.test(text);
}

/** Edge-to-edge distance between two boxes, 0 when they touch or overlap. */
export function edgeGap(a: Rect, b: Rect): number {
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width));
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height));
  return Math.max(dx, dy);
}

function sharesGroup(a: UsabilityAction, b: UsabilityAction): boolean {
  return a.groups.some((g) => b.groups.includes(g));
}

function checkDestructiveGap(
  findings: UsabilityFindings,
  ctx: UsabilityContext,
  out: Issue[]
): void {
  const destructive = findings.actions.filter((a) => isDestructiveLabel(a.text));
  const confirming = findings.actions.filter((a) => isConfirmLabel(a.text));
  const offenders: UsabilityOffender[] = [];
  for (const d of destructive) {
    let closest: { action: UsabilityAction; gap: number } | null = null;
    for (const c of confirming) {
      if (!sharesGroup(d, c)) continue;
      const gap = edgeGap(d, c);
      if (gap >= DESTRUCTIVE_MIN_GAP_PX) continue;
      if (closest === null || gap < closest.gap) closest = { action: c, gap };
    }
    if (closest === null) continue;
    const same = d.fill === closest.action.fill && d.color === closest.action.color;
    offenders.push({
      severity: "warning",
      message: `Destructive ${quote(d.text)} sits ${Math.round(closest.gap)}px from ${quote(closest.action.text)}${same ? " and is styled the same" : ""} (minimum ${DESTRUCTIVE_MIN_GAP_PX}px)`,
      fix: "Move the destructive action to the opposite end of the row (margin-inline-end: auto) or into an overflow menu, style it as a danger ghost or outline button, and prefer Undo over a confirm dialog for reversible deletes.",
    });
  }
  emitUsability("ctl-destructive-gap", offenders, ctx, out);
}

function checkTargets(
  findings: UsabilityFindings,
  ctx: UsabilityContext,
  out: Issue[]
): void {
  const offenders: UsabilityOffender[] = findings.smallTargets.map((t) => ({
    severity: "warning",
    message: `Target ${t.text.trim().length > 0 ? quote(t.text) : "(no text)"} renders ${Math.round(t.width)}×${Math.round(t.height)}px with a neighbour inside its 24px circle (WCAG 2.2 SC 2.5.8)`,
    fix: "Grow the hit area to at least 24×24px with padding or a ::before overlay, or space it so a 24px circle on its center touches no other target; aim for 44×44px on touch.",
  }));
  emitUsability("hit-target", offenders, ctx, out);
}

function checkProseLinks(
  findings: UsabilityFindings,
  ctx: UsabilityContext,
  out: Issue[]
): void {
  const offenders: UsabilityOffender[] = [];
  for (const link of findings.proseLinks) {
    if (link.contrastWithText >= LINK_MIN_CONTRAST) continue;
    offenders.push({
      severity: "warning",
      message: `Link ${quote(link.text)} in running text has no underline and only ${link.contrastWithText.toFixed(2)}:1 contrast with the text around it (WCAG 2.2 SC 1.4.1 needs a non-color cue or 3:1)`,
      fix: "Underline links inside paragraphs and list items (text-decoration-line: underline; text-underline-offset: 0.15em); drop the underline only in navigation, cards and buttons.",
    });
  }
  emitUsability("lnk-prose-cue", offenders, ctx, out);
}

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

function checkStackedModals(
  findings: UsabilityFindings,
  ctx: UsabilityContext,
  out: Issue[]
): void {
  const stacked = new Set<number>();
  findings.modals.forEach((a, i) => {
    findings.modals.forEach((b, j) => {
      if (j > i && overlaps(a, b)) {
        stacked.add(i);
        stacked.add(j);
      }
    });
  });
  if (stacked.size === 0) return;
  const names = [...stacked]
    .map((i) => findings.modals[i]?.text ?? "")
    .filter((t) => t.trim().length > 0)
    .slice(0, 3)
    .map(quote)
    .join(", ");
  emitUsability(
    "ovl-stacked-modal",
    [
      {
        severity: "warning",
        message: `${stacked.size} dialogs are open on top of each other${names.length > 0 ? ` (${names})` : ""}`,
        fix: "Show one dialog at a time: turn the second step into a view inside the same dialog, or move the flow to its own page.",
      },
    ],
    ctx,
    out
  );
}

export function actionIssues(
  findings: UsabilityFindings,
  ctx: UsabilityContext
): Issue[] {
  const out: Issue[] = [];
  checkDestructiveGap(findings, ctx, out);
  checkTargets(findings, ctx, out);
  checkProseLinks(findings, ctx, out);
  checkStackedModals(findings, ctx, out);
  return out;
}
