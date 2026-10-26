import { contrastRatio } from "@design-agent/rules";
import type { ElementSample, PageSample, ViewportName } from "./types.js";

export interface ColorRoleShare {
  role: "text" | "surface" | "accent" | "border";
  share: number;
  weight: number;
  hex?: string;
}

export interface MeasuredColor {
  hex: string;
  roles: ColorRoleShare[];
  chroma: number;
  lightness: number;
  totalWeight: number;
  roleHex?: Partial<Record<"text" | "surface" | "accent" | "border", string>>;
}

export function colorHexForRole(
  color: MeasuredColor,
  role: "text" | "surface" | "accent" | "border"
): string {
  const roleShare = color.roles.find((r) => r.role === role);
  return roleShare?.hex ?? color.roleHex?.[role] ?? color.hex;
}

export interface FontFamilyStat {
  family: string;
  share: number;
  usedFor: Array<"body" | "heading" | "ui">;
}

export interface FontSizeStat {
  px: number;
  share: number;
}

export interface FontWeightStat {
  weight: number;
  share: number;
}

export interface RadiusStat {
  value: number | "full";
  share: number;
  count: number;
  on: Array<"text" | "control" | "container" | "media" | "other">;
}

export interface SpacingStat {
  histogram: Record<number, number>;
  onGridShare: number;
  commonSteps: number[];
}

export interface ShadowStat {
  distinctCount: number;
  examples: string[];
}

export interface BorderStat {
  medianWidth: number | null;
}

export interface MeasuredStyle {
  pages: Array<{
    url: string;
    viewport: ViewportName | string;
    title: string;
  }>;
  fonts: {
    families: FontFamilyStat[];
    sizes: FontSizeStat[];
    weights: FontWeightStat[];
    bodyLineHeight: number | null;
    bodySize: {
      desktop: number | null;
      mobile: number | null;
    };
  };
  colors: MeasuredColor[];
  radii: RadiusStat[];
  spacing: SpacingStat;
  shadows: ShadowStat;
  controls: {
    medianHeight: number | null;
  };
  borders?: BorderStat;
  rootVarHints: string[];
}

export interface RGB {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface OKLab {
  L: number;
  a: number;
  b: number;
  chroma: number;
}

export function parseCssColor(input: string): RGB | null {
  if (!input) return null;
  const str = input.trim();
  if (str === "transparent") return { r: 0, g: 0, b: 0, a: 0 };

  const m = str.match(
    /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)(?:\s*[/,]\s*([\d.]+))?\s*\)$/i
  );
  if (m) {
    const r = Math.round(Number(m[1]));
    const g = Math.round(Number(m[2]));
    const b = Math.round(Number(m[3]));
    const a = m[4] !== undefined ? Number(m[4]) : 1;
    if (!isNaN(r) && !isNaN(g) && !isNaN(b) && !isNaN(a)) {
      return {
        r: Math.max(0, Math.min(255, r)),
        g: Math.max(0, Math.min(255, g)),
        b: Math.max(0, Math.min(255, b)),
        a: Math.max(0, Math.min(1, a)),
      };
    }
  }

  if (str.startsWith("#")) {
    const hex = str.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const h0 = hex[0];
      const h1 = hex[1];
      const h2 = hex[2];
      const h3 = hex[3];
      if (h0 !== undefined && h1 !== undefined && h2 !== undefined) {
        const r = parseInt(h0 + h0, 16);
        const g = parseInt(h1 + h1, 16);
        const b = parseInt(h2 + h2, 16);
        const a =
          hex.length === 4 && h3 !== undefined
            ? parseInt(h3 + h3, 16) / 255
            : 1;
        return { r, g, b, a };
      }
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
  }

  return null;
}

export function rgbToHex(rgb: RGB): string {
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

export function rgbToOklab(rgb: RGB): OKLab {
  const linearize = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };

  const rLin = linearize(rgb.r);
  const gLin = linearize(rgb.g);
  const bLin = linearize(rgb.b);

  const l = 0.4122214708 * rLin + 0.5363325363 * gLin + 0.0514459929 * bLin;
  const m = 0.2119034982 * rLin + 0.6806995451 * gLin + 0.1073969566 * bLin;
  const s = 0.0883024619 * rLin + 0.2817188376 * gLin + 0.6299787005 * bLin;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  const L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_;
  const b = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_;

  const chroma = Math.sqrt(a * a + b * b);
  return { L, a, b, chroma };
}

