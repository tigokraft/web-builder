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
