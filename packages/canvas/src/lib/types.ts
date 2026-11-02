export type {
  Platform,
  Stage,
  InspirationKind,
  Inspiration,
  ProjectFile,
  Token,
  TokenGroup,
  TokensFile,
  FlattenedToken,
  Component,
  ComponentsFile,
  NestingRule,
  CommentTargetKind,
  CommentTarget,
  CommentAuthor,
  Comment,
  ReviewGate,
  ReviewStatus,
  ReviewDecision,
  Review,
  CommentsFile,
  IssueSeverity,
  Issue,
  ValidationResult,
} from "@design-agent/rules";

export {
  flattenTokens,
  contrastRatio,
  getDarkModeValue,
  resolveDarkMode,
} from "@design-agent/rules";

export interface Screen {
  id: string;
  name: string;
  description?: string;
  html: string;
  components: string[];
  previewUrl?: string;
  profile?: "marketing" | "dashboard" | "mobile";
}

export interface CanvasValidation {
  tokens: import("@design-agent/rules").ValidationResult;
  components: import("@design-agent/rules").ValidationResult;
}

export type GuardrailsStatus =
  | "none"
  | "unreviewed"
  | "approved"
  | "changed"
  | "changes-requested";

export type FontsStatus =
  | "none"
  | "unreviewed"
  | "approved"
  | "changed"
  | "changes-requested";

export interface FontPickFile {
  path: string;
  style: string;
  weight: number;
  unicodeRange?: string;
}

export interface FontPick {
  id: string;
  family: string;
  fallback: string;
  class?: string;
  files: FontPickFile[];
  license: { id: string; file: string };
}

export interface FontPairing {
  score: number;
  verdict: "accept" | "warn" | "reject";
  reasons: string[];
  sizeAdjust?: number;
}

export interface FontsFile {
  version: 1;
  selection: {
    heading: FontPick;
    body: FontPick;
    mono?: FontPick;
  };
  pairing: FontPairing;
  rationale: string;
  setAt: string;
}

export interface GuardrailsFonts {
  maxFamilies?: number;
  allowedFamilies?: string[];
  severity?: import("@design-agent/rules").IssueSeverity | string;
}

export interface GuardrailsRadius {
  maxPx?: number;
  allowedPx?: number[];
  severity?: import("@design-agent/rules").IssueSeverity | string;
}

export interface GuardrailsColor {
  maxAccents?: number;
  severity?: import("@design-agent/rules").IssueSeverity | string;
}

export interface GuardrailsLayoutProfile {
  minWhitespaceRatio?: number;
  firstViewportMinWhitespaceRatio?: number;
  maxWhitespaceRatio?: number;
  maxDistinctFontSizes?: number;
  maxAlignmentEdges?: number;
  maxDistinctColors?: number;
  severity?: import("@design-agent/rules").IssueSeverity | string;
}

export interface GuardrailsLayoutProfiles {
  marketing?: GuardrailsLayoutProfile;
  dashboard?: GuardrailsLayoutProfile;
  mobile?: GuardrailsLayoutProfile;
}

export interface GuardrailsLayout {
  profile?: string;
  profiles?: GuardrailsLayoutProfiles;
  minWhitespaceRatio?: number;
  firstViewportMinWhitespaceRatio?: number;
  maxWhitespaceRatio?: number;
  maxDistinctFontSizes?: number;
  maxAlignmentEdges?: number;
  maxDistinctColors?: number;
  severity?: import("@design-agent/rules").IssueSeverity | string;
}

export interface GuardrailsForbidItem {
  id?: string;
  description: string;
  pattern?: string;
  severity?: import("@design-agent/rules").IssueSeverity | string;
}

export interface Guardrails {
  version?: string | number;
  fonts?: GuardrailsFonts;
  radius?: GuardrailsRadius;
  color?: GuardrailsColor;
  layout?: GuardrailsLayout;
  forbid?: GuardrailsForbidItem[];
  notes?: string[];
}

export interface CritiqueTarget {
  kind: "kit" | "screen";
  id?: string;
}

export interface CritiqueChecklistItem {
  id: string;
  pass: boolean;
  evidence?: string;
}

export interface CritiqueRationaleItem {
  decision: string;
  why: string;
  rejected?: string;
  tradeoff?: string;
}

export interface Critique {
  target: CritiqueTarget;
  hash: string;
  checklist?: CritiqueChecklistItem[];
  strengths?: string[];
  weaknesses?: string[];
  fixes?: string[];
  rationale?: CritiqueRationaleItem[];
  createdAt?: string;
}

