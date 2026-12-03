import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import { z } from "zod";
import type {
  ArtDirectionFile,
  CommentsFile,
  Component,
  ComponentsFile,
  Critique,
  CritiquesFile,
  DecisionRecord,
  DecisionsFile,
  FontsFile,
  GuardrailsFile,
  IconsFile,
  IconLicenseRequest,
  Inspiration,
  LandingDeal,
  Platform,
  ProjectFile,
  TokensFile,
  ValidationResult,
} from "@design-agent/rules";
import {
  ArtDirectionFileSchema,
  CommentsFileSchema,
  compileArtDirectionToGuardrails,
  ComponentSchema,
  ComponentsFileSchema,
  CritiqueSchema,
  CritiquesFileSchema,
  DecisionRecordSchema,
  DecisionsFileSchema,
  flattenTokens,
  FontsFileSchema,
  GuardrailsFileSchema,
  IconsFileSchema,
  LandingDealSchema,
  LogosFileSchema,
  validateLandingDeal,
  validateLandingPlan,
  validateLogos,
  colorFormatHtmlIssues,
  validateMotion,
  type LogosFile,
  IconLicenseRequestSchema,
  InspirationSchema,
  ProjectFileSchema,
  TokensFileSchema,
  validateComponents,
  validateFontsApproved,
  validateIcons,
  validateTokens,
  checkCustomIcon,
  customIconSource,
  customSpecFor,
} from "@design-agent/rules";

export const ScreenSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  html: z.string(),
  components: z.array(z.string()),
  previewUrl: z.string().optional(),
  profile: z.enum(["marketing", "dashboard", "mobile"]).optional(),
});
export type Screen = z.infer<typeof ScreenSchema>;

export type DesignKind =
  | "project"
  | "tokens"
  | "components"
  | "screens"
  | "comments"
  | "inspiration"
  | "critiques"
  | "guardrails"
  | "fonts"
  | "icons"
  | "renders"
  | "branches"
  | "decisions"
  | "state";

const BRANCH_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

export const BranchMetaSchema = z.object({
  id: z
    .string()
    .regex(
      BRANCH_ID_RE,
      "Branch ID must be 1-40 lowercase letters, digits, or dashes, starting with a letter or digit"
    ),
  label: z.string().min(1),
  rationale: z.string().min(1),
  probability: z.number().min(0).max(1),
  createdAt: z.string(),
  base: z.string().default("current"),
});
export type BranchMeta = z.infer<typeof BranchMetaSchema>;

export interface DesignBranch {
  meta: BranchMeta;
  tokens: TokensFile;
  artDirection: ArtDirectionFile | null;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

function validateWithSchema<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const p = issue.path.join(".") || "(root)";
        return `${p}: ${issue.message}`;
      })
      .join(", ");
    throw new Error(`Validation failed: ${details}`);
  }
  return result.data;
}

async function writeAtomicJson(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fsPromises.mkdir(dir, { recursive: true });
  const content = JSON.stringify(data, null, 2) + "\n";
  const tempPath = path.join(dir, `.tmp.${crypto.randomUUID()}`);
  await fsPromises.writeFile(tempPath, content, "utf-8");
  await fsPromises.rename(tempPath, filePath);
}

