import type { Issue } from "../schema.js";
import {
  emitUsability,
  quote,
  type UsabilityContext,
  type UsabilityFindings,
  type UsabilityOffender,
} from "./types.js";

/** Opt-ins that must start unchecked: marketing, terms, sharing and paid add-ons. */
const CONSENT_RE =
  /\b(agree|accept|consent|terms|conditions|privacy|newsletters?|marketing|subscribe|subscription|promotions?|promotional|offers?|deals|partners?|third[- ]part(?:y|ies)|news|updates|e-?mails? (?:me|about)|send me|sign me up|add-?ons?|insurance|protection plan|warranty|donat(?:e|ion))\b/i;
/** Pre-checked preferences that serve the user and need no opt-in. */
const BENIGN_RE =
  /\b(remember me|keep me (?:signed|logged) in|stay (?:signed|logged) in|show password|same as (?:billing|shipping)|use (?:this|my) (?:address|card))\b/i;

export function isConsentLabel(label: string): boolean {
  return CONSENT_RE.test(label) && !BENIGN_RE.test(label);
}

function checkFieldLabels(
  findings: UsabilityFindings,
  ctx: UsabilityContext,
  out: Issue[]
): void {
  const offenders: UsabilityOffender[] = [];
  for (const f of findings.fields) {
    if (f.isSearch && (f.hasPlaceholder || f.hasAccessibleName)) {
      continue;
    }
    const name = f.text.trim().length > 0 ? `${quote(f.text)} ` : "";
    if (f.hasNearbyText) {
      if (f.hasAccessibleName) {
        continue;
      }
      offenders.push({
        severity: "warning",
        message: `Field ${name}(${f.kind}) has visible label text that is not tied to it`,
        fix: "Turn the text into <label for=\"field-id\"> or wrap the field in the <label>, so clicking it focuses the field and screen readers announce it.",
      });
      continue;
    }
    offenders.push({
      severity: "warning",
      message: f.hasPlaceholder
        ? `Field ${name}(${f.kind}) uses its placeholder as the only label, which disappears once the user types`
        : `Field ${name}(${f.kind}) has no visible label`,
      fix: "Add a visible <label> outside the field and keep any placeholder for an example value only.",
    });
  }
  emitUsability("frm-label", offenders, ctx, out);
}

function checkPrecheckedConsent(
  findings: UsabilityFindings,
  ctx: UsabilityContext,
  out: Issue[]
): void {
  const offenders: UsabilityOffender[] = [];
  for (const box of findings.checkedBoxes) {
    if (!isConsentLabel(box.label)) {
      continue;
    }
    offenders.push({
      severity: "warning",
      message: `Checkbox ${quote(box.label)} starts checked; a pre-ticked box is not consent`,
      fix: "Render marketing, terms, data-sharing and paid add-on checkboxes unchecked so the user opts in.",
    });
  }
  emitUsability("frm-prechecked-consent", offenders, ctx, out);
}

export function formIssues(
  findings: UsabilityFindings,
  ctx: UsabilityContext
): Issue[] {
  const out: Issue[] = [];
  checkFieldLabels(findings, ctx, out);
  checkPrecheckedConsent(findings, ctx, out);
  return out;
}
