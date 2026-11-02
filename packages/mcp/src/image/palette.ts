import { contrastRatio } from "@design-agent/rules";
import type { RGB } from "../capture/analyze.js";
import { oklabDistance, rgbToOklab } from "../capture/analyze.js";
import type { DecodedImage } from "./png.js";

export interface PaletteColor {
  hex: string;
  share: number;
}

export function extractPalette(
  image: DecodedImage,
  maxColors = 8
): PaletteColor[] {
  const totalPixels = image.width * image.height;
  if (totalPixels === 0) {
    return [];
  }

  const maxSamples = 40000;
  const stride = totalPixels > maxSamples ? Math.ceil(totalPixels / maxSamples) : 1;

  let countedPixels = 0;
  interface Bucket {
    key: number;
    count: number;
    sumR: number;
    sumG: number;
    sumB: number;
  }
  const bucketMap = new Map<number, Bucket>();

  for (let p = 0; p < totalPixels; p += stride) {
    const offset = p * 4;
    const a = image.data[offset + 3] ?? 0;
    if (a < 128) {
      continue;
    }
    const r = image.data[offset] ?? 0;
    const g = image.data[offset + 1] ?? 0;
    const b = image.data[offset + 2] ?? 0;

    countedPixels++;

    const r5 = r >> 3;
    const g5 = g >> 3;
    const b5 = b >> 3;
    const key = (r5 << 10) | (g5 << 5) | b5;

    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = { key, count: 0, sumR: 0, sumG: 0, sumB: 0 };
      bucketMap.set(key, bucket);
    }
    bucket.count++;
    bucket.sumR += r;
    bucket.sumG += g;
    bucket.sumB += b;
  }

  if (countedPixels === 0) {
    return [];
  }

  const buckets = Array.from(bucketMap.values());
  buckets.sort((a, b) => b.count - a.count || a.key - b.key);

  interface Cluster {
    count: number;
    sumR: number;
    sumG: number;
    sumB: number;
  }
  const clusters: Cluster[] = [];

  for (const bucket of buckets) {
    const bR = bucket.sumR / bucket.count;
    const bG = bucket.sumG / bucket.count;
    const bB = bucket.sumB / bucket.count;
    const bOklab = rgbToOklab({ r: bR, g: bG, b: bB, a: 1 });

    let merged = false;
    for (const cluster of clusters) {
      const cR = cluster.sumR / cluster.count;
      const cG = cluster.sumG / cluster.count;
      const cB = cluster.sumB / cluster.count;
      const cOklab = rgbToOklab({ r: cR, g: cG, b: cB, a: 1 });

      if (oklabDistance(bOklab, cOklab) < 0.05) {
        cluster.count += bucket.count;
        cluster.sumR += bucket.sumR;
        cluster.sumG += bucket.sumG;
        cluster.sumB += bucket.sumB;
        merged = true;
        break;
      }
    }

    if (!merged) {
      clusters.push({
        count: bucket.count,
        sumR: bucket.sumR,
        sumG: bucket.sumG,
        sumB: bucket.sumB,
      });
    }
  }

  const toHex = (n: number) => n.toString(16).padStart(2, "0");

  const palette: PaletteColor[] = [];
  for (const cluster of clusters) {
    const rawShare = cluster.count / countedPixels;
    if (rawShare < 0.005) {
      continue;
    }
    const share = Math.round(rawShare * 10000) / 10000;
    if (share < 0.005) {
      continue;
    }

    const meanR = Math.max(0, Math.min(255, Math.round(cluster.sumR / cluster.count)));
    const meanG = Math.max(0, Math.min(255, Math.round(cluster.sumG / cluster.count)));
    const meanB = Math.max(0, Math.min(255, Math.round(cluster.sumB / cluster.count)));
    const hex = `#${toHex(meanR)}${toHex(meanG)}${toHex(meanB)}`;

    palette.push({ hex, share });
  }

  palette.sort((a, b) => b.share - a.share || a.hex.localeCompare(b.hex));
  return palette.slice(0, maxColors);
}

export interface SuggestedColors {
  surface: string;
  text: string | null;
  accent: string | null;
  textContrast: number | null;
}

function parseHexToRgb(hex: string): RGB | null {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  if (clean.length !== 6) {
    return null;
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b)) {
    return null;
  }
  return { r, g, b, a: 1 };
}

export function suggestColors(palette: PaletteColor[]): SuggestedColors {
  if (palette.length === 0) {
    return {
      surface: "#ffffff",
      text: null,
      accent: null,
      textContrast: null,
    };
  }

  let largest = palette[0]!;
  for (let i = 1; i < palette.length; i++) {
    const item = palette[i]!;
    if (item.share > largest.share) {
      largest = item;
    }
  }
  const surface = largest.hex;

  let text: string | null = null;
  let maxTextContrast = -1;

  for (const item of palette) {
    if (item.hex === surface) {
      continue;
    }
    if (item.share < 0.01) {
      continue;
    }
    const contrast = contrastRatio(item.hex, surface);
    if (contrast !== null && contrast >= 3 && contrast > maxTextContrast) {
      maxTextContrast = contrast;
      text = item.hex;
    }
  }

  const textContrast =
    text !== null && maxTextContrast >= 3
      ? Math.round(maxTextContrast * 100) / 100
      : null;

  let accent: string | null = null;
  let maxAccentChroma = -1;

  for (const item of palette) {
    if (item.hex === surface) {
      continue;
    }
    if (text !== null && item.hex === text) {
      continue;
    }
    if (item.share < 0.005) {
      continue;
    }

    const rgb = parseHexToRgb(item.hex);
    if (!rgb) {
      continue;
    }
    const oklab = rgbToOklab(rgb);
    const chroma = Math.sqrt(oklab.a * oklab.a + oklab.b * oklab.b);
    if (chroma >= 0.08 && chroma > maxAccentChroma) {
      maxAccentChroma = chroma;
      accent = item.hex;
    }
  }

  return {
    surface,
    text,
    accent,
    textContrast,
  };
}
