import { describe, it, expect } from "vitest";
import {
  apcaContrast,
  APCA_MIN_LC,
  textTier,
  requiredLc,
  apcaVerdict,
} from "./apca.js";
import type { ApcaTier, RGB255 } from "./apca.js";

function hex(code: string): RGB255 {
  const clean = code.startsWith("#") ? code.slice(1) : code;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

describe("APCA-W3 0.0.98G-4g contrast", () => {
  describe("apcaContrast published reference values", () => {
    const cases: Array<[string, string, number]> = [
      ["#888888", "#ffffff", 63.06],
      ["#ffffff", "#888888", -68.54],
      ["#000000", "#aaaaaa", 58.15],
      ["#aaaaaa", "#000000", -56.24],
      ["#112233", "#ddeeff", 91.67],
      ["#ddeeff", "#112233", -93.07],
    ];

    it.each(cases)(
      "computes %s on %s within 0.5 of %s",
      (textHex, bgHex, expected) => {
        const lc = apcaContrast(hex(textHex), hex(bgHex));
        expect(Math.abs(lc - expected)).toBeLessThan(0.5);
      },
    );

    it("returns 0 for identical colors and sub-deltaYmin pairs", () => {
      expect(Object.is(apcaContrast(hex("#888888"), hex("#888888")), 0)).toBe(
        true,
      );
      expect(apcaContrast({ r: 0, g: 0, b: 0 }, { r: 1, g: 1, b: 1 })).toBe(0);
    });

    it("returns 0 when contrast falls below loClip", () => {
      expect(apcaContrast(hex("#e0e0e0"), hex("#eeeeee"))).toBe(0);
      expect(apcaContrast(hex("#eeeeee"), hex("#e0e0e0"))).toBe(0);
    });
  });

  describe("APCA_MIN_LC", () => {
    it("matches the COL-02 tier minimums", () => {
      expect(APCA_MIN_LC).toEqual({
        body: 75,
        "ui-text": 60,
        headline: 45,
        spot: 30,
        divider: 15,
      });
    });
  });

  describe("textTier", () => {
    it("classifies headline at size >= 36 or size >= 24 with weight >= 700", () => {
      expect(textTier(36, 400)).toBe("headline");
      expect(textTier(36, 100)).toBe("headline");
      expect(textTier(48, 300)).toBe("headline");
      expect(textTier(24, 700)).toBe("headline");
      expect(textTier(24, 900)).toBe("headline");
      expect(textTier(35, 700)).toBe("headline");
    });

    it("classifies ui-text at size >= 24 or size >= 16 with weight >= 700", () => {
      expect(textTier(35.9, 699)).toBe("ui-text");
      expect(textTier(24, 400)).toBe("ui-text");
      expect(textTier(24, 699)).toBe("ui-text");
      expect(textTier(23.9, 700)).toBe("ui-text");
      expect(textTier(16, 700)).toBe("ui-text");
      expect(textTier(16, 800)).toBe("ui-text");
    });

    it("classifies smaller or lighter text as body", () => {
      expect(textTier(16, 699)).toBe("body");
      expect(textTier(16, 400)).toBe("body");
      expect(textTier(15.9, 700)).toBe("body");
      expect(textTier(14, 400)).toBe("body");
      expect(textTier(12, 400)).toBe("body");
    });
  });

  describe("requiredLc", () => {
    it("adds +10 for light-on-dark body text with every channel >= 0xee", () => {
      expect(requiredLc("body", hex("#eeeeee"), -80)).toBe(85);
      expect(requiredLc("body", hex("#ffffff"), -1)).toBe(85);
    });

    it("does not add +10 for dark-on-light or zero polarity", () => {
      expect(requiredLc("body", hex("#ffffff"), 80)).toBe(75);
      expect(requiredLc("body", hex("#ffffff"), 0)).toBe(75);
    });

    it("does not add +10 if any channel is below 0xee", () => {
      expect(requiredLc("body", { r: 0xed, g: 0xee, b: 0xee }, -80)).toBe(75);
      expect(requiredLc("body", { r: 0xee, g: 0xed, b: 0xee }, -80)).toBe(75);
      expect(requiredLc("body", { r: 0xee, g: 0xee, b: 0xed }, -80)).toBe(75);
    });

    it("does not add +10 for non-body tiers", () => {
      const nonBody: ApcaTier[] = ["ui-text", "headline", "spot", "divider"];
      for (const tier of nonBody) {
        expect(requiredLc(tier, hex("#ffffff"), -80)).toBe(APCA_MIN_LC[tier]);
      }
    });
  });

  describe("apcaVerdict", () => {
    it("evaluates dark-on-light pass and fail thresholds", () => {
      const passBody = apcaVerdict(hex("#112233"), hex("#ddeeff"), "body");
      expect(passBody.required).toBe(75);
      expect(passBody.pass).toBe(true);
      expect(passBody.halation).toBe(false);

      const failBody = apcaVerdict(hex("#888888"), hex("#ffffff"), "body");
      expect(failBody.required).toBe(75);
      expect(failBody.pass).toBe(false);
      expect(failBody.halation).toBe(false);

      const passUi = apcaVerdict(hex("#888888"), hex("#ffffff"), "ui-text");
      expect(passUi.required).toBe(60);
      expect(passUi.pass).toBe(true);
      expect(passUi.halation).toBe(false);
    });

    it("enforces the +10 light-on-dark body boost in verdicts", () => {
      // #eeeeee on #555555 yields ~ -79.64 Lc: passes base 75, fails boosted 85.
      const failBoost = apcaVerdict(hex("#eeeeee"), hex("#555555"), "body");
      expect(failBoost.lc).toBeLessThan(0);
      expect(Math.abs(failBoost.lc)).toBeGreaterThan(75);
      expect(failBoost.required).toBe(85);
      expect(failBoost.pass).toBe(false);

      // #eeeeee on #444444 yields ~ -85.68 Lc: passes boosted 85.
      const passBoost = apcaVerdict(hex("#eeeeee"), hex("#444444"), "body");
      expect(passBoost.required).toBe(85);
      expect(passBoost.pass).toBe(true);
    });

    it("flags halation only for negative lc > 95 in magnitude on headline tier", () => {
      const headlineDark = apcaVerdict(
        hex("#ffffff"),
        hex("#000000"),
        "headline",
      );
      expect(headlineDark.lc).toBeLessThan(-95);
      expect(headlineDark.pass).toBe(true);
      expect(headlineDark.halation).toBe(true);

      const bodyDark = apcaVerdict(hex("#ffffff"), hex("#000000"), "body");
      expect(bodyDark.halation).toBe(false);

      const headlineLight = apcaVerdict(
        hex("#000000"),
        hex("#ffffff"),
        "headline",
      );
      expect(headlineLight.lc).toBeGreaterThan(95);
      expect(headlineLight.halation).toBe(false);

      const headlineBelow95 = apcaVerdict(
        hex("#ddeeff"),
        hex("#112233"),
        "headline",
      );
      expect(Math.abs(headlineBelow95.lc)).toBeLessThanOrEqual(95);
      expect(headlineBelow95.halation).toBe(false);
    });
  });
});
