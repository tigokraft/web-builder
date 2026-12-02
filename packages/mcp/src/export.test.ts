import { describe, expect, it } from "vitest";
import type { TokensFile } from "@design-agent/rules";
import { parseCssColor, toSrgbHex } from "@design-agent/rules";
import { exportTokens, toIdentifier, toLowerCamelCase } from "./export.js";

describe("exportTokens", () => {
  const sampleTokens: TokensFile = {
    color: {
      text: {
        primary: {
          $value: "#111111",
          $type: "color",
          $extensions: {
            "design-agent": {
              modes: {
                dark: "#f5f5f5",
              },
            },
          },
        },
      },
    },
    space: {
      "4": {
        $value: 16,
      },
    },
    radius: {
      md: {
        $value: 8,
      },
    },
    font: {
      size: {
        body: {
          $value: 16,
        },
      },
    },
  };

  it("converts strings to lowerCamelCase identifiers", () => {
    expect(toLowerCamelCase("text.primary")).toBe("textPrimary");
    expect(toLowerCamelCase("font.size.body")).toBe("fontSizeBody");
    expect(toIdentifier("4")).toBe("_4");
    expect(toIdentifier("text.primary")).toBe("textPrimary");
    expect(toIdentifier("md")).toBe("md");
  });

  it("exports CSS format with tokens.css and expected values", () => {
    const result = exportTokens(sampleTokens, "css");
    expect(result.filename).toBe("tokens.css");
    expect(result.content).toContain("--color-text-primary: #111111;");
    expect(result.content).toContain("--space-4: 16px;");
    expect(result.content).toContain("--radius-md: 8px;");
    expect(result.content).toContain("--font-size-body: 16px;");
    expect(result.content).toContain(":root[data-theme=dark] {");
    expect(result.content).toContain("--color-text-primary: #f5f5f5;");
  });

  it("exports Tailwind format with tailwind.css and @theme mappings", () => {
    const result = exportTokens(sampleTokens, "tailwind");
    expect(result.filename).toBe("tailwind.css");
    expect(result.content).toContain("@theme {");
    expect(result.content).toContain("--color-text-primary: #111111;");
    expect(result.content).toContain("--spacing-4: 16px;");
    expect(result.content).toContain("--radius-md: 8px;");
    expect(result.content).toContain("--text-body: 16px;");
    expect(result.content).toContain(":root[data-theme=dark] {");
    expect(result.content).toContain("--color-text-primary: #f5f5f5;");
    expect(result.content).toContain("@media (prefers-color-scheme: dark) {");
  });

  it("exports Swift format with DesignTokens.swift and nested enums", () => {
    const result = exportTokens(sampleTokens, "swift");
    expect(result.filename).toBe("DesignTokens.swift");
    expect(result.content).toContain("import SwiftUI");
    expect(result.content).toContain("#if canImport(UIKit)");
    expect(result.content).toContain("enum DesignTokens {");
    expect(result.content).toContain("enum Colors {");
    expect(result.content).toContain(
      "static let textPrimary = SwiftUI.Color(UIColor { traits in traits.userInterfaceStyle == .dark ? UIColor(red: 0.9608, green: 0.9608, blue: 0.9608, alpha: 1.0) : UIColor(red: 0.0667, green: 0.0667, blue: 0.0667, alpha: 1.0) })"
    );
    expect(result.content).toContain(
      "static let textPrimary = SwiftUI.Color(red: 0.0667, green: 0.0667, blue: 0.0667)"
    );
    expect(result.content).toContain("enum Spacing {");
    expect(result.content).toContain("static let _4: CGFloat = 16");
    expect(result.content).toContain("enum Radii {");
    expect(result.content).toContain("static let md: CGFloat = 8");
    expect(result.content).toContain("enum FontSizes {");
    expect(result.content).toContain("static let body: CGFloat = 16");
  });

  it("exports Compose format with DesignTokens.kt and object values", () => {
    const result = exportTokens(sampleTokens, "compose");
    expect(result.filename).toBe("DesignTokens.kt");
    expect(result.content).toContain("package designtokens");
    expect(result.content).toContain("import androidx.compose.ui.graphics.Color");
    expect(result.content).toContain("import androidx.compose.ui.unit.dp");
    expect(result.content).toContain("import androidx.compose.ui.unit.sp");
    expect(result.content).toContain("object DesignTokens {");
    expect(result.content).toContain("val textPrimary = Color(0xFF111111)");
    expect(result.content).toContain("val textPrimaryDark = Color(0xFFF5F5F5)");
    expect(result.content).toContain("val _4 = 16.dp");
    expect(result.content).toContain("val md = 8.dp");
    expect(result.content).toContain("val body = 16.sp");
  });

  it("exports Tailwind format byte-identically without @supports for hex tokens", () => {
    const result = exportTokens(sampleTokens, "tailwind");
    expect(result.content).toBe(
      [
        "@theme {",
        "  --color-text-primary: #111111;",
        "  --spacing-4: 16px;",
        "  --radius-md: 8px;",
        "  --text-body: 16px;",
        "}",
        "",
        ":root[data-theme=dark] {",
        "  --color-text-primary: #f5f5f5;",
        "}",
        "",
        "@media (prefers-color-scheme: dark) {",
        "  :root:not([data-theme=light]) {",
        "    --color-text-primary: #f5f5f5;",
        "  }",
        "}",
        "",
      ].join("\n")
    );
  });

  it("exports Tailwind format with sRGB hex fallbacks and @supports overrides for oklch and oklab tokens", () => {
    const lightOklch = "oklch(0.7 0.4 150)";
    const darkOklab = "oklab(0.3 -0.05 0.05)";
    const parsedLight = parseCssColor(lightOklch);
    const parsedDark = parseCssColor(darkOklab);
    expect(parsedLight).not.toBeNull();
    expect(parsedDark).not.toBeNull();

    const lightHex = toSrgbHex(parsedLight!.oklch, parsedLight!.alpha);
    const darkHex = toSrgbHex(parsedDark!.oklch, parsedDark!.alpha);

    const tokens: TokensFile = {
      color: {
        accent: {
          $value: lightOklch,
          $type: "color",
          $extensions: {
            "design-agent": {
              modes: {
                dark: darkOklab,
              },
            },
          },
        },
      },
    };

    const result = exportTokens(tokens, "tailwind");
    expect(result.content).toBe(
      [
        "@theme {",
        `  --color-accent: ${lightHex};`,
        "}",
        "",
        ":root[data-theme=dark] {",
        `  --color-accent: ${darkHex};`,
        "}",
        "",
        "@media (prefers-color-scheme: dark) {",
        "  :root:not([data-theme=light]) {",
        `    --color-accent: ${darkHex};`,
        "  }",
        "}",
        "",
        "@supports (color: oklch(0 0 0)) {",
        "  :root {",
        `    --color-accent: ${lightOklch};`,
        "  }",
        "",
        "  :root[data-theme=dark] {",
        `    --color-accent: ${darkOklab};`,
        "  }",
        "",
        "  @media (prefers-color-scheme: dark) {",
        "    :root:not([data-theme=light]) {",
        `      --color-accent: ${darkOklab};`,
        "    }",
        "  }",
        "}",
        "",
      ].join("\n")
    );
  });

  it("exports Swift and Compose formats for oklch tokens using gamut-mapped sRGB literals", () => {
    const lightOklch = "oklch(0.7 0.4 150)";
    const darkOklch = "oklch(0.8 0.2 150)";
    const parsedLight = parseCssColor(lightOklch);
    const parsedDark = parseCssColor(darkOklch);
    expect(parsedLight).not.toBeNull();
    expect(parsedDark).not.toBeNull();

    const lightHex = toSrgbHex(parsedLight!.oklch, parsedLight!.alpha);
    const darkHex = toSrgbHex(parsedDark!.oklch, parsedDark!.alpha);

    const toSwiftDoubleFromHexByte = (hexByte: string): string => {
      const n = parseInt(hexByte, 16);
      const d = Math.round((n / 255) * 10000) / 10000;
      const s = d.toString();
      return s.includes(".") ? s : `${s}.0`;
    };

    const rLight = toSwiftDoubleFromHexByte(lightHex.slice(1, 3));
    const gLight = toSwiftDoubleFromHexByte(lightHex.slice(3, 5));
    const bLight = toSwiftDoubleFromHexByte(lightHex.slice(5, 7));
    const rDark = toSwiftDoubleFromHexByte(darkHex.slice(1, 3));
    const gDark = toSwiftDoubleFromHexByte(darkHex.slice(3, 5));
    const bDark = toSwiftDoubleFromHexByte(darkHex.slice(5, 7));

    const tokens: TokensFile = {
      color: {
        brand: {
          accent: {
            $value: lightOklch,
            $type: "color",
            $extensions: {
              "design-agent": {
                modes: {
                  dark: darkOklch,
                },
              },
            },
          },
        },
      },
    };

    const swift = exportTokens(tokens, "swift");
    expect(swift.content).toContain(
      `static let brandAccent = SwiftUI.Color(UIColor { traits in traits.userInterfaceStyle == .dark ? UIColor(red: ${rDark}, green: ${gDark}, blue: ${bDark}, alpha: 1.0) : UIColor(red: ${rLight}, green: ${gLight}, blue: ${bLight}, alpha: 1.0) })`
    );
    expect(swift.content).toContain(
      `static let brandAccent = SwiftUI.Color(red: ${rLight}, green: ${gLight}, blue: ${bLight})`
    );

    const compose = exportTokens(tokens, "compose");
    expect(compose.content).toContain(
      `val brandAccent = Color(0xFF${lightHex.slice(1).toUpperCase()})`
    );
    expect(compose.content).toContain(
      `val brandAccentDark = Color(0xFF${darkHex.slice(1).toUpperCase()})`
    );
  });
});
