import {
  validateTokens,
  contrastRatio,
  toOklchCss,
  strictest,
  type TokensFile,
  type Platform,
  type ValidationResult,
} from "@design-agent/rules";
import {
  type MeasuredStyle,
  type MeasuredColor,
  colorHexForRole,
  parseCssColor,
  rgbToOklab,
  oklabDistance,
} from "./analyze.js";

function getWeightName(weight: number): string {
  if (weight <= 350) return "light";
  if (weight <= 450) return "regular";
  if (weight <= 550) return "medium";
  if (weight <= 650) return "semibold";
  if (weight <= 750) return "bold";
  return "extrabold";
}

export function suggestTokens(
  measured: MeasuredStyle,
  platforms: Platform[] = ["web"]
): {
  tokens: TokensFile;
  validation: ValidationResult;
} {
  const sourceUrl = measured.pages[0]?.url || "unknown";
  const desc = `captured from ${sourceUrl}`;

  // 1. Choose surface first (most area-weighted opaque surface)
  const surfaceWeight = (c: MeasuredColor) =>
    c.roles.find((r) => r.role === "surface")?.weight ?? 0;
  const surfaceCandidates = measured.colors
    .filter((c) => c.roles.some((r) => r.role === "surface"))
    .sort(
      (a, b) =>
        surfaceWeight(b) - surfaceWeight(a) || a.hex.localeCompare(b.hex)
    );

  const baseSurfaceHex = surfaceCandidates[0]
    ? colorHexForRole(surfaceCandidates[0], "surface")
    : "#ffffff";

  // Raised surface: second surface if within OKLab distance 0.08 of base
  let raisedSurfaceHex: string | null = null;
  if (surfaceCandidates.length > 1 && surfaceCandidates[1]) {
    const secondSurfaceHex = colorHexForRole(
      surfaceCandidates[1],
      "surface"
    );
    const baseRgb = parseCssColor(baseSurfaceHex);
    const secondRgb = parseCssColor(secondSurfaceHex);
    if (baseRgb && secondRgb) {
      const baseOklab = rgbToOklab(baseRgb);
      const secondOklab = rgbToOklab(secondRgb);
      if (oklabDistance(baseOklab, secondOklab) <= 0.08) {
        raisedSurfaceHex = secondSurfaceHex;
      }
    }
  }

  // 2. Text colors: highest-contrast cluster among text clusters with weight >= 25% of top weight and contrast >= 3 against surface
  const textWeight = (c: MeasuredColor) =>
    c.roles.find((r) => r.role === "text")?.weight ?? 0;
  const textContrast = (c: MeasuredColor) =>
    contrastRatio(colorHexForRole(c, "text"), baseSurfaceHex) ?? 0;
  const validTextCandidates = measured.colors
    .filter((c) => c.roles.some((r) => r.role === "text"))
    .filter((c) => {
      const tHex = colorHexForRole(c, "text");
      const cr = contrastRatio(tHex, baseSurfaceHex);
      return cr !== null && cr >= 3.0;
    })
    .sort(
      (a, b) => textWeight(b) - textWeight(a) || a.hex.localeCompare(b.hex)
    );

  const topTextCandidate = validTextCandidates[0];
  const topTextWeight = topTextCandidate ? textWeight(topTextCandidate) : 0;
  const primaryCandidates = validTextCandidates
    .filter((c) => textWeight(c) >= topTextWeight * 0.25)
    .sort(
      (a, b) =>
        textContrast(b) - textContrast(a) ||
        textWeight(b) - textWeight(a) ||
        a.hex.localeCompare(b.hex)
    );

  const primaryCandidate = primaryCandidates[0];
  let primaryTextHex = primaryCandidate
    ? colorHexForRole(primaryCandidate, "text")
    : undefined;

  if (!primaryTextHex) {
    const contrastBlack = contrastRatio("#000000", baseSurfaceHex) ?? 1;
    const contrastWhite = contrastRatio("#ffffff", baseSurfaceHex) ?? 1;
    primaryTextHex = contrastBlack >= contrastWhite ? "#000000" : "#ffffff";
  }

  // text.secondary: next text cluster with contrast at least 3 that differs from primary
  let secondaryTextHex: string | null = null;
  const secondaryCandidate = validTextCandidates.find(
    (c) =>
      colorHexForRole(c, "text").toLowerCase() !== primaryTextHex.toLowerCase()
  );
  if (secondaryCandidate) {
    secondaryTextHex = colorHexForRole(secondaryCandidate, "text");
  }

  // 3. Accent & on.accent
  const accentWeight = (c: MeasuredColor) =>
    c.roles.find((r) => r.role === "accent")?.weight ?? 0;
  const accentCandidates = measured.colors
    .filter((c) => c.roles.some((r) => r.role === "accent"))
    .sort(
      (a, b) => accentWeight(b) - accentWeight(a) || a.hex.localeCompare(b.hex)
    );

  const accentHex = accentCandidates[0]
    ? colorHexForRole(accentCandidates[0], "accent")
    : "#2563eb";
  const contrastWhite = contrastRatio("#ffffff", accentHex) ?? 1;
  const contrastBlack = contrastRatio("#000000", accentHex) ?? 1;
  const onAccentHex = contrastWhite >= contrastBlack ? "#ffffff" : "#000000";

  // 4. Borders & Dividers
  // color.divider.default: the most weighted border cluster that differs from the surface by at least OKLab distance 0.03 (any contrast)
  // color.border.default: the most weighted border cluster with contrast at least 3 against color.surface.base, only when one exists (if the divider already meets 3:1 use it for both)
  const borderWeight = (c: MeasuredColor) =>
    c.roles.find((r) => r.role === "border")?.weight ?? 0;
  const borderCandidates = measured.colors
    .filter((c) => c.roles.some((r) => r.role === "border"))
    .sort(
      (a, b) => borderWeight(b) - borderWeight(a) || a.hex.localeCompare(b.hex)
    );

  let dividerDefaultHex: string | null = null;
  const baseSurfaceRgb = parseCssColor(baseSurfaceHex);
  const baseSurfaceOklab = baseSurfaceRgb ? rgbToOklab(baseSurfaceRgb) : null;
  if (baseSurfaceOklab) {
    for (const bCol of borderCandidates) {
      const bHex = colorHexForRole(bCol, "border");
      const bRgb = parseCssColor(bHex);
      if (bRgb) {
        const bOklab = rgbToOklab(bRgb);
        if (oklabDistance(baseSurfaceOklab, bOklab) >= 0.03) {
          dividerDefaultHex = bHex;
          break;
        }
      }
    }
  }

  let borderDefaultHex: string | null = null;
  for (const bCol of borderCandidates) {
    const bHex = colorHexForRole(bCol, "border");
    const cr = contrastRatio(bHex, baseSurfaceHex);
    if (cr !== null && cr >= 3.0) {
      const bRgb = parseCssColor(bHex);
      const bOklab = bRgb ? rgbToOklab(bRgb) : null;
      const chroma = bOklab?.chroma ?? bCol.chroma;
      if (chroma <= 0.04) {
        borderDefaultHex = bHex;
        break;
      }
    }
  }

  // Build color tokens
  const colorTokenGroup: Record<string, unknown> = {
    text: {
      primary: {
        $value: primaryTextHex,
        $type: "color",
        $description: desc,
      },
    },
    surface: {
      base: {
        $value: baseSurfaceHex,
        $type: "color",
        $description: desc,
      },
    },
    bg: {
      base: {
        $value: baseSurfaceHex,
        $type: "color",
        $description: desc,
      },
    },
    accent: {
      base: {
        $value: accentHex,
        $type: "color",
        $description: desc,
      },
    },
    on: {
      accent: {
        $value: onAccentHex,
        $type: "color",
        $description: desc,
      },
    },
    focus: {
      ring: {
        $value: accentHex,
        $type: "color",
        $description: desc,
      },
    },
  };

  if (secondaryTextHex) {
    (colorTokenGroup["text"] as Record<string, unknown>)["secondary"] = {
      $value: secondaryTextHex,
      $type: "color",
      $description: desc,
    };
  }

  if (raisedSurfaceHex) {
    (colorTokenGroup["surface"] as Record<string, unknown>)["raised"] = {
      $value: raisedSurfaceHex,
      $type: "color",
      $description: desc,
    };
  }

  if (dividerDefaultHex) {
    colorTokenGroup["divider"] = {
      default: {
        $value: dividerDefaultHex,
        $type: "color",
        $description: `${desc}; decorative separator`,
      },
    };
  }

  if (borderDefaultHex) {
    colorTokenGroup["border"] = {
      default: {
        $value: borderDefaultHex,
        $type: "color",
        $description: desc,
      },
    };
  }

  // 5. Space tokens
  const snappedSpaceValues: number[] = [];
  for (const step of measured.spacing.commonSteps) {
    if (step === 2) {
      snappedSpaceValues.push(2);
    } else {
      const snapped = Math.round(step / 4) * 4;
      snappedSpaceValues.push(snapped);
    }
  }

  const uniqueSpace = Array.from(new Set(snappedSpaceValues)).sort(
    (a, b) => a - b
  );
  const spaceTokenGroup: Record<
    string,
    { $value: string; $type: string; $description: string }
  > = {};

  for (const val of uniqueSpace) {
    const key = val === 2 ? "px2" : String(val / 4);
    spaceTokenGroup[key] = {
      $value: `${val}px`,
      $type: "dimension",
      $description: desc,
    };
  }

  // 6. Radius tokens: drop < 1.5, round others to nearest even with minimum 2, dedupe, ascending
  const validRadii: number[] = [];
  for (const r of measured.radii) {
    if (r.value !== "full") {
      const val = Number(r.value);
      if (!isNaN(val) && val >= 1.5) {
        const rounded = Math.max(2, Math.round(val / 2) * 2);
        validRadii.push(rounded);
      }
    }
  }

  const distinctEvenRadii = Array.from(new Set(validRadii)).sort(
    (a, b) => a - b
  );
  const radiusNames = ["sm", "md", "lg", "xl"] as const;
  const radiusTokenGroup: Record<
    string,
    { $value: string | number; $type: string; $description: string }
  > = {};

  for (let i = 0; i < Math.min(distinctEvenRadii.length, 4); i++) {
    const name = radiusNames[i];
    const val = distinctEvenRadii[i];
    if (name !== undefined && val !== undefined) {
      radiusTokenGroup[name] = {
        $value: `${val}px`,
        $type: "dimension",
        $description: desc,
      };
    }
  }

  const hasPill = measured.radii.some((r) => r.value === "full");
  if (hasPill) {
    radiusTokenGroup["full"] = {
      $value: 9999,
      $type: "dimension",
      $description: desc,
    };
  }

  // 7. Font tokens
  const topFamily = measured.fonts.families[0]?.family || "Inter";
  const systemFallback = `${topFamily}, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;

  // body = most common text size by share (desktop pages when present)
  let bodySize: number = measured.fonts.bodySize.desktop ?? 16;
  if (measured.fonts.bodySize.desktop === null) {
    let maxShare = -1;
    for (const s of measured.fonts.sizes) {
      if (s.share > maxShare) {
        maxShare = s.share;
        bodySize = s.px;
      }
    }
  }

  const eligibleSizes = measured.fonts.sizes
    .filter((s) => s.share >= 0.01)
    .map((s) => s.px)
    .sort((a, b) => a - b);

  const below = eligibleSizes.filter((px) => px < bodySize);
  const above = eligibleSizes.filter((px) => px > bodySize);

  const fontSizeGroup: Record<
    string,
    { $value: string; $type: string; $description: string }
  > = {};

  // caption = largest size below body (omit if none)
  if (below.length > 0) {
    const caption = below[below.length - 1];
    if (caption !== undefined) {
      fontSizeGroup["caption"] = {
        $value: `${caption}px`,
        $type: "dimension",
        $description: desc,
      };
    }
  }

  // Keep measured body even if below platform minimum, add note to $description
  let bodyDesc = desc;
  const strictestMinBodySize = strictest(platforms).minBodySize;
  if (bodySize < strictestMinBodySize) {
    bodyDesc = `${desc}; measured body below platform minimum of ${strictestMinBodySize}px`;
  }
  fontSizeGroup["body"] = {
    $value: `${bodySize}px`,
    $type: "dimension",
    $description: bodyDesc,
  };

  // Sizes above body with share >= 1%, sorted:
  // title = smallest of them, display = largest,
  // headline = the one closest to geometric mean of title and display when at least 3 exist.
  if (above.length === 1 && above[0] !== undefined) {
    fontSizeGroup["title"] = {
      $value: `${above[0]}px`,
      $type: "dimension",
      $description: desc,
    };
  } else if (
    above.length === 2 &&
    above[0] !== undefined &&
    above[1] !== undefined
  ) {
    fontSizeGroup["title"] = {
      $value: `${above[0]}px`,
      $type: "dimension",
      $description: desc,
    };
    fontSizeGroup["display"] = {
      $value: `${above[1]}px`,
      $type: "dimension",
      $description: desc,
    };
  } else if (above.length >= 3) {
    const title = above[0];
    const display = above[above.length - 1];
    if (title !== undefined && display !== undefined) {
      const geoMean = Math.sqrt(title * display);

      const between = above.slice(1, above.length - 1);
      let headline = between[0] ?? title;
      let minDiff = Infinity;
      for (const candidate of between) {
        const diff = Math.abs(candidate - geoMean);
        if (diff < minDiff) {
          minDiff = diff;
          headline = candidate;
        }
      }

      fontSizeGroup["title"] = {
        $value: `${title}px`,
        $type: "dimension",
        $description: desc,
      };
      fontSizeGroup["headline"] = {
        $value: `${headline}px`,
        $type: "dimension",
        $description: desc,
      };
      fontSizeGroup["display"] = {
        $value: `${display}px`,
        $type: "dimension",
        $description: desc,
      };
    }
  }

  // Weights: up to 3 most common
  const fontWeightGroup: Record<
    string,
    { $value: number; $type: string; $description: string }
  > = {};
  const topWeights = measured.fonts.weights.slice(0, 3);
  const usedWeightNames = new Set<string>();

  for (let i = 0; i < topWeights.length; i++) {
    const w = topWeights[i]?.weight;
    if (w !== undefined) {
      let wName = getWeightName(w);
      if (usedWeightNames.has(wName)) {
        wName = `${wName}_${w}`;
      }
      usedWeightNames.add(wName);
      fontWeightGroup[wName] = {
        $value: w,
        $type: "number",
        $description: desc,
      };
    }
  }

  // Line height
  let bodyLineHeight = 1.5;
  if (measured.fonts.bodyLineHeight !== null) {
    bodyLineHeight = Math.round(measured.fonts.bodyLineHeight * 20) / 20;
  }

  // 8. Size tokens
  const strictestMinTarget = strictest(platforms).minTarget;
  const roundedControl =
    measured.controls.medianHeight !== null
      ? Math.round(measured.controls.medianHeight / 4) * 4
      : 0;
  const controlMd = Math.max(roundedControl, strictestMinTarget);

  const tokens: TokensFile = {
    color: colorTokenGroup,
    space: spaceTokenGroup,
    radius: radiusTokenGroup,
    font: {
      family: {
        sans: {
          $value: systemFallback,
          $type: "fontFamily",
          $description: desc,
        },
      },
      size: fontSizeGroup,
      weight: fontWeightGroup,
      lineHeight: {
        body: {
          $value: bodyLineHeight,
          $type: "number",
          $description: desc,
        },
      },
    },
    size: {
      control: {
        md: {
          $value: `${controlMd}px`,
          $type: "dimension",
          $description: desc,
        },
      },
    },
  };

  convertColorsToOklch(tokens.color);
  const validation = validateTokens(tokens, platforms);

  return { tokens, validation };
}

/** Rewrites every color `$value` (and dark mode value) under `node` as `oklch()` in place. */
function convertColorsToOklch(node: unknown): void {
  if (!node || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  if (typeof record["$value"] === "string") {
    record["$value"] = toOklchCss(record["$value"]) ?? record["$value"];
    const ext = record["$extensions"] as Record<string, unknown> | undefined;
    const modes = (ext?.["design-agent"] as Record<string, unknown> | undefined)?.["modes"] as
      | Record<string, unknown>
      | undefined;
    if (modes && typeof modes["dark"] === "string") {
      modes["dark"] = toOklchCss(modes["dark"]) ?? modes["dark"];
    }
    return;
  }
  for (const [key, child] of Object.entries(record)) {
    if (!key.startsWith("$")) convertColorsToOklch(child);
  }
}
