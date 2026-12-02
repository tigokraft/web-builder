import {
  resolveArtDirection,
  type ArtDirectionFile,
  type ArtDirectionPosture,
} from "@design-agent/rules";
import type { Guardrails } from "./types";

const POSTURE_LABELS: Record<ArtDirectionPosture, string> = {
  classical_swiss: "Classical Swiss",
  editorial_print: "Editorial print",
  expressive_consumer: "Expressive consumer",
  utilitarian_dense: "Utilitarian dense",
  controlled_antidesign: "Controlled anti-design",
};

export type CompiledFieldKey =
  | "fonts.maxFamilies"
  | "radius.allowedPx"
  | "radius.maxPx"
  | "color.maxAccents"
  | "layout.minWhitespaceRatio"
  | "forbid.gradient"
  | "forbid.box-shadow";

function words(value: string): string {
  return value.replace(/_/g, " ");
}

function ornamentPhrase(allowGradients: boolean, allowDropShadows: boolean): string {
  if (allowGradients && allowDropShadows) return "gradients and shadows allowed";
  if (allowGradients && !allowDropShadows) return "gradients allowed, no shadows";
  if (!allowGradients && allowDropShadows) return "no gradients, shadows allowed";
  return "no gradients or shadows";
}

function hasForbidId(guardrails: Guardrails | null | undefined, id: string): boolean {
  return guardrails?.forbid?.some((entry) => entry.id === id) ?? false;
}

/**
 * Returns the human label for an art-direction posture.
 */
export function postureLabel(posture: ArtDirectionPosture): string {
  return POSTURE_LABELS[posture];
}

/**
 * Formats a resolved art direction into plain summary sentences.
 */
export function artDirectionSentences(file: ArtDirectionFile): string[] {
  const resolved = resolveArtDirection(file);
  const { typography, color, surface, pacing, motion, antiDrift } = resolved;

  const familyUnit = typography.maxTypeFamilies === 1 ? "family" : "families";
  const typographySentence = `Typography: max ${typography.maxTypeFamilies} ${familyUnit}, ${words(typography.pairingArchetype)}, display at least ${typography.h1ToBodyMinRatio} times body.`;

  const colorSentence = `Color: ${words(color.accentStrategy)}, accent area cap ${color.accentAreaCapPct}%, ${words(color.neutralTint.mode)} neutrals.`;

  const radii = surface.radiusScalePx.filter((v) => v < 9999);
  const radiusText = radii.length > 0 ? `${radii.join(", ")}px` : "none";
  const ornamentText = ornamentPhrase(
    surface.ornament.allowGradients,
    surface.ornament.allowDropShadows
  );
  const surfaceSentence = `Shape and surface: radius scale ${radiusText}, ${words(surface.depthGrammar)}, ${ornamentText}.`;

  const actionUnit = pacing.maxPrimaryCtasPerViewport === 1 ? "action" : "actions";
  const pacingSentence = `Pacing: ${words(pacing.densityProfile)}, max ${pacing.maxPrimaryCtasPerViewport} primary ${actionUnit} per viewport.`;

  const momentUnit = motion.expressiveMomentsMax === 1 ? "moment" : "moments";
  const motionSentence = `Motion: ${words(motion.physicsFamily)}, max ${motion.expressiveMomentsMax} expressive ${momentUnit} per screen.`;

  const bannedText =
    antiDrift.bannedPatterns.length > 0
      ? antiDrift.bannedPatterns.join(", ")
      : "none";
  const antiDriftSentence = `Anti-drift: bans ${bannedText}, exception budget ${antiDrift.exceptionBudget}.`;

  return [
    typographySentence,
    colorSentence,
    surfaceSentence,
    pacingSentence,
    motionSentence,
    antiDriftSentence,
  ];
}

/**
 * Identifies guardrail fields populated in effective guardrails that were absent in raw guardrails.
 */
export function compiledFields(
  raw: Guardrails | null | undefined,
  effective: Guardrails | null | undefined
): Set<CompiledFieldKey> {
  const result = new Set<CompiledFieldKey>();
  if (!effective) return result;

  if (
    effective.fonts?.maxFamilies !== undefined &&
    raw?.fonts?.maxFamilies === undefined
  ) {
    result.add("fonts.maxFamilies");
  }
  if (
    effective.radius?.allowedPx !== undefined &&
    raw?.radius?.allowedPx === undefined
  ) {
    result.add("radius.allowedPx");
  }
  if (
    effective.radius?.maxPx !== undefined &&
    raw?.radius?.maxPx === undefined
  ) {
    result.add("radius.maxPx");
  }
  if (
    effective.color?.maxAccents !== undefined &&
    raw?.color?.maxAccents === undefined
  ) {
    result.add("color.maxAccents");
  }
  if (
    effective.layout?.minWhitespaceRatio !== undefined &&
    raw?.layout?.minWhitespaceRatio === undefined
  ) {
    result.add("layout.minWhitespaceRatio");
  }
  if (hasForbidId(effective, "gradient") && !hasForbidId(raw, "gradient")) {
    result.add("forbid.gradient");
  }
  if (hasForbidId(effective, "box-shadow") && !hasForbidId(raw, "box-shadow")) {
    result.add("forbid.box-shadow");
  }

  return result;
}
