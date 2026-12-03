import type {
  AntiReference,
  ArtDirectionFile,
  DecisionRecord,
  FontsFile,
  LandingDeal,
  ThisNotThat,
} from "@design-agent/rules";

export type {
  Platform,
  Stage,
  InspirationKind,
  Inspiration,
  InspirationRegion,
  InspirationRegionTag,
  InspirationPaletteColor,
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
  CommentTriage,
  ReviewGate,
  ReviewStatus,
  ReviewDecision,
  Review,
  CommentsFile,
  DecisionAlternative,
  DecisionStatus,
  DecisionRecord,
  DesignNodeKind,
  DesignNodeState,
  NodeLock,
  IssueSeverity,
  Issue,
  ValidationResult,
  FontPickFile,
  FontPick,
  FontsFile,
  UploadRecord,
  LandingDeal,
  ArtDirectionFile,
  ThisNotThat,
  AntiReference,
} from "@design-agent/rules";

export {
  flattenTokens,
  contrastRatio,
  getDarkModeValue,
  resolveDarkMode,
  INSPIRATION_REGION_TAGS,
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
  effectiveGuardrails?: Guardrails | null;
  artDirection?: ArtDirectionFile | null;
  guardrailsIssues?: import("@design-agent/rules").Issue[];
  guardrailsStatus?: GuardrailsStatus;
  /** Dealt landing parts and vetoes, or null when no deal has been made. */
  landing?: LandingDeal | null;
  fonts?: FontsFile | null;
  fontsStatus?: FontsStatus;
  fontUploads?: import("@design-agent/rules").UploadRecord[];
  icons?: CanvasIcons | null;
  /** An icon set license waiting for the user's approval at the icon-license gate. */
  iconLicenseRequest?: import("@design-agent/rules").IconLicenseRequest | null;
  /** The user's own icon sets in design/icons/sources, with a few icons to show. */
  iconUploads?: IconUploadSummary[];
  /** Brand and tool logos added with logos_add. */
  logos?: CanvasLogos | null;
  critiques?: Critique[];
  renders?: RenderResult[];
  currentHashes?: CurrentHashes;
  designState?: DesignState;
  decisions?: DecisionRecord[];
  branches?: BranchSummary[];
}

export interface DesignNode {
  id: string;
  kind: import("@design-agent/rules").DesignNodeKind;
  state: import("@design-agent/rules").DesignNodeState;
  lock?: import("@design-agent/rules").NodeLock;
  upstream: string[];
}

export interface PendingProposalHypothesis {
  statement: string;
  predicts: string;
  evidence?: string[];
  targets: string[];
  blastRadius: string[];
  lockedImpact: string[];
}

export interface PendingProposal {
  id: string;
  createdAt?: string;
  feedback: string;
  commentIds?: string[];
  hypotheses: PendingProposalHypothesis[];
  status?: "pending" | "applied" | "dismissed";
}

export interface DesignState {
  nodes: DesignNode[];
  pendingProposals: PendingProposal[];
}

export interface BranchSummary {
  id: string;
  label: string;
  rationale: string;
  probability: number;
  createdAt: string;
  base: string;
  artDirection?: ArtDirectionFile | null;
  cssVars: string;
}

export interface IconUploadSummary {
  id: string;
  name: string;
  grid: number;
  icons: number;
  styles: import("@design-agent/rules").IconStyle[];
  license: import("@design-agent/rules").IconUpload["license"];
  licenseStatus: "allowed" | "attribution" | "approval";
  skipped: Array<{ file: string; reason: string }>;
  via: "tool" | "canvas";
  uploadedAt: string;
  samples: Array<{ name: string; svg: string }>;
}

export interface ChangeEventData {
  kind: string;
  [key: string]: unknown;
}

export interface CanvasIcons {
  file: import("@design-agent/rules").IconsFile;
  /** SVG markup keyed by "name|style". */
  svgs: Record<string, string>;
}

export interface CanvasLogos {
  file: import("@design-agent/rules").LogosFile;
  /** SVG markup keyed by "source:name". */
  svgs: Record<string, string>;
}

export type CanvasView =
  | "guardrails"
  | "fonts"
  | "icons"
  | "inspiration"
  | "tokens"
  | "kit"
  | "screens"
  | "branches"
  | "decisions";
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
