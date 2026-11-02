import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type { CustomizeOperation, FontPickFile, OpenFontLicense } from "@design-agent/rules";
import {
  describeOperation,
  familySlug,
  forbiddenNameWords,
  orderOperations,
  subsetCodepoints,
} from "@design-agent/rules";
import { freezeFeatures, type FreezeReport } from "./freeze.js";
import { hbSubset } from "./harfbuzz.js";
import { cssWeight, inspectFont } from "./inspect.js";
import { forbiddenNameHits, readNames, renameFont } from "./name-table.js";
import { readSfnt, SFNT_CFF, writeSfnt } from "./sfnt.js";
import { applySpacing, type SpacingReport } from "./spacing.js";
import { toSfntBytes, woff2Encode } from "./woff2.js";

/** Versions of the font tools; kept equal to package.json by a test. */
export const FONT_TOOL_VERSIONS = { harfbuzzjs: "1.6.4", wawoff2: "2.0.1" } as const;

export type CustomizeOrigin =
  | { kind: "catalog"; id: string; commit: string; files: Array<{ filename: string; url: string }> }
  | { kind: "upload"; id: string; files: Array<{ filename: string; path: string }> };

export interface CustomizeSourceFile {
  filename: string;
  style: "normal" | "italic";
  bytes: Buffer;
}

export interface CustomizeInput {
  originalFamily: string;
  rfn: string[];
  license: OpenFontLicense;
  /** Text of the original's license file, written next to the output. */
  licenseText: string;
  licenseFileName: string;
  files: CustomizeSourceFile[];
  newFamily: string;
  operations: CustomizeOperation[];
  /** Absolute output directory; replaced. */
  destDir: string;
  /** Repo-relative form of destDir, used in fonts.json. */
  repoDir: string;
  copyrightHolder: string;
  origin: CustomizeOrigin;
  now: Date;
}

export interface CustomizeFileReport {
  source: string;
  output: string;
  bytes: number;
  freeze?: FreezeReport;
  spacing?: SpacingReport;
}

export interface CustomizeResult {
  files: FontPickFile[];
  licenseFile: string;
  changesFile: string;
  provenanceFile: string;
  reports: CustomizeFileReport[];
  warnings: string[];
}

function checkAxes(op: Extract<CustomizeOperation, { op: "instance" }>, axes: ReturnType<typeof inspectFont>["axes"], file: string): void {
  for (const [tag, setting] of Object.entries(op.axes)) {
    const axis = axes.find((a) => a.tag === tag);
    if (!axis) {
      const have = axes.map((a) => `${a.tag} ${a.min}..${a.max}`).join(", ") || "none (static font)";
      throw new Error(`${file} has no ${tag} axis. Axes: ${have}`);
    }
    const values = typeof setting === "number" ? [setting] : [setting.min, setting.max, ...(setting.default !== undefined ? [setting.default] : [])];
    const outside = values.filter((v) => v < axis.min || v > axis.max);
    if (outside.length > 0) {
      throw new Error(`${tag} ${outside.join(", ")} is outside the font's range ${axis.min}..${axis.max}`);
    }
  }
}

async function customizeFile(
  input: CustomizeInput,
  file: CustomizeSourceFile,
  ops: CustomizeOperation[],
  forbidden: string[],
  warnings: Set<string>
): Promise<{ bytes: Buffer; report: Omit<CustomizeFileReport, "output" | "bytes">; weight: string }> {
  let font = await toSfntBytes(file.bytes);
  if (readSfnt(font).flavor === SFNT_CFF) {
    throw new Error(
      `${file.filename} has CFF outlines; renaming CFF-internal names is not supported yet, so it cannot be customized`
    );
  }
  const report: Omit<CustomizeFileReport, "output" | "bytes"> = { source: file.filename };
  let pinnedWeight: number | undefined;
  for (const op of ops) {
    switch (op.op) {
      case "instance": {
        checkAxes(op, inspectFont(readSfnt(font)).axes, file.filename);
        font = await hbSubset(font, { unicodes: "all", axes: op.axes });
        const w = op.axes["wght"];
        if (typeof w === "number") pinnedWeight = w;
        break;
      }
      case "freeze": {
        const sfnt = readSfnt(font);
        report.freeze = freezeFeatures(sfnt, {
          features: op.features,
          ...(op.script ? { script: op.script } : {}),
          ...(op.language ? { language: op.language } : {}),
        });
        font = writeSfnt(sfnt);
        break;
      }
      case "subset": {
        const keep = subsetCodepoints(op);
        const have = inspectFont(readSfnt(font)).codepoints;
        const missing = [...new Set(op.text ?? "")].filter((ch) => !have.has(ch.codePointAt(0) as number));
        if (missing.length > 0) warnings.add(`The font has no glyph for ${missing.map((c) => `"${c}"`).join(", ")}; those characters will use the fallback font.`);
        font = await hbSubset(font, { unicodes: keep });
        break;
      }
      case "spacing": {
        const sfnt = readSfnt(font);
        report.spacing = applySpacing(sfnt, {
          ...(op.tracking !== undefined ? { tracking: op.tracking } : {}),
          ...(op.sidebearings ? { sidebearings: op.sidebearings } : {}),
        });
        for (const w of report.spacing.warnings) warnings.add(w);
        font = writeSfnt(sfnt);
        break;
      }
    }
  }

  const sfnt = readSfnt(font);
  renameFont(sfnt, {
    newFamily: input.newFamily,
    originalFamily: input.originalFamily,
    forbiddenWords: forbidden,
    copyrightAddition: `Modifications Copyright ${input.now.getUTCFullYear()} ${input.copyrightHolder}.`,
    versionSuffix: `${familySlug(input.newFamily)} customized ${input.now.toISOString().slice(0, 10)}`,
  });
  const out = writeSfnt(sfnt);
  const check = readSfnt(out);
  const hits = forbiddenNameHits(readNames(check), forbidden);
  if (hits.length > 0) throw new Error(`renamed font still carries original names in name IDs ${hits.map((h) => h.nameID).join(", ")}`);
  const info = inspectFont(check);
  const weight = pinnedWeight !== undefined ? String(pinnedWeight) : cssWeight(info);
  return { bytes: await woff2Encode(out), report, weight };
}

