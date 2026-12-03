import { z } from "zod";

// Platform
export const PlatformSchema = z.enum(["web", "ios", "android", "desktop"]);
export type Platform = z.infer<typeof PlatformSchema>;
export const Platform = PlatformSchema;

// Stage
export const StageSchema = z.enum([
  "brief",
  "inspiration",
  "fonts",
  "tokens",
  "kit",
  "screens",
  "build",
]);
export type Stage = z.infer<typeof StageSchema>;
export const Stage = StageSchema;

// Inspiration
export const InspirationKindSchema = z.enum([
  "pinterest",
  "url",
  "image",
  "arena",
  "dribbble",
]);
export type InspirationKind = z.infer<typeof InspirationKindSchema>;
export const InspirationKind = InspirationKindSchema;

export const InspirationViewportSchema = z.enum(["desktop", "mobile"]);
export type InspirationViewport = z.infer<typeof InspirationViewportSchema>;
export const InspirationViewport = InspirationViewportSchema;

export const InspirationScreenshotSchema = z.object({
  path: z.string(),
  viewport: InspirationViewportSchema,
  url: z.string(),
});
export type InspirationScreenshot = z.infer<typeof InspirationScreenshotSchema>;
export const InspirationScreenshot = InspirationScreenshotSchema;

export const InspirationStatusSchema = z.enum([
  "pending",
  "captured",
  "failed",
]);
export type InspirationStatus = z.infer<typeof InspirationStatusSchema>;
export const InspirationStatus = InspirationStatusSchema;

export const INSPIRATION_REGION_TAGS = [
  "nav",
  "hero",
  "card",
  "footer",
  "form",
  "button",
  "typography",
  "color",
  "layout",
  "other",
] as const;

export const InspirationRegionTagSchema = z.enum(INSPIRATION_REGION_TAGS);
export type InspirationRegionTag = z.infer<typeof InspirationRegionTagSchema>;
export const InspirationRegionTag = InspirationRegionTagSchema;

export const InspirationRegionSchema = z
  .object({
    id: z.string().min(1),
    image: z.string().min(1),
    tag: InspirationRegionTagSchema,
    note: z.string().max(500).optional(),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().gt(0).max(1),
    height: z.number().gt(0).max(1),
  })
  .refine(
    (region) =>
      region.x + region.width <= 1.000001 &&
      region.y + region.height <= 1.000001,
    {
      message: "Region must stay inside the image",
    }
  );
export type InspirationRegion = z.infer<typeof InspirationRegionSchema>;
export const InspirationRegion = InspirationRegionSchema;

export const InspirationPaletteColorSchema = z.object({
  hex: z.string().regex(/^#[0-9a-f]{6}$/),
  share: z.number().min(0).max(1),
});
export type InspirationPaletteColor = z.infer<
  typeof InspirationPaletteColorSchema
>;
export const InspirationPaletteColor = InspirationPaletteColorSchema;

export const InspirationSchema = z.object({
  id: z.string(),
  kind: InspirationKindSchema,
  source: z.string(),
  notes: z.string().optional(),
  traits: z.array(z.string()),
  screenshots: z.array(InspirationScreenshotSchema).optional(),
  capture: z.string().optional(),
  capturedAt: z.string().optional(),
  status: InspirationStatusSchema.optional(),
  error: z.string().optional(),
  regions: z.array(InspirationRegionSchema).optional(),
  palette: z.array(InspirationPaletteColorSchema).max(12).optional(),
});
export type Inspiration = z.infer<typeof InspirationSchema>;
export const Inspiration = InspirationSchema;

// Brief
export const BriefKindSchema = z
  .enum(["software", "product", "service", "place", "game"])
  .describe("Business kind determining the landing section plan");
export type BriefKind = z.infer<typeof BriefKindSchema>;
export const BriefKind = BriefKindSchema;

export const ThisNotThatSchema = z
  .object({
    trait: z.string().min(1),
    isThis: z.string().min(1),
    notThat: z.string().min(1),
  })
  .describe("A brand trait as a behavioral contrast, e.g. confident, not loud");
export type ThisNotThat = z.infer<typeof ThisNotThatSchema>;
export const ThisNotThat = ThisNotThatSchema;

export const AntiReferenceSchema = z.object({
  label: z.string().min(1),
  forbiddenTraits: z.array(z.string()).default([]),
  rationale: z.string().optional(),
});
export type AntiReference = z.infer<typeof AntiReferenceSchema>;
export const AntiReference = AntiReferenceSchema;

export const GutTestItemSchema = z.object({
  refId: z.string(),
  score: z.number().int().min(1).max(5),
  traits: z.array(z.string()).default([]),
});
export type GutTestItem = z.infer<typeof GutTestItemSchema>;
export const GutTestItem = GutTestItemSchema;

export const GutTestSchema = z.object({
  items: z.array(GutTestItemSchema).min(1),
  contradictions: z.array(z.string()).default([]),
});
export type GutTest = z.infer<typeof GutTestSchema>;
export const GutTest = GutTestSchema;

export const BriefSchema = z.object({
  kind: BriefKindSchema.describe(
    "Business kind determining the landing section plan: software, product, service, place, or game"
  ),
  trade: z
    .string()
    .optional()
    .describe("The trade such as cafe or clinic"),
  audience: z.string().optional().describe("Target audience"),
  facts: z
    .array(z.string())
    .default([])
    .describe(
      "Figures, prices, hours, counts, years and names the copy may state, each as written"
    ),
  people: z
    .array(z.string())
    .default([])
    .describe("Names the copy may use"),
  onlyness: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The single ownable positioning claim: what only this business delivers in its category."
    ),
  thisNotThat: z
    .array(ThisNotThatSchema)
    .max(5)
    .optional()
    .describe("Brand traits expressed as behavioral contrasts"),
  antiReferences: z
    .array(AntiReferenceSchema)
    .max(4)
    .optional()
    .describe(
      "What the interface must never become; compiled into drift checks."
    ),
  gutTest: GutTestSchema.optional().describe(
    "Scored visual gut-test items and detected contradictions"
  ),
});
export type Brief = z.infer<typeof BriefSchema>;
export const Brief = BriefSchema;