export function deriveKind(
  filename: string | Buffer | null | undefined
): DesignKind | null {
  if (!filename) return null;
  const str =
    typeof filename === "string"
      ? filename
      : Buffer.isBuffer(filename)
        ? filename.toString("utf-8")
        : null;
  if (!str) return null;
  const normalized = str.replace(/\\/g, "/");
  const parts = normalized.split("/").filter(Boolean);
  const first = parts[0] ?? "";

  if (first === ".history") return null;
  if (first === "branches") return "branches";
  if (first === "decisions.json") return "decisions";
  if (first === "state.json") return "state";
  if (first === "project.json") return "project";
  if (first === "tokens.json") return "tokens";
  if (first === "components.json") return "components";
  if (first === "comments.json") return "comments";
  if (first === "critiques.json") return "critiques";
  if (first === "guardrails.json" || first === "landing.json" || first === "art-direction.json") return "guardrails";
  if (first === "fonts.json" || first === "fonts") return "fonts";
  if (first === "icons.json" || first === "icons" || first === "logos.json" || first === "logos") return "icons";
  if (first === "screens") return "screens";
  if (first === "inspiration") return "inspiration";
  if (first === "renders") return "renders";

  if (normalized === "state.json" || normalized.endsWith("/state.json")) return "state";
  if (normalized.endsWith("decisions.json")) return "decisions";
  if (normalized.includes("branches/")) return "branches";
  if (normalized.endsWith("project.json")) return "project";
  if (normalized.endsWith("tokens.json")) return "tokens";
  if (normalized.endsWith("components.json")) return "components";
  if (normalized.endsWith("comments.json")) return "comments";
  if (normalized.endsWith("critiques.json")) return "critiques";
  if (normalized.endsWith("guardrails.json") || normalized.endsWith("landing.json") || normalized.endsWith("art-direction.json")) return "guardrails";
  if (normalized.endsWith("fonts.json")) return "fonts";
  if (normalized.endsWith("icons.json") || normalized.endsWith("logos.json")) return "icons";
  if (normalized.includes("screens/")) return "screens";
  if (normalized.includes("inspiration/")) return "inspiration";
  if (normalized.includes("renders/")) return "renders";

  if (
    first.endsWith(".json") &&
    ![
      "project.json",
      "tokens.json",
      "components.json",
      "comments.json",
      "critiques.json",
      "guardrails.json",
      "landing.json",
      "art-direction.json",
      "state.json",
      "decisions.json",
      "fonts.json",
      "icons.json",
      "logos.json",
    ].includes(first)
  ) {
    return "screens";
  }

  if (/\.(png|jpe?g|webp|svg|gif|avif)$/i.test(first)) {
    return "inspiration";
  }

  return null;
}

export class DesignStore {
  readonly root: string;
  readonly designDir: string;

  constructor(root: string) {
    this.root = root;
    this.designDir = path.join(root, "design");
  }

  async readProject(): Promise<ProjectFile | null> {
    const filePath = path.join(this.designDir, "project.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(ProjectFileSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async writeProject(project: ProjectFile): Promise<void> {
    const validated = validateWithSchema(ProjectFileSchema, project);
    const filePath = path.join(this.designDir, "project.json");
    await writeAtomicJson(filePath, validated);
  }

  async readTokens(): Promise<TokensFile | null> {
    const filePath = path.join(this.designDir, "tokens.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(TokensFileSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async writeTokens(tokens: TokensFile): Promise<void> {
    const validated = validateWithSchema(TokensFileSchema, tokens);
    const filePath = path.join(this.designDir, "tokens.json");
    await writeAtomicJson(filePath, validated);
  }

  async readComponents(): Promise<ComponentsFile> {
    const filePath = path.join(this.designDir, "components.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(ComponentsFileSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return { components: [] };
      }
      throw err;
    }
  }

  async writeComponents(file: ComponentsFile): Promise<void> {
    const validated = validateWithSchema(ComponentsFileSchema, file);
    const filePath = path.join(this.designDir, "components.json");
    await writeAtomicJson(filePath, validated);
  }

  async upsertComponent(component: Component): Promise<ComponentsFile> {
    const validated = validateWithSchema(ComponentSchema, component);
    const file = await this.readComponents();
    const index = file.components.findIndex((c) => c.id === validated.id);
    const nextComponents = [...file.components];
    if (index >= 0) {
      nextComponents[index] = validated;
    } else {
      nextComponents.push(validated);
    }
    const nextFile: ComponentsFile = {
      ...file,
      components: nextComponents,
    };
    await this.writeComponents(nextFile);
    return nextFile;
  }

  async removeComponent(id: string): Promise<ComponentsFile> {
    const file = await this.readComponents();
    const nextFile: ComponentsFile = {
      ...file,
      components: file.components.filter((c) => c.id !== id),
    };
    await this.writeComponents(nextFile);
    return nextFile;
  }

  async readScreens(): Promise<Screen[]> {
    const screensDir = path.join(this.designDir, "screens");
    try {
      const entries = await fsPromises.readdir(screensDir, { withFileTypes: true });
      const screens: Screen[] = [];
      for (const entry of entries) {
        if (entry.isFile() && entry.name.endsWith(".json")) {
          const filePath = path.join(screensDir, entry.name);
          const content = await fsPromises.readFile(filePath, "utf-8");
          const json: unknown = JSON.parse(content);
          screens.push(validateWithSchema(ScreenSchema, json));
        }
      }
      screens.sort((a, b) => a.name.localeCompare(b.name));
      return screens;
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return [];
      }
      throw err;
    }
  }