export function oklabDistance(c1: OKLab, c2: OKLab): number {
  const dL = c1.L - c2.L;
  const da = c1.a - c2.a;
  const db = c1.b - c2.b;
  return Math.sqrt(dL * dL + da * da + db * db);
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    const left = sorted[mid - 1] ?? 0;
    const right = sorted[mid] ?? 0;
    return (left + right) / 2;
  }
  return sorted[mid] ?? null;
}

export function measure(pages: PageSample[]): MeasuredStyle {
  const pageSummaries = pages.map((p) => ({
    url: p.url,
    viewport: p.viewport.name,
    title: p.title,
  }));

  // Gather text elements for font stats
  let totalTextLength = 0;
  const familyLengths = new Map<string, number>();
  const familyKinds = new Map<string, Set<"body" | "heading" | "ui">>();
  const sizeLengths = new Map<number, number>();
  const weightLengths = new Map<number, number>();

  const textSizesForMedian: number[] = [];

  for (const page of pages) {
    for (const el of page.elements) {
      if (el.kind === "text" && el.textLength > 0) {
        totalTextLength += el.textLength;
        for (let i = 0; i < el.textLength; i++) {
          textSizesForMedian.push(el.fontSize);
        }
      }
    }
  }

  const medianTextSize = median(textSizesForMedian) ?? 16;

  for (const page of pages) {
    for (const el of page.elements) {
      if (el.fontFamily) {
        const primaryFamily =
          el.fontFamily.split(",")[0]?.replace(/['"]/g, "").trim() ||
          el.fontFamily;
        let usageSet = familyKinds.get(primaryFamily);
        if (!usageSet) {
          usageSet = new Set();
          familyKinds.set(primaryFamily, usageSet);
        }
        if (el.kind === "control") {
          usageSet.add("ui");
        }
        if (el.kind === "text" && el.textLength > 0) {
          familyLengths.set(
            primaryFamily,
            (familyLengths.get(primaryFamily) || 0) + el.textLength
          );
          if (el.fontSize >= 1.25 * medianTextSize) {
            usageSet.add("heading");
          } else {
            usageSet.add("body");
          }
        }
      }

      if (el.kind === "text" && el.textLength > 0) {
        const roundedSize = Math.round(el.fontSize * 2) / 2;
        sizeLengths.set(
          roundedSize,
          (sizeLengths.get(roundedSize) || 0) + el.textLength
        );

        const weightNum = Number(el.fontWeight) || 400;
        weightLengths.set(
          weightNum,
          (weightLengths.get(weightNum) || 0) + el.textLength
        );
      }
    }
  }

  const families: FontFamilyStat[] = Array.from(familyLengths.entries())
    .map(([family, len]) => {
      const share = totalTextLength > 0 ? len / totalTextLength : 0;
      const kinds = familyKinds.get(family) || new Set();
      const usedFor: Array<"body" | "heading" | "ui"> = [];
      if (kinds.has("body")) usedFor.push("body");
      if (kinds.has("heading")) usedFor.push("heading");
      if (kinds.has("ui")) usedFor.push("ui");
      return { family, share, usedFor };
    })
    .sort((a, b) => b.share - a.share || a.family.localeCompare(b.family));

  const sizes: FontSizeStat[] = Array.from(sizeLengths.entries())
    .map(([px, len]) => ({
      px,
      share: totalTextLength > 0 ? len / totalTextLength : 0,
    }))
    .filter((s) => s.share >= 0.01)
    .sort((a, b) => a.px - b.px);

  const weights: FontWeightStat[] = Array.from(weightLengths.entries())
    .map(([weight, len]) => ({
      weight,
      share: totalTextLength > 0 ? len / totalTextLength : 0,
    }))
    .sort((a, b) => b.share - a.share || a.weight - b.weight);

  // Body line height: text elements of the most common text size
  let mostCommonSize: number | null = null;
  let maxLen = -1;
  for (const [sz, len] of sizeLengths.entries()) {
    if (len > maxLen) {
      maxLen = len;
      mostCommonSize = sz;
    }
  }

  const lineHeightsOfCommonSize: number[] = [];
  for (const page of pages) {
    for (const el of page.elements) {
      if (
        el.kind === "text" &&
        Math.round(el.fontSize * 2) / 2 === mostCommonSize &&
        el.lineHeight !== null &&
        el.lineHeight > 0
      ) {
        lineHeightsOfCommonSize.push(el.lineHeight / el.fontSize);
      }
    }
  }
  const bodyLineHeight = median(lineHeightsOfCommonSize);

  // Body size per viewport: desktop pages when present
  const desktopPages = pages.filter((p) =>
    String(p.viewport.name).toLowerCase().includes("desktop")
  );
  const pagesForDesktop = desktopPages.length > 0 ? desktopPages : pages;

  const desktopSizeMap = new Map<number, number>();
  for (const p of pagesForDesktop) {
    for (const el of p.elements) {
      if (el.kind === "text" && el.textLength > 0) {
        const rounded = Math.round(el.fontSize * 2) / 2;
        desktopSizeMap.set(
          rounded,
          (desktopSizeMap.get(rounded) || 0) + el.textLength
        );
      }
    }
  }

  let desktopMostCommon: number | null = null;
  let maxDesktopLen = -1;
  for (const [sz, len] of desktopSizeMap.entries()) {
    if (len > maxDesktopLen) {
      maxDesktopLen = len;
      desktopMostCommon = sz;
    }
  }

  const mobilePages = pages.filter((p) =>
    String(p.viewport.name).toLowerCase().includes("mobile")
  );
  let mobileMostCommon: number | null = null;
  if (mobilePages.length > 0) {
    const mobileSizeMap = new Map<number, number>();
    for (const p of mobilePages) {
      for (const el of p.elements) {
        if (el.kind === "text" && el.textLength > 0) {
          const rounded = Math.round(el.fontSize * 2) / 2;
          mobileSizeMap.set(
            rounded,
            (mobileSizeMap.get(rounded) || 0) + el.textLength
          );
        }
      }
    }
    let maxMobileLen = -1;
    for (const [sz, len] of mobileSizeMap.entries()) {
      if (len > maxMobileLen) {
        maxMobileLen = len;
        mobileMostCommon = sz;
      }
    }
  }

  const bodySize = {
    desktop: desktopMostCommon,
    mobile: mobileMostCommon,
  };

  // Color extraction and greedy clustering
  type ColorSample = {
    hex: string;
    rgb: RGB;
    oklab: OKLab;
    role: "text" | "surface" | "accent" | "border";
    weight: number;
  };

  const rawColorSamples: ColorSample[] = [];

  for (const page of pages) {
    for (const el of page.elements) {
      // 1. Text color: discount weight by 0.25 for hero headings (fontSize >= 1.5 * medianTextSize)
      if (el.kind === "text" && el.textLength > 0) {
        const rgb = parseCssColor(el.color);
        if (rgb && rgb.a >= 0.5) {
          const hex = rgbToHex(rgb);
          const oklab = rgbToOklab(rgb);
          let weight = el.textLength;
          if (el.fontSize >= 1.5 * medianTextSize) {
            weight = weight * 0.25;
          }
          rawColorSamples.push({
            hex,
            rgb,
            oklab,
            role: "text",
            weight,
          });
        }
      }

      // 2. Surface: weight by area only from container elements and the body or html element
      const tagLower = el.tag.toLowerCase();
      if (
        (el.kind === "container" || tagLower === "body" || tagLower === "html") &&
        el.backgroundColor
      ) {
        const rgb = parseCssColor(el.backgroundColor);
        if (rgb && rgb.a >= 0.5) {
          const hex = rgbToHex(rgb);
          const oklab = rgbToOklab(rgb);
          const area = Math.max(1, el.width * el.height);
          rawColorSamples.push({
            hex,
            rgb,
            oklab,
            role: "surface",
            weight: area,
          });
        }
      }

      // 3. Accent: backgrounds of controls and text colors of links whose OKLCH chroma > 0.07
      if (el.kind === "control" && el.backgroundColor) {
        const rgb = parseCssColor(el.backgroundColor);
        if (rgb && rgb.a >= 0.5) {
          const oklab = rgbToOklab(rgb);
          if (oklab.chroma > 0.07) {
            const hex = rgbToHex(rgb);
            rawColorSamples.push({
              hex,
              rgb,
              oklab,
              role: "accent",
              weight: Math.max(1, el.width * el.height),
            });
          }
        }
      }

      const isLink =
        el.tag.toLowerCase() === "a" ||
        el.role === "link" ||
        (el.kind === "text" && el.tag.toLowerCase() === "a");
      if (isLink && el.color) {
        const rgb = parseCssColor(el.color);
        if (rgb && rgb.a >= 0.5) {
          const oklab = rgbToOklab(rgb);
          if (oklab.chroma > 0.07) {
            const hex = rgbToHex(rgb);
            rawColorSamples.push({
              hex,
              rgb,
              oklab,
              role: "accent",
              weight: Math.max(1, el.textLength),
            });
          }
        }
      }

      // 4. Border: borderColor where borderWidth > 0
      if (el.borderWidth > 0 && el.borderColor) {
        const rgb = parseCssColor(el.borderColor);
        if (rgb && rgb.a >= 0.5) {
          const hex = rgbToHex(rgb);
          const oklab = rgbToOklab(rgb);
          rawColorSamples.push({
            hex,
            rgb,
            oklab,
            role: "border",
            weight: (el.width + el.height) * 2 * el.borderWidth,
          });
        }
      }
    }
  }

  // Aggregate raw samples by exact hex first
  type AggregatedColor = {
    hex: string;
    rgb: RGB;
    oklab: OKLab;
    roleWeights: Record<"text" | "surface" | "accent" | "border", number>;
    totalWeight: number;
  };

  const aggMap = new Map<string, AggregatedColor>();
  for (const s of rawColorSamples) {
    let entry = aggMap.get(s.hex);
    if (!entry) {
      entry = {
        hex: s.hex,
        rgb: s.rgb,
        oklab: s.oklab,
        roleWeights: { text: 0, surface: 0, accent: 0, border: 0 },
        totalWeight: 0,
      };
      aggMap.set(s.hex, entry);
    }
    entry.roleWeights[s.role] += s.weight;
    entry.totalWeight += s.weight;
  }

  const sortedAgg = Array.from(aggMap.values()).sort(
    (a, b) => b.totalWeight - a.totalWeight || a.hex.localeCompare(b.hex)
  );

  // Greedy clustering by OKLab euclidean distance under 0.035
  interface Cluster {
    rep: AggregatedColor;
    members: AggregatedColor[];
    roleWeights: Record<"text" | "surface" | "accent" | "border", number>;
    totalWeight: number;
  }

  const clusters: Cluster[] = [];

  for (const item of sortedAgg) {
    let matchedCluster: Cluster | null = null;
    let minDistance = 0.035;

    for (const cluster of clusters) {
      const dist = oklabDistance(item.oklab, cluster.rep.oklab);
      if (dist < minDistance) {
        minDistance = dist;
        matchedCluster = cluster;
      }
    }

    if (matchedCluster) {
      matchedCluster.members.push(item);
      matchedCluster.roleWeights.text += item.roleWeights.text;
      matchedCluster.roleWeights.surface += item.roleWeights.surface;
      matchedCluster.roleWeights.accent += item.roleWeights.accent;
      matchedCluster.roleWeights.border += item.roleWeights.border;
      matchedCluster.totalWeight += item.totalWeight;
      // Rep is the most weighted member
      if (item.totalWeight > matchedCluster.rep.totalWeight) {
        matchedCluster.rep = item;
      }
    } else {
      clusters.push({
        rep: item,
        members: [item],
        roleWeights: { ...item.roleWeights },
        totalWeight: item.totalWeight,
      });
    }
  }

  function getTopMemberForRole(
    cluster: Cluster,
    role: "text" | "surface" | "accent" | "border"
  ): AggregatedColor {
    let topMember = cluster.rep;
    let maxWeight = -1;
    for (const m of cluster.members) {
      const w = m.roleWeights[role];
      if (w > maxWeight) {
        maxWeight = w;
        topMember = m;
      }
    }
    return topMember;
  }

  // Total role weights across all clusters
  const totalRoleWeights: Record<
    "text" | "surface" | "accent" | "border",
    number
  > = {
    text: 0,
    surface: 0,
    accent: 0,
    border: 0,
  };
  for (const cluster of clusters) {
    totalRoleWeights.text += cluster.roleWeights.text;
    totalRoleWeights.surface += cluster.roleWeights.surface;
    totalRoleWeights.accent += cluster.roleWeights.accent;
    totalRoleWeights.border += cluster.roleWeights.border;
  }

  // Calculate roles and shares
  const measuredColors: MeasuredColor[] = clusters
    .map((cluster) => {
      const roles: ColorRoleShare[] = [];
      const roleHex: Partial<
        Record<"text" | "surface" | "accent" | "border", string>
      > = {};
      const rolesList: Array<"text" | "surface" | "accent" | "border"> = [
        "text",
        "surface",
        "accent",
        "border",
      ];
      for (const r of rolesList) {
        const rw = cluster.roleWeights[r];
        if (rw > 0 && cluster.totalWeight > 0) {
          const topMember = getTopMemberForRole(cluster, r);
          roleHex[r] = topMember.hex;
          const totalRoleWeight = totalRoleWeights[r] ?? 0;
          const share = totalRoleWeight > 0 ? rw / totalRoleWeight : 0;
          roles.push({
            role: r,
            share,
            weight: rw,
            hex: topMember.hex,
          });
        }
      }
      roles.sort((a, b) => b.share - a.share || a.role.localeCompare(b.role));

      return {
        hex: cluster.rep.hex,
        roles,
        roleHex,
        chroma: cluster.rep.oklab.chroma,
        lightness: cluster.rep.oklab.L,
        totalWeight: cluster.totalWeight,
      };
    })
    .sort((a, b) => b.totalWeight - a.totalWeight || a.hex.localeCompare(b.hex));

  // Radii
  type RadiusEntry = {
    value: number | "full";
    kind: "text" | "control" | "container" | "media" | "other";
  };
  const radiusEntries: RadiusEntry[] = [];

  for (const page of pages) {
    for (const el of page.elements) {
      const br = el.borderRadius;
      const maxR = Math.max(...br);
      if (maxR > 0) {
        // Value = most common of its 4 corners
        const cornerCounts = new Map<number, number>();
        for (const c of br) {
          cornerCounts.set(c, (cornerCounts.get(c) || 0) + 1);
        }
        let commonVal = br[0] ?? 0;
        let countMax = -1;
        for (const [val, count] of cornerCounts.entries()) {
          if (count > countMax) {
            countMax = count;
            commonVal = val;
          }
        }

        const isPill =
          commonVal >= Math.min(el.width, el.height) / 2 - 1 &&
          Math.min(el.width, el.height) > 0;

        radiusEntries.push({
          value: isPill ? "full" : commonVal,
          kind: el.kind,
        });
      }
    }
  }

  const radiusGroupMap = new Map<
    number | "full",
    {
      count: number;
      kinds: Set<"text" | "control" | "container" | "media" | "other">;
    }
  >();
  for (const re of radiusEntries) {
    let group = radiusGroupMap.get(re.value);
    if (!group) {
      group = { count: 0, kinds: new Set() };
      radiusGroupMap.set(re.value, group);
    }
    group.count += 1;
    group.kinds.add(re.kind);
  }

  const totalRadiusCount = radiusEntries.length;
  const radii: RadiusStat[] = Array.from(radiusGroupMap.entries())
    .map(([val, info]) => ({
      value: val,
      count: info.count,
      share: totalRadiusCount > 0 ? info.count / totalRadiusCount : 0,
      on: Array.from(info.kinds).sort(),
    }))
    .sort(
      (a, b) => b.count - a.count || String(a.value).localeCompare(String(b.value))
    );

  // Spacing
  const spacingValues: number[] = [];
  for (const page of pages) {
    for (const el of page.elements) {
      if (el.kind === "control" || el.kind === "container") {
        for (const p of el.padding) {
          if (p > 0) spacingValues.push(Math.round(p));
        }
        if (el.gap !== null && el.gap > 0) {
          spacingValues.push(Math.round(el.gap));
        }
      }
    }
  }

  const spacingHistogram: Record<number, number> = {};
  let onGridCount = 0;
  for (const val of spacingValues) {
    spacingHistogram[val] = (spacingHistogram[val] || 0) + 1;
    if (val % 4 === 0) onGridCount++;
  }

  const onGridShare =
    spacingValues.length > 0 ? onGridCount / spacingValues.length : 0;

  const commonSteps = Object.entries(spacingHistogram)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    .slice(0, 6)
    .map(([val]) => Number(val))
    .sort((a, b) => a - b);

  const spacing: SpacingStat = {
    histogram: spacingHistogram,
    onGridShare,
    commonSteps,
  };

  // Shadows
  const shadowCounts = new Map<string, number>();
  for (const page of pages) {
    for (const el of page.elements) {
      if (el.boxShadow && el.boxShadow !== "none") {
        const normalized = el.boxShadow.trim();
        shadowCounts.set(normalized, (shadowCounts.get(normalized) || 0) + 1);
      }
    }
  }

  const sortedShadows = Array.from(shadowCounts.entries()).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
  );
  const shadows: ShadowStat = {
    distinctCount: sortedShadows.length,
    examples: sortedShadows.slice(0, 3).map(([s]) => s),
  };

  // Controls medianHeight
  const controlHeights: number[] = [];
  for (const page of pages) {
    for (const el of page.elements) {
      if (el.kind === "control") {
        const hasBg =
          el.backgroundColor &&
          el.backgroundColor !== "transparent" &&
          el.backgroundColor !== "rgba(0, 0, 0, 0)";
        const hasBorder = el.borderWidth > 0;
        if ((hasBg || hasBorder) && el.height > 0) {
          controlHeights.push(el.height);
        }
      }
    }
  }
  const medianHeight = median(controlHeights);

  // Borders medianWidth
  const borderWidths: number[] = [];
  for (const page of pages) {
    for (const el of page.elements) {
      if (el.borderWidth > 0 && el.borderColor) {
        borderWidths.push(el.borderWidth);
      }
    }
  }
  const medianBorderWidth = median(borderWidths);

  // rootVarHints: names from rootVars containing radius, space, spacing, color, font, shadow (max 30)
  const varNames = new Set<string>();
  const keywords = ["radius", "space", "spacing", "color", "font", "shadow"];
  for (const page of pages) {
    for (const key of Object.keys(page.rootVars)) {
      const lower = key.toLowerCase();
      if (keywords.some((k) => lower.includes(k))) {
        varNames.add(key);
      }
    }
  }
  const rootVarHints = Array.from(varNames).sort().slice(0, 30);

  return {
    pages: pageSummaries,
    fonts: {
      families,
      sizes,
      weights,
      bodyLineHeight,
      bodySize,
    },
    colors: measuredColors,
    radii,
    spacing,
    shadows,
    controls: {
      medianHeight,
    },
    borders: {
      medianWidth: medianBorderWidth,
    },
    rootVarHints,
  };
}

export function traitsFrom(measured: MeasuredStyle): string[] {
  const sentences: string[] = [];

  // 1. Type
  if (measured.fonts.families.length > 0) {
    const top = measured.fonts.families[0];
    if (top) {
      const pct = Math.round(top.share * 100);
      const roles: string[] = [];
      if (top.usedFor.includes("body")) roles.push("body");
      if (top.usedFor.includes("ui")) roles.push("UI");
      const roleStr = roles.length > 0 ? roles.join(" and ") : "text";

      const headingFam = measured.fonts.families.find(
        (f) => f.family !== top.family && f.usedFor.includes("heading")
      );
      if (headingFam) {
        sentences.push(
          `Type: ${top.family} for ${roleStr} (${pct}% of text); headings in ${headingFam.family}.`
        );
      } else {
        sentences.push(`Type: ${top.family} for ${roleStr} (${pct}% of text).`);
      }
    }
  }

  // 2. Sizes
  if (measured.fonts.sizes.length > 0) {
    const sizeList = measured.fonts.sizes.map((s) => `${s.px}px`).join(", ");
    const dSize = measured.fonts.bodySize.desktop;
    const mSize = measured.fonts.bodySize.mobile;
    if (dSize !== null && mSize !== null) {
      sentences.push(
        `Sizes: ${sizeList}; body ${Math.round(dSize)}px desktop, ${Math.round(mSize)}px mobile.`
      );
    } else if (dSize !== null) {
      sentences.push(`Sizes: ${sizeList}; body ${Math.round(dSize)}px desktop.`);
    } else {
      sentences.push(`Sizes: ${sizeList}.`);
    }
  }

  // 3. Color: choose surface first, then text cluster with contrast >= 3 against that surface
  // Report the member hex with the highest weight for that role
  const surfaceWeight = (c: MeasuredColor) =>
    c.roles.find((r) => r.role === "surface")?.weight ?? 0;
  const surfaceCandidates = measured.colors
    .filter((c) => c.roles.some((r) => r.role === "surface"))
    .sort(
      (a, b) =>
        surfaceWeight(b) - surfaceWeight(a) || a.hex.localeCompare(b.hex)
    );
  const surfaceCol = surfaceCandidates[0];
  const surfaceHex = surfaceCol
    ? colorHexForRole(surfaceCol, "surface")
    : null;

  const textWeight = (c: MeasuredColor) =>
    c.roles.find((r) => r.role === "text")?.weight ?? 0;
  const textCandidates = measured.colors
    .filter((c) => c.roles.some((r) => r.role === "text"))
    .filter((c) => {
      if (!surfaceHex) return true;
      const tHex = colorHexForRole(c, "text");
      const cr = contrastRatio(tHex, surfaceHex);
      return cr !== null && cr >= 3.0;
    })
    .sort(
      (a, b) => textWeight(b) - textWeight(a) || a.hex.localeCompare(b.hex)
    );
  const textCol = textCandidates[0];
  const textHex = textCol ? colorHexForRole(textCol, "text") : null;

  const accentWeight = (c: MeasuredColor) =>
    c.roles.find((r) => r.role === "accent")?.weight ?? 0;
  const accentCandidates = measured.colors
    .filter((c) => c.roles.some((r) => r.role === "accent"))
    .sort(
      (a, b) =>
        accentWeight(b) - accentWeight(a) || a.hex.localeCompare(b.hex)
    );
  const accentCol = accentCandidates[0];
  const accentHex = accentCol ? colorHexForRole(accentCol, "accent") : null;

  if (textHex && surfaceHex) {
    if (accentHex) {
      sentences.push(
        `Color: neutral text ${textHex} on ${surfaceHex}; one accent ${accentHex} on buttons and links.`
      );
    } else {
      sentences.push(`Color: text ${textHex} on ${surfaceHex}.`);
    }
  } else if (accentHex) {
    sentences.push(`Color: one accent ${accentHex} on buttons and links.`);
  }

  // 4. Borders: when describing borders mention dividers, e.g. Borders: 1px dividers #202122; control borders #3e3e44 (4.1:1). Only include what the data supports.
  const borderCandidates = measured.colors
    .filter((c) => c.roles.some((r) => r.role === "border"))
    .sort(
      (a, b) =>
        (b.roles.find((r) => r.role === "border")?.weight ?? 0) -
          (a.roles.find((r) => r.role === "border")?.weight ?? 0) ||
        a.hex.localeCompare(b.hex)
    );

  if (borderCandidates.length > 0 && surfaceHex) {
    const baseSurfaceRgb = parseCssColor(surfaceHex);
    const baseSurfaceOklab = baseSurfaceRgb ? rgbToOklab(baseSurfaceRgb) : null;

    let dividerHex: string | null = null;
    if (baseSurfaceOklab) {
      for (const bCol of borderCandidates) {
        const bHex = colorHexForRole(bCol, "border");
        const bRgb = parseCssColor(bHex);
        if (bRgb) {
          const bOklab = rgbToOklab(bRgb);
          if (oklabDistance(baseSurfaceOklab, bOklab) >= 0.03) {
            dividerHex = bHex;
            break;
          }
        }
      }
    }

    let controlBorderHex: string | null = null;
    for (const bCol of borderCandidates) {
      const bHex = colorHexForRole(bCol, "border");
      const cr = contrastRatio(bHex, surfaceHex);
      if (cr !== null && cr >= 3.0) {
        const bRgb = parseCssColor(bHex);
        const bOklab = bRgb ? rgbToOklab(bRgb) : null;
        const chroma = bOklab?.chroma ?? bCol.chroma;
        if (chroma <= 0.04) {
          controlBorderHex = bHex;
          break;
        }
      }
    }

    const mWidth = measured.borders?.medianWidth;
    const widthVal =
      mWidth !== null && mWidth !== undefined && mWidth > 0
        ? Math.round(mWidth)
        : 1;
    const widthStr = `${widthVal}px `;

    if (dividerHex && controlBorderHex && dividerHex === controlBorderHex) {
      const cr = contrastRatio(controlBorderHex, surfaceHex);
      const crStr = cr !== null ? ` (${cr.toFixed(1)}:1)` : "";
      sentences.push(
        `Borders: ${widthStr}dividers and control borders ${controlBorderHex}${crStr}.`
      );
    } else {
      const parts: string[] = [];
      if (dividerHex) {
        parts.push(`${widthStr}dividers ${dividerHex}`);
      }
      if (controlBorderHex) {
        const cr = contrastRatio(controlBorderHex, surfaceHex);
        const crStr = cr !== null ? ` (${cr.toFixed(1)}:1)` : "";
        parts.push(`control borders ${controlBorderHex}${crStr}`);
      }
      if (parts.length > 0) {
        sentences.push(`Borders: ${parts.join("; ")}.`);
      }
    }
  }

  // 5. Radii
  if (measured.radii.length > 0) {
    const parts: string[] = [];
    const controlRadius = measured.radii.find((r) => r.on.includes("control"));
    const containerRadius = measured.radii.find(
      (r) => r.on.includes("container") && r.value !== "full"
    );
    const hasPill = measured.radii.some((r) => r.value === "full");

    if (controlRadius && controlRadius.value !== "full") {
      parts.push(`${controlRadius.value}px on controls`);
    }
    if (
      containerRadius &&
      containerRadius.value !== (controlRadius ? controlRadius.value : null)
    ) {
      parts.push(`${containerRadius.value}px on containers`);
    }
    if (hasPill) {
      parts.push("pill tags");
    }

    if (parts.length > 0) {
      sentences.push(`Radii: ${parts.join(", ")}.`);
    } else {
      const topR = measured.radii[0];
      if (topR) {
        sentences.push(
          `Radii: ${topR.value === "full" ? "pill tags" : `${topR.value}px on elements`}.`
        );
      }
    }
  }

  // 5. Spacing
  if (measured.spacing.commonSteps.length > 0) {
    const gridPct = Math.round(measured.spacing.onGridShare * 100);
    const stepsStr = measured.spacing.commonSteps.map((s) => `${s}px`).join(", ");
    sentences.push(`Spacing: ${gridPct}% on a 4px grid; common steps ${stepsStr}.`);
  }

  // 6. Density
  if (measured.controls.medianHeight !== null) {
    sentences.push(
      `Density: controls ${Math.round(measured.controls.medianHeight)}px tall.`
    );
  }

  // 7. Depth
  if (measured.shadows.distinctCount > 0) {
    sentences.push(
      `Depth: ${measured.shadows.distinctCount} shadow style${measured.shadows.distinctCount === 1 ? "" : "s"}.`
    );
  }

  // 8. Variables
  if (measured.rootVarHints.length > 0) {
    const categories = new Set<string>();
    for (const h of measured.rootVarHints) {
      if (h.includes("radius")) categories.add("--radius-*");
      if (h.includes("color")) categories.add("--color-*");
      if (h.includes("space") || h.includes("spacing"))
        categories.add("--spacing-*");
      if (h.includes("font")) categories.add("--font-*");
      if (h.includes("shadow")) categories.add("--shadow-*");
    }
    const catList = Array.from(categories).sort().join(", ");
    if (catList.length > 0) {
      sentences.push(`Variables: site defines ${catList} custom properties.`);
    }
  }

  // Enforce 4 to 8 sentences, and filter any banned words just in case
  const banned = [
    "clean",
    "modern",
    "sleek",
    "minimal",
    "bold",
    "elegant",
    "beautiful",
    "stunning",
  ];
  const cleaned = sentences.filter(
    (s) => !banned.some((word) => new RegExp(`\\b${word}\\b`, "i").test(s))
  );

  return cleaned.slice(0, 8);
}