// ProjectFile
export const ProjectFileSchema = z.object({
  name: z.string(),
  platforms: z.array(PlatformSchema).min(1),
  stage: StageSchema,
  inspiration: z.array(InspirationSchema),
  brief: BriefSchema.optional(),
});
export type ProjectFile = z.infer<typeof ProjectFileSchema>;
export const ProjectFile = ProjectFileSchema;

// Token
export const TokenSchema = z.object({
  $value: z.union([z.string(), z.number()]),
  $type: z.string().optional(),
  $description: z.string().optional(),
  $extensions: z.record(z.string(), z.unknown()).optional(),
});
export type Token = z.infer<typeof TokenSchema>;
export const Token = TokenSchema;

// TokensFile (nested groups of tokens; a node is a token when it has $value)
export type TokenGroup = {
  [key: string]: Token | TokenGroup | unknown;
};
export type TokensFile = {
  [key: string]: Token | TokenGroup | unknown;
};
export const TokensFileSchema: z.ZodType<TokensFile> = z.record(
  z.string(),
  z.unknown()
);
export const TokensFile = TokensFileSchema;

export interface FlattenedToken {
  path: string;
  token: Token;
  resolvedValue: string | number | undefined;
  resolved: string | number | undefined;
  aliasError?: string;
}

export function getDarkModeValue(token: Token): string | number | undefined {
  const ext = token.$extensions as Record<string, unknown> | undefined;
  const designAgent = ext?.["design-agent"] as Record<string, unknown> | undefined;
  const modes = designAgent?.modes as Record<string, unknown> | undefined;
  const dark = modes?.dark;
  if (typeof dark === "string" || typeof dark === "number") {
    return dark;
  }
  return undefined;
}