export interface RenderResult {
  kind: "kit" | "component" | "screen";
  id: string;
  hash: string;
  viewport?: string;
  theme?: string;
  file?: string;
  url?: string;
  metrics?: Record<string, unknown>;
  issues?: import("@design-agent/rules").Issue[];
  createdAt?: string;
}

export interface CurrentHashes {
  kit?: string | null;
  screens?: Record<string, string>;
}

export type CritiqueStatus = "Missing" | "Stale" | "Current";

export function getCritiqueForTarget(
  critiques: Critique[] | undefined,
  target: CritiqueTarget
): Critique | undefined {
  if (!critiques) return undefined;
  return critiques.find((c) => {
    if (target.kind === "kit") {
      return c.target.kind === "kit";
    }
    return c.target.kind === "screen" && c.target.id === target.id;
  });
}

export function getCurrentHashForTarget(
  currentHashes: CurrentHashes | undefined,
  target: CritiqueTarget
): string | null {
  if (!currentHashes) return null;
  if (target.kind === "kit") {
    return currentHashes.kit ?? null;
  }
  if (target.kind === "screen" && target.id) {
    const screens = currentHashes.screens;
    if (screens && target.id in screens) {
      return screens[target.id] ?? null;
    }
  }
  return null;
}

export function getCritiqueStatus(
  critique: Critique | undefined,
  currentHash: string | null
): CritiqueStatus {
  if (!critique) return "Missing";
  if (currentHash && critique.hash === currentHash) return "Current";
  return "Stale";
}

export interface CanvasState {
  project: import("@design-agent/rules").ProjectFile | null;
  tokens: import("@design-agent/rules").TokensFile | null;
  cssVars: string;
  components: import("@design-agent/rules").Component[];
  screens: Screen[];
  comments: import("@design-agent/rules").CommentsFile;
  validation: CanvasValidation;
  pendingReview: import("@design-agent/rules").Review | null;
  guardrails?: Guardrails | null;
  guardrailsIssues?: import("@design-agent/rules").Issue[];
  guardrailsStatus?: GuardrailsStatus;
  fonts?: FontsFile | null;
  fontsStatus?: FontsStatus;
  critiques?: Critique[];
  renders?: RenderResult[];
  currentHashes?: CurrentHashes;
}

export interface ChangeEventData {
  kind: string;
  [key: string]: unknown;
}

export type CanvasView =
  | "guardrails"
  | "fonts"
  | "inspiration"
  | "tokens"
  | "kit"
  | "screens";
export type CanvasTheme = "light" | "dark";

export interface CanvasSelection {
  kind: string;
  id: string;
  source?: "canvas" | "sidebar" | string;
}

export interface CanvasTransform {
  x: number;
  y: number;
  scale: number;
}

export interface CanvasFrame {
  id: string;
  kind: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CapturePage {
  url?: string;
  viewport?: string;
  title?: string;
}

export interface MeasuredFontFamily {
  family?: string;
  share?: number;
  usedFor?: string;
}

export interface MeasuredFontSize {
  px?: number;
  share?: number;
}

export interface MeasuredColorRole {
  role?: string;
  share?: number;
}

export interface MeasuredColor {
  hex?: string;
  roles?: MeasuredColorRole[];
  chroma?: number;
  lightness?: number;
}

export interface MeasuredRadius {
  value?: number | "full";
  share?: number;
  on?: string;
}

export interface MeasuredSpacing {
  onGridShare?: number;
  commonSteps?: number[];
}

export interface MeasuredControls {
  medianHeight?: number;
}

export interface MeasuredData {
  fonts?: {
    families?: MeasuredFontFamily[];
    sizes?: MeasuredFontSize[];
    weights?: number[];
    bodyLineHeight?: number;
    bodySize?: {
      desktop?: number;
      mobile?: number;
    };
  };
  colors?: MeasuredColor[];
  radii?: MeasuredRadius[];
  spacing?: MeasuredSpacing;
  shadows?: {
    distinctCount?: number;
  };
  controls?: MeasuredControls;
}

export interface SuggestedData {
  tokens?: import("@design-agent/rules").TokensFile | Record<string, unknown>;
  validation?: import("@design-agent/rules").ValidationResult;
}

export interface InspirationCapture {
  url?: string;
  pages?: CapturePage[];
  screenshots?: Array<{
    path?: string;
    viewport?: string;
    url?: string;
  }>;
  measured?: MeasuredData;
  traits?: string[];
  suggested?: SuggestedData;
  skipped?: boolean;
}