  async upsertScreen(screen: Screen): Promise<Screen> {
    const validated = validateWithSchema(ScreenSchema, screen);
    const screensDir = path.join(this.designDir, "screens");
    const filePath = path.join(screensDir, `${validated.id}.json`);
    await writeAtomicJson(filePath, validated);
    return validated;
  }

  async removeScreen(id: string): Promise<boolean> {
    validateWithSchema(ScreenSchema.shape.id, id);
    if (!id || id === "." || id.includes("/") || id.includes("\\") || id.includes("..")) {
      throw new Error(`Invalid screen ID: "${id}"`);
    }
    const screensDir = path.join(this.designDir, "screens");
    const filePath = path.join(screensDir, `${id}.json`);
    try {
      await fsPromises.unlink(filePath);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return false;
      }
      throw err;
    }

    const critiquesFile = await this.readCritiques();
    const remainingCritiques = critiquesFile.critiques.filter(
      (c) => !(c.target.kind === "screen" && c.target.id === id)
    );
    if (remainingCritiques.length !== critiquesFile.critiques.length) {
      await this.writeCritiques({
        ...critiquesFile,
        critiques: remainingCritiques,
      });
    }
    return true;
  }

  async readComments(): Promise<CommentsFile> {
    const filePath = path.join(this.designDir, "comments.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(CommentsFileSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return { comments: [], reviews: [] };
      }
      throw err;
    }
  }

  async writeComments(file: CommentsFile): Promise<void> {
    const validated = validateWithSchema(CommentsFileSchema, file);
    const filePath = path.join(this.designDir, "comments.json");
    await writeAtomicJson(filePath, validated);
  }

  async readGuardrails(): Promise<GuardrailsFile | null> {
    const filePath = path.join(this.designDir, "guardrails.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(GuardrailsFileSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async writeGuardrails(guardrails: GuardrailsFile): Promise<void> {
    const validated = validateWithSchema(GuardrailsFileSchema, guardrails);
    const filePath = path.join(this.designDir, "guardrails.json");
    await writeAtomicJson(filePath, validated);
  }

  async readArtDirection(): Promise<ArtDirectionFile | null> {
    const filePath = path.join(this.designDir, "art-direction.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(ArtDirectionFileSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async writeArtDirection(file: ArtDirectionFile): Promise<void> {
    const validated = validateWithSchema(ArtDirectionFileSchema, file);
    const filePath = path.join(this.designDir, "art-direction.json");
    await writeAtomicJson(filePath, validated);
  }

  async readEffectiveGuardrails(): Promise<GuardrailsFile | null> {
    const [guardrails, artDirection] = await Promise.all([
      this.readGuardrails(),
      this.readArtDirection(),
    ]);
    if (!artDirection) {
      return guardrails;
    }
    return compileArtDirectionToGuardrails(
      guardrails ?? { version: 1 },
      artDirection
    );
  }

  async readLanding(): Promise<LandingDeal | null> {
    const filePath = path.join(this.designDir, "landing.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(LandingDealSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async writeLanding(deal: LandingDeal): Promise<void> {
    const validated = validateWithSchema(LandingDealSchema, deal);
    const filePath = path.join(this.designDir, "landing.json");
    await writeAtomicJson(filePath, validated);
  }

  async readFonts(): Promise<FontsFile | null> {
    const filePath = path.join(this.designDir, "fonts.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(FontsFileSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async writeFonts(fonts: FontsFile): Promise<void> {
    const validated = validateWithSchema(FontsFileSchema, fonts);
    const filePath = path.join(this.designDir, "fonts.json");
    await writeAtomicJson(filePath, validated);
  }

  async readIcons(): Promise<IconsFile | null> {
    const filePath = path.join(this.designDir, "icons.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(IconsFileSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async writeIcons(icons: IconsFile): Promise<void> {
    const validated = validateWithSchema(IconsFileSchema, icons);
    const filePath = path.join(this.designDir, "icons.json");
    await writeAtomicJson(filePath, validated);
  }

  async readLogos(): Promise<LogosFile | null> {
    const filePath = path.join(this.designDir, "logos.json");
    try {
      return validateWithSchema(LogosFileSchema, JSON.parse(await fsPromises.readFile(filePath, "utf-8")));
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") return null;
      throw err;
    }
  }

  async writeLogos(logos: LogosFile): Promise<void> {
    await writeAtomicJson(path.join(this.designDir, "logos.json"), validateWithSchema(LogosFileSchema, logos));
  }

  /** A pending request for the user to approve an icon set's license (design/icons/license-request.json). */
  async readIconLicenseRequest(): Promise<IconLicenseRequest | null> {
    const filePath = path.join(this.designDir, "icons", "license-request.json");
    try {
      return validateWithSchema(IconLicenseRequestSchema, JSON.parse(await fsPromises.readFile(filePath, "utf-8")));
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") return null;
      throw err;
    }
  }

  async writeIconLicenseRequest(request: IconLicenseRequest | null): Promise<void> {
    const filePath = path.join(this.designDir, "icons", "license-request.json");
    if (request === null) {
      await fsPromises.rm(filePath, { force: true });
      return;
    }
    await writeAtomicJson(filePath, validateWithSchema(IconLicenseRequestSchema, request));
  }

  async readCritiques(): Promise<CritiquesFile> {
    const filePath = path.join(this.designDir, "critiques.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(CritiquesFileSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return { critiques: [] };
      }
      throw err;
    }
  }

  async writeCritiques(file: CritiquesFile): Promise<void> {
    const validated = validateWithSchema(CritiquesFileSchema, file);
    const filePath = path.join(this.designDir, "critiques.json");
    await writeAtomicJson(filePath, validated);
  }

  async upsertCritique(critique: Critique): Promise<CritiquesFile> {
    const validated = validateWithSchema(CritiqueSchema, critique);
    const file = await this.readCritiques();
    const index = file.critiques.findIndex(
      (c) =>
        c.target.kind === validated.target.kind &&
        c.target.id === validated.target.id
    );
    const nextCritiques = [...file.critiques];
    if (index >= 0) {
      nextCritiques[index] = validated;
    } else {
      nextCritiques.push(validated);
    }
    const nextFile: CritiquesFile = {
      ...file,
      critiques: nextCritiques,
    };
    await this.writeCritiques(nextFile);
    return nextFile;
  }

  private async readBranchWithMeta(branchDir: string, meta: BranchMeta): Promise<DesignBranch | null> {
    let tokens: TokensFile;
    try {
      const tokensRaw = await fsPromises.readFile(path.join(branchDir, "tokens.json"), "utf-8");
      tokens = validateWithSchema(TokensFileSchema, JSON.parse(tokensRaw) as unknown);
    } catch (err: unknown) {
      if (isNodeError(err) && (err.code === "ENOENT" || err.code === "ENOTDIR")) {
        return null;
      }
      throw err;
    }

    let artDirection: ArtDirectionFile | null = null;
    try {
      const adRaw = await fsPromises.readFile(path.join(branchDir, "art-direction.json"), "utf-8");
      artDirection = validateWithSchema(ArtDirectionFileSchema, JSON.parse(adRaw) as unknown);
    } catch (err: unknown) {
      if (!(isNodeError(err) && err.code === "ENOENT")) {
        throw err;
      }
    }

    return { meta, tokens, artDirection };
  }

  async readBranches(): Promise<DesignBranch[]> {
    const branchesDir = path.join(this.designDir, "branches");
    let entries: fs.Dirent[];
    try {
      entries = await fsPromises.readdir(branchesDir, { withFileTypes: true });
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return [];
      }
      throw err;
    }

    const branches: DesignBranch[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (!BRANCH_ID_RE.test(entry.name)) continue;
      const branchDir = path.join(branchesDir, entry.name);
      let meta: BranchMeta;
      try {
        const metaRaw = await fsPromises.readFile(path.join(branchDir, "branch.json"), "utf-8");
        meta = validateWithSchema(BranchMetaSchema, JSON.parse(metaRaw) as unknown);
      } catch {
        continue;
      }
      const branch = await this.readBranchWithMeta(branchDir, meta);
      if (branch) {
        branches.push(branch);
      }
    }

    branches.sort((a, b) => {
      if (a.meta.createdAt !== b.meta.createdAt) {
        return a.meta.createdAt < b.meta.createdAt ? -1 : 1;
      }
      if (a.meta.id !== b.meta.id) {
        return a.meta.id < b.meta.id ? -1 : 1;
      }
      return 0;
    });
    return branches;
  }

  async readBranch(id: string): Promise<DesignBranch | null> {
    validateWithSchema(BranchMetaSchema.shape.id, id);
    const branchDir = path.join(this.designDir, "branches", id);
    let meta: BranchMeta;
    try {
      const metaRaw = await fsPromises.readFile(path.join(branchDir, "branch.json"), "utf-8");
      meta = validateWithSchema(BranchMetaSchema, JSON.parse(metaRaw) as unknown);
    } catch (err: unknown) {
      if (isNodeError(err) && (err.code === "ENOENT" || err.code === "ENOTDIR")) {
        return null;
      }
      throw err;
    }
    return this.readBranchWithMeta(branchDir, meta);
  }

  async writeBranch(branch: DesignBranch): Promise<void> {
    const meta = validateWithSchema(BranchMetaSchema, branch.meta);
    const tokens = validateWithSchema(TokensFileSchema, branch.tokens);
    const artDirection =
      branch.artDirection !== null
        ? validateWithSchema(ArtDirectionFileSchema, branch.artDirection)
        : null;

    const branchDir = path.join(this.designDir, "branches", meta.id);
    await writeAtomicJson(path.join(branchDir, "branch.json"), meta);
    await writeAtomicJson(path.join(branchDir, "tokens.json"), tokens);

    const artDirectionPath = path.join(branchDir, "art-direction.json");
    if (artDirection !== null) {
      await writeAtomicJson(artDirectionPath, artDirection);
    } else {
      await fsPromises.rm(artDirectionPath, { force: true });
    }
  }

  async removeBranch(id: string): Promise<boolean> {
    validateWithSchema(BranchMetaSchema.shape.id, id);
    const branchDir = path.join(this.designDir, "branches", id);
    try {
      await fsPromises.stat(branchDir);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return false;
      }
      throw err;
    }
    await fsPromises.rm(branchDir, { recursive: true, force: true });
    return true;
  }

  async removeAllBranches(): Promise<void> {
    await fsPromises.rm(path.join(this.designDir, "branches"), {
      recursive: true,
      force: true,
    });
  }

  async readDecisions(): Promise<DecisionsFile> {
    const filePath = path.join(this.designDir, "decisions.json");
    try {
      const content = await fsPromises.readFile(filePath, "utf-8");
      const json: unknown = JSON.parse(content);
      return validateWithSchema(DecisionsFileSchema, json);
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return { version: 1, decisions: [] };
      }
      throw err;
    }
  }

  async writeDecisions(file: DecisionsFile): Promise<void> {
    const validated = validateWithSchema(DecisionsFileSchema, file);
    const filePath = path.join(this.designDir, "decisions.json");
    await writeAtomicJson(filePath, validated);
  }

  async addDecision(record: DecisionRecord): Promise<DecisionsFile> {
    const validated = validateWithSchema(DecisionRecordSchema, record);
    const file = await this.readDecisions();
    if (file.decisions.some((d) => d.id === validated.id)) {
      throw new Error(`Decision "${validated.id}" already exists`);
    }
    const nextFile: DecisionsFile = {
      version: 1,
      decisions: [...file.decisions, validated],
    };
    await this.writeDecisions(nextFile);
    return nextFile;
  }

  async supersedeDecision(id: string, byId: string): Promise<DecisionsFile> {
    const file = await this.readDecisions();
    const index = file.decisions.findIndex((d) => d.id === id);
    if (index === -1) {
      throw new Error(`Decision "${id}" not found`);
    }
    if (!file.decisions.some((d) => d.id === byId)) {
      throw new Error(`Superseding decision "${byId}" not found`);
    }
    const current = file.decisions[index];
    if (!current) {
      throw new Error(`Decision "${id}" not found`);
    }
    const nextDecisions = [...file.decisions];
    nextDecisions[index] = {
      ...current,
      status: "superseded",
      supersededBy: byId,
    };
    const nextFile: DecisionsFile = {
      version: 1,
      decisions: nextDecisions,
    };
    await this.writeDecisions(nextFile);
    return nextFile;
  }

  async addInspiration(item: Inspiration): Promise<ProjectFile> {
    const validatedItem = validateWithSchema(InspirationSchema, item);
    const project = await this.readProject();
    if (!project) {
      throw new Error("Project does not exist");
    }
    project.inspiration.push(validatedItem);
    await this.writeProject(project);
    return project;
  }

  async updateInspiration(
    id: string,
    patch: Partial<Inspiration>
  ): Promise<Inspiration> {
    const project = await this.readProject();
    if (!project) {
      const err = new Error("Project does not exist") as Error & { code: string };
      err.code = "NOT_FOUND";
      throw err;
    }
    const index = project.inspiration.findIndex((item) => item.id === id);
    if (index === -1) {
      const err = new Error(`Inspiration item "${id}" not found`) as Error & {
        code: string;
      };
      err.code = "NOT_FOUND";
      throw err;
    }
    const current = project.inspiration[index];
    if (!current) {
      const err = new Error(`Inspiration item "${id}" not found`) as Error & {
        code: string;
      };
      err.code = "NOT_FOUND";
      throw err;
    }
    const merged = { ...current, ...patch, id };
    const validated = validateWithSchema(InspirationSchema, merged);
    project.inspiration[index] = validated;
    await this.writeProject(project);
    return validated;
  }

  async removeInspiration(id: string): Promise<ProjectFile> {
    const project = await this.readProject();
    if (!project) {
      const err = new Error("Project does not exist") as Error & { code: string };
      err.code = "NOT_FOUND";
      throw err;
    }
    const index = project.inspiration.findIndex((item) => item.id === id);
    if (index === -1) {
      const err = new Error(`Inspiration item "${id}" not found`) as Error & {
        code: string;
      };
      err.code = "NOT_FOUND";
      throw err;
    }
    project.inspiration.splice(index, 1);
    await this.writeProject(project);
    return project;
  }

  async saveInspirationFile(fileName: string, data: Uint8Array): Promise<string> {
    const base = path.basename(fileName);
    const sanitized = base.replace(/[^a-zA-Z0-9._-]/g, "");
    if (!sanitized || sanitized === "." || sanitized === "..") {
      throw new Error("Invalid inspiration file name");
    }
    const inspDir = path.join(this.designDir, "inspiration");
    await fsPromises.mkdir(inspDir, { recursive: true });
    const targetPath = path.join(inspDir, sanitized);
    const tempPath = path.join(inspDir, `.tmp.${crypto.randomUUID()}`);
    await fsPromises.writeFile(tempPath, data);
    await fsPromises.rename(tempPath, targetPath);
    return path.relative(this.root, targetPath);
  }

  async readCapture<T = unknown>(id: string): Promise<T | null> {
    if (!/^[a-zA-Z0-9-]+$/.test(id)) {
      return null;
    }
    const capturePath = path.join(this.designDir, "inspiration", `${id}.json`);
    try {
      const content = await fsPromises.readFile(capturePath, "utf-8");
      return JSON.parse(content) as T;
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return null;
      }
      return null;
    }
  }

  async validate(): Promise<{
    tokens: ValidationResult;
    components: ValidationResult;
  }> {
    const project = await this.readProject();
    const platforms: Platform[] = project?.platforms ?? ["web"];
    const tokens = await this.readTokens();
    const components = await this.readComponents();

    let tokensResult: ValidationResult;
    if (
      !tokens ||
      Object.keys(tokens).length === 0 ||
      flattenTokens(tokens).length === 0
    ) {
      const stage = project?.stage;
      const isPreTokensStage =
        !project ||
        stage === "brief" ||
        stage === "inspiration" ||
        stage === "fonts";

      if (isPreTokensStage) {
        tokensResult = {
          ok: true,
          issues: [],
        };
      } else {
        tokensResult = {
          ok: false,
          issues: [
            {
              rule: "missing-tokens",
              severity: "error",
              path: "tokens",
              message: "Design tokens are missing or empty",
            },
          ],
        };
      }
    } else {
      tokensResult = validateTokens(tokens, platforms);
      const fontIssues = validateFontsApproved(tokens, await this.readFonts());
      if (fontIssues.length > 0) {
        tokensResult = {
          ok: false,
          issues: [...tokensResult.issues, ...fontIssues],
        };
      }
    }

    let componentsResult = validateComponents(components, tokens ?? {});
    const icons = await this.readIcons();
    const screens = await this.readScreens();
    const iconIssues = validateIcons(
      [
        ...components.components.map((c) => ({ path: `components.${c.id}`, html: c.html })),
        ...screens.map((sc) => ({ path: `screens.${sc.id}`, html: sc.html })),
      ],
      icons
    );
    iconIssues.push(
      ...screens.flatMap((sc) => colorFormatHtmlIssues(`screens.${sc.id}.html`, sc.html))
    );
    const defaultProfile = (await this.readGuardrails())?.layout?.profile;
    iconIssues.push(
      ...validateLogos(
        [
          ...components.components.map((c) => ({ path: `components.${c.id}`, html: c.html })),
          ...screens.map((sc) => ({ path: `screens.${sc.id}`, html: sc.html, marketing: (sc.profile ?? defaultProfile) === "marketing" })),
        ],
        await this.readLogos()
      )
    );
    iconIssues.push(
      ...validateLandingPlan(
        screens.map((sc) => ({ id: sc.id, html: sc.html, marketing: (sc.profile ?? defaultProfile) === "marketing" })),
        project?.brief
      )
    );
    const deal = await this.readLanding();
    iconIssues.push(
      ...validateLandingDeal(
        components.components.map((c) => ({ id: c.id, html: c.html })),
        screens.map((sc) => ({ id: sc.id, html: sc.html, marketing: (sc.profile ?? defaultProfile) === "marketing" })),
        deal
      )
    );
    iconIssues.push(
      ...validateMotion(
        components.components.map((c) => ({ id: c.id, html: c.html })),
        screens.map((sc) => ({
          id: sc.id,
          html: sc.html,
          components: sc.components,
          marketing: (sc.profile ?? defaultProfile) === "marketing",
        })),
        tokens
      )
    );
    for (const entry of icons?.icons ?? []) {
      if (!entry.custom || !icons) continue;
      const spec = customSpecFor(icons, entry.style);
      let source: string | null = null;
      try {
        source = await fsPromises.readFile(path.join(this.root, entry.file), "utf-8");
      } catch {
        source = null;
      }
      if (!spec || source === null) {
        iconIssues.push({
          rule: "custom-icon-missing",
          severity: "error",
          path: `icons.custom.${entry.name}`,
          message: source === null ? `${entry.file} is missing.` : `Custom icon "${entry.name}" uses style "${entry.style}", which is not chosen.`,
          fix: `Draw it again with icons_create.`,
        });
        continue;
      }
      iconIssues.push(...checkCustomIcon(customIconSource(source), spec, entry.name).issues.filter((i) => i.severity === "error"));
    }
    if (iconIssues.length > 0) {
      componentsResult = {
        ok: componentsResult.ok && !iconIssues.some((i) => i.severity === "error"),
        issues: [...componentsResult.issues, ...iconIssues],
      };
    }

    return {
      tokens: tokensResult,
      components: componentsResult,
    };
  }

  watch(onChange: (kind: DesignKind) => void): () => void {
    fs.mkdirSync(this.designDir, { recursive: true });
    const timers = new Map<DesignKind, NodeJS.Timeout>();

    const watcher = fs.watch(
      this.designDir,
      { recursive: true },
      (eventType: string, filename: string | Buffer | null) => {
        const kind = deriveKind(filename);
        if (!kind) return;
        const existing = timers.get(kind);
        if (existing) {
          clearTimeout(existing);
        }
        timers.set(
          kind,
          setTimeout(() => {
            timers.delete(kind);
            onChange(kind);
          }, 100)
        );
      }
    );

    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
      watcher.close();
    };
  }
}