export function flattenTokens(file: TokensFile): FlattenedToken[] {
  const rawTokens = new Map<string, Token>();

  function collect(node: unknown, pathParts: string[]) {
    if (typeof node !== "object" || node === null || Array.isArray(node)) {
      return;
    }
    if ("$value" in node) {
      rawTokens.set(pathParts.join("."), node as Token);
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (typeof child === "object" && child !== null && !Array.isArray(child)) {
        collect(child, [...pathParts, key]);
      }
    }
  }

  collect(file, []);

  const ALIAS_REGEX = /^\s*\{([^}]+)\}\s*$/;

  function resolveVal(
    tokenPath: string,
    currentVal: string | number,
    visited: Set<string>
  ): { value?: string | number; error?: string } {
    if (typeof currentVal !== "string") {
      return { value: currentVal };
    }
    const match = currentVal.match(ALIAS_REGEX);
    if (!match || !match[1]) {
      return { value: currentVal };
    }
    const targetPath = match[1].trim();
    if (visited.has(targetPath)) {
      const cycle = [...visited, targetPath].join(" -> ");
      return { error: `Alias cycle detected: ${cycle}` };
    }
    const targetToken = rawTokens.get(targetPath);
    if (!targetToken) {
      return { error: `Unresolved alias: {${targetPath}}` };
    }
    const nextVisited = new Set(visited);
    nextVisited.add(targetPath);
    return resolveVal(targetPath, targetToken.$value, nextVisited);
  }

  const result: FlattenedToken[] = [];

  for (const [path, token] of rawTokens.entries()) {
    const visited = new Set<string>([path]);
    const resolvedResult = resolveVal(path, token.$value, visited);

    result.push({
      path,
      token,
      resolvedValue: resolvedResult.value,
      resolved: resolvedResult.value,
      aliasError: resolvedResult.error,
    });
  }

  return result;
}

export function resolveDarkMode(
  token: Token,
  tokenMap: Map<string, FlattenedToken>
): string | number | undefined {
  const rawDark = getDarkModeValue(token);
  if (rawDark === undefined) return undefined;
  if (typeof rawDark !== "string") return rawDark;
  const match = rawDark.match(/^\s*\{([^}]+)\}\s*$/);
  if (!match || !match[1]) return rawDark;
  const target = match[1].trim();
  const targetToken = tokenMap.get(target);
  return targetToken?.resolvedValue;
}

// Component
export const NestingRuleSchema = z.object({
  outer: z.string(),
  padding: z.string(),
  inner: z.string(),
});
export type NestingRule = z.infer<typeof NestingRuleSchema>;
export const NestingRule = NestingRuleSchema;

export const ComponentSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  variants: z.array(z.string()),
  states: z.array(z.string()),
  tokens: z.array(z.string()),
  html: z.string(),
  previewUrl: z.string().optional(),
  nesting: z.array(NestingRuleSchema).optional(),
});
export type Component = z.infer<typeof ComponentSchema>;
export const Component = ComponentSchema;

// ComponentsFile
export const ComponentsFileSchema = z.object({
  components: z.array(ComponentSchema),
});
export type ComponentsFile = z.infer<typeof ComponentsFileSchema>;
export const ComponentsFile = ComponentsFileSchema;

// Comment
export const CommentTargetKindSchema = z.enum([
  "token",
  "component",
  "screen",
  "canvas",
  "inspiration",
  "guardrails",
  "kit",
  "font",
  "icon",
]);
export type CommentTargetKind = z.infer<typeof CommentTargetKindSchema>;
export const CommentTargetKind = CommentTargetKindSchema;

export const CommentTargetSchema = z.object({
  kind: CommentTargetKindSchema,
  id: z.string(),
  x: z.number().optional(),
  y: z.number().optional(),
});
export type CommentTarget = z.infer<typeof CommentTargetSchema>;
export const CommentTarget = CommentTargetSchema;

export const CommentAuthorSchema = z.enum(["user", "agent"]);
export type CommentAuthor = z.infer<typeof CommentAuthorSchema>;

export const CommentTriageSchema = z.enum(["do", "try", "consider"]);
export type CommentTriage = z.infer<typeof CommentTriageSchema>;
export const CommentTriage = CommentTriageSchema;

export const CommentSchema = z.object({
  id: z.string(),
  target: CommentTargetSchema,
  author: CommentAuthorSchema,
  body: z.string(),
  createdAt: z.string(),
  resolved: z.boolean(),
  parentId: z.string().optional(),
  sentAt: z.string().optional(),
  triage: CommentTriageSchema.optional(),
});
export type Comment = z.infer<typeof CommentSchema>;
export const Comment = CommentSchema;

// Review
export const ReviewGateSchema = z.enum([
  "guardrails",
  "fonts",
  "tokens",
  "kit",
  "screens",
  // Not a stage: the user approves an icon set whose license is not used without asking.
  "icon-license",
]);
export type ReviewGate = z.infer<typeof ReviewGateSchema>;

