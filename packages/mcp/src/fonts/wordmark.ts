import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import * as hb from "harfbuzzjs";
import {
  isOpenLicense,
  wordmarkIssues,
  wordmarkSlug,
  type FontPick,
  type FontPickFile,
  type Issue,
  type WordmarkInput,
} from "@design-agent/rules";
import type { DesignStore } from "../storage.js";
import { toSfntBytes } from "./woff2.js";

/** Units per em in the output SVG: a 100 unit em keeps coordinates short. */
const EM = 100;

export interface ShapedWordmark {
  svg: string;
  width: number;
  height: number;
  /** Characters the font has no glyph for. */
  missing: string[];
  glyphs: number;
}

function fmt(n: number): string {
  const v = Math.round(n * 100) / 100;
  return String(Object.is(v, -0) ? 0 : v);
}

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Moves and flips HarfBuzz glyph path data (font units, y up) into SVG units (y down), growing the bounds. */
function placePath(d: string, dx: number, top: number, scale: number, bounds: Bounds): string {
  let out = "";
  let isX = true;
  for (const token of d.match(/[MLQCZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []) {
    if (/^[A-Z]$/i.test(token)) {
      out += token;
      isX = true;
      continue;
    }
    const n = Number(token);
    const v = isX ? (n + dx) * scale : (top - n) * scale;
    if (isX) {
      bounds.minX = Math.min(bounds.minX, v);
      bounds.maxX = Math.max(bounds.maxX, v);
    } else {
      bounds.minY = Math.min(bounds.minY, v);
      bounds.maxY = Math.max(bounds.maxY, v);
    }
    out += `${out.length > 0 && !/[A-Z]$/i.test(out) ? " " : ""}${fmt(v)}`;
    isX = !isX;
  }
  return out;
}

/**
 * Shapes the text with HarfBuzz and returns outlined SVG paths filled with
 * currentColor. The viewBox hugs the ink; y 0 is the cap height. Tracking and
 * kerning are in thousandths of an em.
 */
export function shapeWordmark(fontBytes: Uint8Array, input: WordmarkInput): ShapedWordmark {
  const face = new hb.Face(new hb.Blob(fontBytes));
  const font = new hb.Font(face);
  const upem = face.upem;
  const axes = face.getAxisInfos();
  const variations = Object.entries(input.axes ?? {}).map(([tag, value]) => {
    const info = axes[tag];
    if (!info) throw new Error(`the font has no ${tag} axis (it has ${Object.keys(axes).join(", ") || "none"}).`);
    if (value < info.min || value > info.max) throw new Error(`${tag} ${value} is outside the font's range ${info.min} to ${info.max}.`);
    return new hb.Variation(tag, value);
  });
  if (variations.length > 0) font.setVariations(variations);

  const buffer = new hb.Buffer();
  buffer.addText(input.text);
  buffer.guessSegmentProperties();
  const features = (input.features ?? []).map((f) => hb.Feature.fromString(f)).filter((f): f is hb.Feature => f !== undefined);
  hb.shape(font, buffer, features);
  const infos = buffer.getGlyphInfos();
  const positions = buffer.getGlyphPositions();

  const chars = [...input.text];
  const missing = new Set<string>();
  const capHeight = font.getMetricPositionWithFallback(hb.MetricsTag.CAP_HEIGHT);
  const tracking = ((input.tracking ?? 0) / 1000) * upem;
  const scale = EM / upem;

  const paths: string[] = [];
  const bounds: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  let pen = 0;
  for (let i = 0; i < infos.length; i++) {
    const info = infos[i];
    const pos = positions[i];
    if (!info || !pos) continue;
    if (info.codepoint === 0) {
      const ch = chars[info.cluster] ?? input.text.slice(info.cluster, info.cluster + 1);
      if (ch.trim()) missing.add(ch);
    }
    const d = font.glyphToPath(info.codepoint);
    if (d) paths.push(placePath(d, pen + pos.xOffset, capHeight + pos.yOffset, scale, bounds));
    pen += pos.xAdvance;
    const next = infos[i + 1];
    if (next) {
      pen += tracking;
      const pair = input.text.slice(info.cluster, next.cluster);
      const nextChar = [...input.text.slice(next.cluster)][0] ?? "";
      const kern = input.kerning?.[`${[...pair].pop() ?? ""}${nextChar}`];
      if (kern !== undefined) pen += (kern / 1000) * upem;
    }
  }

  if (!Number.isFinite(bounds.minX)) throw new Error("the text has no visible glyphs.");
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${fmt(bounds.minX)} ${fmt(bounds.minY)} ${fmt(width)} ${fmt(height)}" fill="currentColor" role="img" aria-label="${input.text.replace(/"/g, "&quot;")}"><path d="${paths.join("")}"/></svg>`;
  return { svg, width, height, missing: [...missing], glyphs: infos.length };
}

/** The file of a pick closest to the requested weight, upright first. */
export function pickFileFor(files: readonly FontPickFile[], wght?: number): FontPickFile | undefined {
  const target = wght ?? 400;
  const range = (f: FontPickFile): [number, number] => {
    const parts = f.weight.split(/\s+/).map(Number);
    return [parts[0] ?? 400, parts[1] ?? parts[0] ?? 400];
  };
  const distance = (f: FontPickFile) => {
    const [lo, hi] = range(f);
    return target < lo ? lo - target : target > hi ? target - hi : 0;
  };
  const upright = files.filter((f) => f.style === "normal");
  return [...(upright.length > 0 ? upright : files)].sort((a, b) => distance(a) - distance(b))[0];
}

export type WordmarkOutcome =
  | { ok: true; summary: string; data: Record<string, unknown> }
  | { ok: false; error: string; instruction: string; issues?: unknown[] };

/** Draws the wordmark in a selected open-license font and saves it with its provenance. */
export async function createWordmark(store: DesignStore, input: WordmarkInput, now: () => Date = () => new Date()): Promise<WordmarkOutcome> {
  const fonts = await store.readFonts();
  const role = input.role ?? "heading";
  const pick: FontPick | undefined = fonts?.selection[role];
  if (!pick) return { ok: false, error: `no ${role} font is set.`, instruction: "Call fonts_set first; wordmarks are drawn in a selected font." };
  if (!isOpenLicense(pick.license.id)) {
    return {
      ok: false,
      error: `${pick.family} is licensed ${pick.license.id}; only OFL, Apache and UFL fonts may be outlined into a logo here.`,
      instruction: "Pick an open-licensed heading font, or have the user confirm the font's logo terms and draw the wordmark outside the tool.",
    };
  }
  const issues: Issue[] = wordmarkIssues(input);
  const errors = issues.filter((i) => i.severity === "error");
  if (errors.length > 0) {
    return { ok: false, error: errors.map((e) => e.message).join(" "), instruction: errors.map((e) => e.fix).join(" "), issues: errors };
  }
  const file = pickFileFor(pick.files, input.axes?.["wght"]);
  if (!file) return { ok: false, error: `${pick.family} has no font files.`, instruction: "Call fonts_set again." };

  let shaped: ShapedWordmark;
  try {
    const bytes = await toSfntBytes(await fsPromises.readFile(path.join(store.root, file.path)));
    shaped = shapeWordmark(bytes, input);
  } catch (err: unknown) {
    return { ok: false, error: `cannot draw the wordmark: ${err instanceof Error ? err.message : String(err)}`, instruction: "Fix the axes or features and call again." };
  }
  if (shaped.missing.length > 0) {
    return {
      ok: false,
      error: `${pick.family} has no glyph for ${shaped.missing.map((c) => `"${c}"`).join(", ")}.`,
      instruction: "Choose a font that covers every character of the name, or spell the name in characters the font has.",
    };
  }

  const slug = input.name ?? wordmarkSlug(input.text);
  const dir = path.join(store.designDir, "brand");
  await fsPromises.mkdir(dir, { recursive: true });
  const svgPath = path.join(dir, `wordmark-${slug}.svg`);
  const provenancePath = path.join(dir, `wordmark-${slug}.json`);
  await fsPromises.writeFile(svgPath, shaped.svg + "\n", "utf-8");
  const provenance = {
    text: input.text,
    font: { family: pick.family, id: pick.id, file: file.path, license: pick.license },
    axes: input.axes ?? {},
    tracking: input.tracking ?? 0,
    kerning: input.kerning ?? {},
    features: input.features ?? [],
    createdAt: now().toISOString(),
    note: `Outlines drawn from ${pick.family} (${pick.license.id}). Logos made from a font's outlines are artwork, not font software; keep this record with the brand files.`,
  };
  await fsPromises.writeFile(provenancePath, JSON.stringify(provenance, null, 2) + "\n", "utf-8");

  const rel = (p: string) => path.relative(store.root, p).split(path.sep).join("/");
  const warnings = issues.filter((i) => i.severity === "warning");
  return {
    ok: true,
    summary: `Drew the "${input.text}" wordmark in ${pick.family} (${fmt(shaped.width)}x${fmt(shaped.height)} at a 100 unit em)${warnings.length > 0 ? ` with ${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : ""}. Inline the returned svg; it follows currentColor.`,
    data: {
      svg: shaped.svg,
      file: rel(svgPath),
      provenance: rel(provenancePath),
      width: Number(fmt(shaped.width)),
      height: Number(fmt(shaped.height)),
      font: pick.family,
      ...(warnings.length > 0 ? { warnings: warnings.map((w) => `${w.rule}: ${w.message} ${w.fix ?? ""}`.trim()) } : {}),
    },
  };
}
