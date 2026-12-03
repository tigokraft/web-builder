import { describe, expect, it } from "vitest";
import { withOklchColors } from "./color-output.js";

describe("withOklchColors", () => {
  it("rewrites colors and hex keys deeply", () => {
    expect(
      withOklchColors({
        palette: [{ hex: "#ffffff", share: 0.5 }],
        suggested: { surface: "#000000", text: null },
        roleHex: { text: "rgb(0, 0, 0)" },
        note: "#1 pick",
      })
    ).toEqual({
      palette: [{ color: "oklch(1 0 0)", share: 0.5 }],
      suggested: { surface: "oklch(0 0 0)", text: null },
      roleColor: { text: "oklch(0 0 0)" },
      note: "#1 pick",
    });
  });
});