export const ReviewStatusSchema = z.enum(["pending", "submitted"]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const ReviewDecisionSchema = z.enum(["approved", "changes"]);
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>;

export const ReviewSchema = z.object({
  id: z.string(),
  gate: ReviewGateSchema,
  status: ReviewStatusSchema,
  requestedAt: z.string(),
  submittedAt: z.string().optional(),
  decision: ReviewDecisionSchema.optional(),
  subjectHash: z.string().optional(),
});
export type Review = z.infer<typeof ReviewSchema>;
export const Review = ReviewSchema;

// Critique
export const CritiqueTargetKindSchema = z.enum(["kit", "screen"]);
export type CritiqueTargetKind = z.infer<typeof CritiqueTargetKindSchema>;

export const CritiqueTargetSchema = z.object({
  kind: CritiqueTargetKindSchema,
  id: z.string(),
});
export type CritiqueTarget = z.infer<typeof CritiqueTargetSchema>;

export const CritiqueChecklistItemSchema = z.object({
  id: z.string(),
  pass: z.boolean(),
  evidence: z.string().min(1),
});
export type CritiqueChecklistItem = z.infer<typeof CritiqueChecklistItemSchema>;

export const CritiqueRationaleItemSchema = z.object({
  decision: z.string(),
  why: z.string(),
  rejected: z.array(z.string()),
  tradeoff: z.string(),
});
export type CritiqueRationaleItem = z.infer<typeof CritiqueRationaleItemSchema>;

export const CritiqueSchema = z.object({
  target: CritiqueTargetSchema,
  hash: z.string(),
  checklist: z.array(CritiqueChecklistItemSchema).min(10),
  strengths: z.array(z.string()).max(3),
  weaknesses: z.array(z.string()).max(3),
  fixes: z.array(z.string()),
  rationale: z.array(CritiqueRationaleItemSchema),
  createdAt: z.string(),
});
export type Critique = z.infer<typeof CritiqueSchema>;
export const Critique = CritiqueSchema;

export const CritiquesFileSchema = z.object({
  critiques: z.array(CritiqueSchema),
});
export type CritiquesFile = z.infer<typeof CritiquesFileSchema>;
export const CritiquesFile = CritiquesFileSchema;

// CommentsFile
export const CommentsFileSchema = z.object({
  comments: z.array(CommentSchema),
  reviews: z.array(ReviewSchema),
});
export type CommentsFile = z.infer<typeof CommentsFileSchema>;
export const CommentsFile = CommentsFileSchema;

// Design Decision Records (DDR)
export const DecisionAlternativeSchema = z.object({
  option: z.string().min(1),
  whyRejected: z.string().min(1),
});
export type DecisionAlternative = z.infer<typeof DecisionAlternativeSchema>;
export const DecisionAlternative = DecisionAlternativeSchema;

export const DecisionStatusSchema = z.enum(["accepted", "superseded"]);
export type DecisionStatus = z.infer<typeof DecisionStatusSchema>;
export const DecisionStatus = DecisionStatusSchema;

export const DecisionRecordSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  context: z.string().min(1),
  decision: z.string().min(1),
  alternatives: z
    .array(DecisionAlternativeSchema)
    .min(2)
    .refine(
      (alts) =>
        new Set(alts.map((a) => a.option.trim().toLowerCase())).size ===
        alts.length,
      {
        message: "Rejected alternatives must be distinct",
      }
    ),
  consequences: z.array(z.string()).default([]),
  nodes: z.array(z.string()).default([]),
  commentIds: z.array(z.string()).default([]),
  status: DecisionStatusSchema.default("accepted"),
  supersededBy: z.string().optional(),
  createdAt: z.string(),
});
export type DecisionRecord = z.infer<typeof DecisionRecordSchema>;
export const DecisionRecord = DecisionRecordSchema;

export const DecisionsFileSchema = z.object({
  version: z.literal(1),
  decisions: z.array(DecisionRecordSchema).default([]),
});
export type DecisionsFile = z.infer<typeof DecisionsFileSchema>;
export const DecisionsFile = DecisionsFileSchema;

// Issue & ValidationResult
export const IssueSeveritySchema = z.enum(["error", "warning"]);
export type IssueSeverity = z.infer<typeof IssueSeveritySchema>;

export const IssueSchema = z.object({
  rule: z.string(),
  severity: IssueSeveritySchema,
  path: z.string(),
  message: z.string(),
  fix: z.string().optional(),
});
export type Issue = z.infer<typeof IssueSchema>;
export const Issue = IssueSchema;

export const ValidationResultSchema = z.object({
  ok: z.boolean(),
  issues: z.array(IssueSchema),
});
export type ValidationResult = z.infer<typeof ValidationResultSchema>;
export const ValidationResult = ValidationResultSchema;
