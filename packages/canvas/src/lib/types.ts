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
}

export interface CanvasValidation {
  tokens: import("@design-agent/rules").ValidationResult;
  components: import("@design-agent/rules").ValidationResult;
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
}

export interface ChangeEventData {
  kind: string;
  [key: string]: unknown;
}

export type CanvasView = "inspiration" | "tokens" | "kit" | "screens";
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