function changesMarkdown(input: CustomizeInput, ops: CustomizeOperation[], result: Omit<CustomizeResult, "changesFile" | "provenanceFile">): string {
  const origin =
    input.origin.kind === "catalog"
      ? input.origin.files.map((f) => `- ${f.url}`).join("\n")
      : input.origin.files.map((f) => `- ${f.path} (uploaded)`).join("\n");
  const rfn = input.rfn.length > 0 ? input.rfn.map((r) => `"${r}"`).join(", ") : "none declared";
  const lines = [
    `# ${input.newFamily}`,
    "",
    `${input.newFamily} is a Modified Version of ${input.originalFamily}, made on ${input.now.toISOString().slice(0, 10)}. It is distributed under the same license (${input.license}, ${path.posix.basename(result.licenseFile)}).`,
    "",
    "## Original",
    "",
    `- Family: ${input.originalFamily}`,
    `- License: ${input.license}`,
    `- Reserved Font Names: ${rfn}`,
    "- Source files:",
    origin,
    "",
    "## Changes",
    "",
    ...ops.map((op, i) => `${i + 1}. ${describeOperation(op)}`),
    `${ops.length + 1}. Renamed "${input.originalFamily}" to "${input.newFamily}" in every identifying name record (name IDs 1, 3, 4, 6, 16, 18, 21, 25 and instance names), because a Modified Version must not use the original's name or Reserved Font Names. Copyright (ID 0) gained "Modifications Copyright ${input.now.getUTCFullYear()} ${input.copyrightHolder}."; license IDs 13 and 14 are unchanged.`,
    "",
    "## Files",
    "",
    ...result.reports.map((r) => `- ${path.posix.basename(r.output)} from ${r.source} (${r.bytes} bytes)`),
    "",
    "## Tools",
    "",
    `- harfbuzzjs ${FONT_TOOL_VERSIONS.harfbuzzjs} (hb-subset: instancing, subsetting)`,
    `- wawoff2 ${FONT_TOOL_VERSIONS.wawoff2} (WOFF2)`,
    "- design-agent (feature freezing, spacing, renaming)",
    ...(result.warnings.length > 0 ? ["", "## Notes", "", ...result.warnings.map((w) => `- ${w}`)] : []),
    "",
  ];
  return lines.join("\n");
}

/**
 * Runs the operations on every file of a family in pipeline order (instance,
 * freeze, subset, spacing), renames the result, writes WOFF2 files plus the
 * license, CHANGES.md and provenance.json into destDir.
 */
export async function customizeFamily(input: CustomizeInput): Promise<CustomizeResult> {
  const ops = orderOperations(input.operations);
  const forbidden = forbiddenNameWords({ originalFamily: input.originalFamily, rfn: input.rfn });
  const warnings = new Set<string>();
  const slug = familySlug(input.newFamily);

  const outputs: Array<{ name: string; bytes: Buffer; style: "normal" | "italic"; weight: string; report: CustomizeFileReport }> = [];
  const used = new Set<string>();
  for (const file of input.files) {
    const { bytes, report, weight } = await customizeFile(input, file, ops, forbidden, warnings);
    let name = `${slug}-${file.style}`;
    if (used.has(name)) name = `${name}-${weight.replace(/\s+/g, "-")}`;
    used.add(name);
    const output = path.posix.join(input.repoDir, `${name}.woff2`);
    outputs.push({ name, bytes, style: file.style, weight, report: { ...report, output, bytes: bytes.length } });
  }

  await fsPromises.rm(input.destDir, { recursive: true, force: true });
  await fsPromises.mkdir(input.destDir, { recursive: true });
  for (const o of outputs) await fsPromises.writeFile(path.join(input.destDir, `${o.name}.woff2`), o.bytes);
  await fsPromises.writeFile(path.join(input.destDir, input.licenseFileName), input.licenseText, "utf-8");

  const base: Omit<CustomizeResult, "changesFile" | "provenanceFile"> = {
    files: outputs.map((o) => ({ path: o.report.output, style: o.style, weight: o.weight })),
    licenseFile: path.posix.join(input.repoDir, input.licenseFileName),
    reports: outputs.map((o) => o.report),
    warnings: [...warnings],
  };
  const changesFile = path.posix.join(input.repoDir, "CHANGES.md");
  const provenanceFile = path.posix.join(input.repoDir, "provenance.json");
  await fsPromises.writeFile(path.join(input.destDir, "CHANGES.md"), changesMarkdown(input, ops, base), "utf-8");
  const provenance = {
    version: 1,
    family: input.newFamily,
    original: { family: input.originalFamily, license: input.license, rfn: input.rfn, origin: input.origin },
    operations: ops,
    files: base.reports,
    tools: FONT_TOOL_VERSIONS,
    createdAt: input.now.toISOString(),
  };
  await fsPromises.writeFile(path.join(input.destDir, "provenance.json"), JSON.stringify(provenance, null, 2) + "\n", "utf-8");
  return { ...base, changesFile, provenanceFile };
}
