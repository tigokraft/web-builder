import { z } from "zod";
import { IconLibraryIdSchema, IconStyleSchema } from "./schema.js";

/** Uploaded sets get ids like upload-acme, so they never shadow a curated id or an Iconify prefix. */
export const ICON_UPLOAD_PREFIX = "upload-";

/** Largest accepted SVG file; an interface icon is a few KB. */
export const MAX_ICON_SVG_BYTES = 256 * 1024;

/** design/icons/sources/<id>/source.json: an uploaded set as stored in the project. */
export const IconUploadSchema = z.object({
  version: z.literal(1),
  id: IconLibraryIdSchema,
  name: z.string().min(1),
  via: z.enum(["tool", "canvas"]),
  uploadedAt: z.string(),
  /** viewBox size every icon is drawn on. */
  grid: z.number().positive(),
  license: z.object({
    /** SPDX id, or "unknown" when no license file or header was found. */
    id: z.string().min(1),
    evidence: z.array(z.string()),
    /** Copied license text, relative to the source folder. */
    file: z.string().optional(),
  }),
  styles: z.array(IconStyleSchema).min(1),
  icons: z.array(z.object({ name: z.string().min(1), styles: z.array(z.string().min(1)).min(1) })),
  /** Files that were not taken, with the reason. */
  skipped: z.array(z.object({ file: z.string(), reason: z.string() })),
});
export type IconUpload = z.infer<typeof IconUploadSchema>;

