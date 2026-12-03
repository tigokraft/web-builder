/**
 * 0-255 sRGB color triple.
 */
export interface RGB255 {
  r: number;
  g: number;
  b: number;
}

/**
 * Readability tiers for polarity-aware APCA contrast validation (COL-02).
 */
export type ApcaTier = "body" | "ui-text" | "headline" | "spot" | "divider";

/**
 * Minimum absolute APCA Lc values per readability tier.
 */
export const APCA_MIN_LC = {
  body: 75,
  "ui-text": 60,
  headline: 45,
  spot: 30,
  divider: 15,
} as const satisfies Record<ApcaTier, number>;

export interface ApcaVerdict {
  lc: number;
  required: number;
  pass: boolean;
  halation: boolean;
}

// APCA-W3 0.0.98G-4g constants (Andrew Somers).
const MAIN_TRC = 2.4;
const S_RCO = 0.2126729;
const S_GCO = 0.7151522;
const S_BCO = 0.0721750;
const BLK_THRS = 0.022;
const BLK_CLMP = 1.414;
const NORM_BG = 0.56;
const NORM_TXT = 0.57;
const REV_TXT = 0.62;
const REV_BG = 0.65;
const SCALE_BOW = 1.14;
const SCALE_WOB = 1.14;
const LO_BOW_OFFSET = 0.027;
const LO_WOB_OFFSET = 0.027;
const DELTA_Y_MIN = 0.0005;
const LO_CLIP = 0.1;

const LIGHT_ON_DARK_CHANNEL_MIN = 0xee;
const LIGHT_ON_DARK_BODY_BOOST = 10;
const HALATION_MAX_ABS_LC = 95;

/**
 * Linearize an 8-bit sRGB channel using APCA's simple 2.4 exponent.
 */
function channelToLinear(channel: number): number {
  const clamped = Math.min(255, Math.max(0, channel));
  return Math.pow(clamped / 255, MAIN_TRC);
}

/**
 * Compute soft-clamped APCA luminance Y from an 0-255 RGB triple.
 */
function srgbToY(rgb: RGB255): number {
  const y =
    S_RCO * channelToLinear(rgb.r) +
    S_GCO * channelToLinear(rgb.g) +
    S_BCO * channelToLinear(rgb.b);
  return y < BLK_THRS ? y + Math.pow(BLK_THRS - y, BLK_CLMP) : y;
}

/**
 * Calculate signed APCA-W3 (0.0.98G-4g) lightness contrast Lc (* 100).
 * Positive for dark text on light background; negative for light text on dark.
 */
export function apcaContrast(text: RGB255, background: RGB255): number {
  const txtY = srgbToY(text);
  const bgY = srgbToY(background);

  if (Math.abs(bgY - txtY) < DELTA_Y_MIN) {
    return 0;
  }

  if (bgY > txtY) {
    const sapc =
      (Math.pow(bgY, NORM_BG) - Math.pow(txtY, NORM_TXT)) * SCALE_BOW;
    return sapc < LO_CLIP ? 0 : (sapc - LO_BOW_OFFSET) * 100;
  }

  const sapc =
    (Math.pow(bgY, REV_BG) - Math.pow(txtY, REV_TXT)) * SCALE_WOB;
  return sapc > -LO_CLIP ? 0 : (sapc + LO_WOB_OFFSET) * 100;
}

/**
 * Classify text into an APCA readability tier from font size (px) and weight.
 */
export function textTier(sizePx: number, weight: number): ApcaTier {
  if (sizePx >= 36 || (sizePx >= 24 && weight >= 700)) {
    return "headline";
  }
  if (sizePx >= 24 || (sizePx >= 16 && weight >= 700)) {
    return "ui-text";
  }
  return "body";
}

/**
 * Return the required minimum |Lc| for a tier, adding +10 for near-white
 * light-on-dark body copy to mitigate dark-mode irradiation glare.
 */
export function requiredLc(
  tier: ApcaTier,
  text: RGB255,
  polarityLc: number,
): number {
  const base = APCA_MIN_LC[tier];
  const isVeryLightText =
    text.r >= LIGHT_ON_DARK_CHANNEL_MIN &&
    text.g >= LIGHT_ON_DARK_CHANNEL_MIN &&
    text.b >= LIGHT_ON_DARK_CHANNEL_MIN;

  if (tier === "body" && polarityLc < 0 && isVeryLightText) {
    return base + LIGHT_ON_DARK_BODY_BOOST;
  }
  return base;
}

/**
 * Evaluate APCA contrast, tier compliance, and dark-mode headline halation.
 */
export function apcaVerdict(
  text: RGB255,
  background: RGB255,
  tier: ApcaTier,
): ApcaVerdict {
  const lc = apcaContrast(text, background);
  const required = requiredLc(tier, text, lc);
  const absLc = Math.abs(lc);

  return {
    lc,
    required,
    pass: absLc >= required,
    halation: lc < 0 && tier === "headline" && absLc > HALATION_MAX_ABS_LC,
  };
}
