import type { Platform } from "./schema.js";

export interface PlatformThresholds {
  minTarget: number;
  recommendedTarget: number;
  minBodySize: number;
}

export const PLATFORM_RULES: Record<Platform, PlatformThresholds> = {
  ios: {
    minTarget: 44,
    recommendedTarget: 44,
    minBodySize: 17,
  },
  android: {
    minTarget: 48,
    recommendedTarget: 48,
    minBodySize: 16,
  },
  web: {
    minTarget: 24,
    recommendedTarget: 44,
    minBodySize: 16,
  },
  desktop: {
    minTarget: 24,
    recommendedTarget: 32,
    minBodySize: 13,
  },
};

export function strictest(platforms: Platform[]): PlatformThresholds {
  if (!platforms || platforms.length === 0) {
    return {
      minTarget: 0,
      recommendedTarget: 0,
      minBodySize: 0,
    };
  }

  return {
    minTarget: Math.max(...platforms.map((p) => PLATFORM_RULES[p].minTarget)),
    recommendedTarget: Math.max(
      ...platforms.map((p) => PLATFORM_RULES[p].recommendedTarget)
    ),
    minBodySize: Math.max(
      ...platforms.map((p) => PLATFORM_RULES[p].minBodySize)
    ),
  };
}