/** Lowercase kebab name from a file path: icons/ArrowDown_24.svg -> arrow-down-24. */
export function iconNameFromFile(file: string): string {
  const base = file.replace(/\\/g, "/").split("/").pop() ?? file;
  return base
    .replace(/\.svg$/i, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type PreparedSvg = { ok: true; svg: string; size: number } | { ok: false; reason: string };

/** Elements an interface icon cannot carry: code, raster images, text, external content, paint servers. */
const REFUSED: Array<[RegExp, string]> = [
  [/<script\b/i, "contains a script"],
  [/<foreignObject\b/i, "embeds HTML (foreignObject)"],
  [/<image\b/i, "embeds a raster image"],
  [/<text\b/i, "draws text, which depends on installed fonts; outline it first"],
  [/<(linearGradient|radialGradient|pattern)\b/i, "paints with a gradient or pattern, not one colour"],
  [/<(animate|animateTransform|animateMotion|set)\b/i, "is animated"],
  [/\son[a-z]+\s*=/i, "has event handler attributes"],
  [/(?:xlink:)?href\s*=\s*["'](?!#)/i, "links to an outside file"],
];

/** Presentation properties kept when a style attribute or <style> block is turned into attributes. */
const PRESENTATION = new Set([
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-dasharray",
  "stroke-dashoffset",
  "fill-rule",
  "clip-rule",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "display",
  "visibility",
]);

const NO_PAINT = new Set(["none", "currentcolor", "transparent", "inherit"]);

function declarations(css: string): Array<[string, string]> {
  return css
    .split(";")
    .map((d) => d.split(":"))
    .filter((p) => p.length === 2)
    .map(([k, v]) => [(k ?? "").trim().toLowerCase(), (v ?? "").trim()] as [string, string])
    .filter(([k, v]) => PRESENTATION.has(k) && v !== "");
}

function hasAttr(tag: string, name: string): boolean {
  return new RegExp(`\\s${name}\\s*=`).test(tag);
}

/** Adds attributes to an opening tag, keeping any it already has. */
function addAttrs(tag: string, attrs: Array<[string, string]>): string {
  const extra = attrs.filter(([k]) => !hasAttr(tag, k)).map(([k, v]) => ` ${k}="${v.replace(/"/g, "&quot;")}"`).join("");
  return extra ? tag.replace(/\s*(\/?>)$/, `${extra}$1`) : tag;
}

/** Turns simple class rules (.a{fill:#000} .b,.c{...}) into attributes; any other selector is refused. */
function inlineStyleBlocks(svg: string): string | { reason: string } {
  const rules = new Map<string, Array<[string, string]>>();
  for (const block of svg.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = (block[1] ?? "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const rule of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const selectors = (rule[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (!selectors.every((s) => /^\.[\w-]+$/.test(s))) {
        return { reason: `uses a <style> rule other than plain classes (${(rule[1] ?? "").trim()}); export with presentation attributes` };
      }
      for (const s of selectors) rules.set(s.slice(1), [...(rules.get(s.slice(1)) ?? []), ...declarations(rule[2] ?? "")]);
    }
  }
  let out = svg.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");
  if (rules.size === 0) return out;
  out = out.replace(/<[a-zA-Z][^>]*\sclass\s*=\s*["']([^"']*)["'][^>]*>/g, (tag, classes: string) => {
    const decls = classes.split(/\s+/).flatMap((c) => rules.get(c) ?? []);
    return addAttrs(tag, decls.reverse());
  });
  return out;
}

function normalColour(value: string): string {
  const v = value.trim().toLowerCase();
  const short = v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  if (v === "black") return "#000000";
  if (v === "white") return "#ffffff";
  return v.replace(/\s+/g, "");
}

function parseLength(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const m = value.trim().match(/^([\d.]+)(px)?$/);
  return m ? Number(m[1]) : undefined;
}

/**
 * Cleans an uploaded SVG into a single-colour interface icon: editor metadata,
 * comments, classes and style blocks go; style declarations become attributes;
 * the one colour it draws in becomes currentColor. The viewBox is kept.
 * Refuses files that draw in more than one colour, are not square, or carry
 * scripts, images, text, gradients or outside links.
 */
export function prepareUploadedSvg(text: string): PreparedSvg {
  if (new TextEncoder().encode(text).length > MAX_ICON_SVG_BYTES) return { ok: false, reason: "is larger than 256 KB" };
  let s = text
    .replace(/^﻿/, "")
    .replace(/<\?xml[\s\S]*?\?>/g, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(metadata|title|desc)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(sodipodi|inkscape):[\w-]+\b[^>]*\/>/g, "")
    .replace(/<(sodipodi|inkscape):([\w-]+)\b[\s\S]*?<\/\1:\2>/g, "")
    .trim();
  for (const [re, reason] of REFUSED) if (re.test(s)) return { ok: false, reason };
  const inlined = inlineStyleBlocks(s);
  if (typeof inlined !== "string") return { ok: false, reason: inlined.reason };
  s = inlined;

  const open = s.match(/<svg\b[^>]*>/i);
  const close = s.lastIndexOf("</svg>");
  if (!open || close < 0) return { ok: false, reason: "is not an SVG document" };

  // style="" to attributes, then drop attributes that carry no drawing.
  s = s.replace(/<[a-zA-Z][^>]*\sstyle\s*=\s*["']([^"']*)["'][^>]*>/g, (tag, css: string) =>
    addAttrs(tag.replace(/\sstyle\s*=\s*["'][^"']*["']/, ""), declarations(css))
  );
  s = s.replace(/\s(?:class|data-[\w-]+|(?:sodipodi|inkscape|xmlns:[\w-]+|xml):[\w-]*|xmlns:[\w-]+)\s*=\s*("[^"]*"|'[^']*')/g, "");

  const root = s.match(/<svg\b[^>]*>/i)?.[0] ?? "";
  const attr = (name: string): string | undefined => root.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`))?.[1];
  let box = attr("viewBox")?.trim().split(/[\s,]+/).map(Number);
  if (!box || box.length !== 4 || box.some((n) => !Number.isFinite(n))) {
    const w = parseLength(attr("width"));
    const h = parseLength(attr("height"));
    if (w === undefined || h === undefined) return { ok: false, reason: "has no viewBox and no numeric width and height" };
    box = [0, 0, w, h];
  }
  const [x, y, w, h] = box as [number, number, number, number];
  if (w <= 0 || h <= 0) return { ok: false, reason: "has an empty viewBox" };
  if (Math.abs(w - h) > Math.max(w, h) * 0.005) return { ok: false, reason: `is not square (viewBox ${w} by ${h})` };

  const start = s.indexOf(root) + root.length;
  let inner = s.slice(start, s.lastIndexOf("</svg>")).trim();
  if (!/<(path|circle|ellipse|rect|line|polyline|polygon)\b/i.test(inner)) return { ok: false, reason: "draws no shapes" };

  // Colours outside masks; masks paint luminance and keep theirs.
  const colours = new Set<string>();
  const parts = inner.split(/(<mask\b[\s\S]*?<\/mask>)/gi);
  const paint = /\s(fill|stroke|color)\s*=\s*["']([^"']*)["']/g;
  for (const part of [root, ...parts.filter((p) => !/^<mask\b/i.test(p))]) {
    for (const m of part.matchAll(paint)) {
      const v = normalColour(m[2] ?? "");
      if (!NO_PAINT.has(v) && !v.startsWith("url(")) colours.add(v);
    }
  }
  if (colours.size > 1) return { ok: false, reason: `draws in ${colours.size} colours (${[...colours].join(", ")}); an interface icon uses one` };
  const recolour = (markup: string): string =>
    markup.replace(paint, (all, name: string, value: string) => {
      const v = normalColour(value);
      return NO_PAINT.has(v) || v.startsWith("url(") ? all : ` ${name}="currentColor"`;
    });
  inner = parts.map((p) => (/^<mask\b/i.test(p) ? p : recolour(p))).join("").replace(/>\s+</g, "><").replace(/\s+/g, " ").trim();

  const keep: string[] = [];
  for (const name of ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "fill-rule", "clip-rule"]) {
    const v = attr(name);
    if (v === undefined) continue;
    const c = normalColour(v);
    keep.push(` ${name}="${(name === "fill" || name === "stroke") && !NO_PAINT.has(c) && !c.startsWith("url(") ? "currentColor" : v}"`);
  }
  // Without a root fill SVG paints black; currentColor keeps that meaning in any theme.
  if (attr("fill") === undefined) keep.unshift(' fill="currentColor"');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}"${keep.join("")}>${inner}</svg>`;
  return { ok: true, svg, size: w };
}

export interface DetectedIconLicense {
  /** SPDX id, or "unknown". */
  id: string;
  evidence: string[];
  /** Path of the license file it came from. */
  file?: string;
}

const LICENSE_FILE = /^(licen[cs]e|copying|unlicense)([.-][\w.-]*)?$/i;

/** True for LICENSE, LICENSE.md, LICENCE-MIT, COPYING and the like. */
export function isLicenseFile(file: string): boolean {
  return LICENSE_FILE.test(file.replace(/\\/g, "/").split("/").pop() ?? "");
}

/** The SPDX id a license text states, if it is one the policy knows. */
export function spdxFromText(text: string): string | undefined {
  const tagged = text.match(/SPDX-License-Identifier:\s*([A-Za-z0-9.+-]+)/)?.[1];
  if (tagged) return tagged;
  const cc = text.match(/creativecommons\.org\/licenses\/(by(?:-nc)?(?:-sa|-nd)?)\/(\d\.\d)/i);
  if (cc) return `CC-${(cc[1] ?? "").toUpperCase()}-${cc[2]}`;
  if (/creativecommons\.org\/publicdomain\/zero|\bCC0\b/i.test(text)) return "CC0-1.0";
  const ccTitle = text.match(/Attribution(-NonCommercial)?(-ShareAlike|-NoDerivatives|-NoDerivs)?\s+(\d\.\d)/);
  if (ccTitle) return `CC-BY${ccTitle[1] ? "-NC" : ""}${ccTitle[2] ? (/Share/.test(ccTitle[2]) ? "-SA" : "-ND") : ""}-${ccTitle[3]}`;
  if (/Permission is hereby granted, free of charge/i.test(text)) return "MIT";
  if (/Permission to use, copy, modify, and\/or distribute this software for any\s+purpose with or without fee/i.test(text)) return "ISC";
  if (/Apache License,?\s+Version 2\.0/i.test(text)) return "Apache-2.0";
  if (/This is free and unencumbered software released into the public domain/i.test(text)) return "Unlicense";
  if (/Redistribution and use in source and binary forms/i.test(text)) return /Neither the name/i.test(text) ? "BSD-3-Clause" : "BSD-2-Clause";
  if (/SIL Open Font Licen[cs]e/i.test(text)) return "OFL-1.1";
  const gpl = text.match(/GNU (LESSER |AFFERO )?GENERAL PUBLIC LICENSE\s+Version (\d)/i);
  if (gpl) return `${gpl[1] ? (/LESSER/i.test(gpl[1]) ? "L" : "A") : ""}GPL-${gpl[2]}.0`;
  return undefined;
}

/**
 * Reads the license of an uploaded set: license files nearest the root first,
 * then an SPDX header in package.json or the SVG files. None found is "unknown",
 * which the license policy sends to the user for approval.
 */
export function detectIconLicense(files: Array<{ path: string; text: string }>): DetectedIconLicense {
  const depth = (p: string) => p.split("/").length;
  const licenseFiles = files.filter((f) => isLicenseFile(f.path)).sort((a, b) => depth(a.path) - depth(b.path) || a.path.localeCompare(b.path));
  for (const f of licenseFiles) {
    const id = spdxFromText(f.text);
    if (id) return { id, evidence: [`${f.path}`], file: f.path };
  }
  const pkg = files.find((f) => f.path.replace(/\\/g, "/").split("/").pop() === "package.json");
  if (pkg) {
    try {
      const license = (JSON.parse(pkg.text) as { license?: unknown }).license;
      if (typeof license === "string" && /^[A-Za-z0-9.+-]+$/.test(license)) return { id: license, evidence: [`${pkg.path} "license"`] };
    } catch {
      // not JSON
    }
  }
  const headers = new Set<string>();
  for (const f of files) {
    if (!/\.svg$/i.test(f.path)) continue;
    const id = f.text.match(/SPDX-License-Identifier:\s*([A-Za-z0-9.+-]+)/)?.[1];
    if (id) headers.add(id);
  }
  if (headers.size === 1) return { id: [...headers][0] as string, evidence: ["SPDX-License-Identifier in the SVG files"] };
  const unread = licenseFiles[0];
  return {
    id: "unknown",
    evidence: unread
      ? [`${unread.path} names no license the policy knows`]
      : headers.size > 1
        ? [`the SVG files state different licenses (${[...headers].join(", ")})`]
        : ["no license file or SPDX header"],
    ...(unread ? { file: unread.path } : {}),
  };
}
