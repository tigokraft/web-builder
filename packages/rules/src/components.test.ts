import { describe, it, expect } from "vitest";
import { validateComponents } from "./components.js";
import type { ComponentsFile, TokensFile } from "./schema.js";

describe("components validator", () => {
  const baseTokens: TokensFile = {
    color: {
      text: {
        primary: { $value: "#111827" },
      },
      bg: {
        surface: { $value: "#ffffff" },
      },
    },
    radius: {
      none: { $value: 0 },
      inner: { $value: "8px" },
      outer: { $value: "16px" },
      badInner: { $value: "4px" },
    },
    space: {
      md: { $value: "8px" },
    },
  };

  describe("rule: token-ref", () => {
    it("passes when all tokens referenced in component.tokens exist", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "card",
            name: "Card",
            description: "A simple card",
            variants: ["elevated"],
            states: ["default"],
            tokens: ["color.text.primary", "color.bg.surface"],
            html: `<div style="color: var(--color-text-primary); background: var(--color-bg-surface);">Card</div>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const tokenRefIssues = result.issues.filter((i) => i.rule === "token-ref");
      expect(tokenRefIssues).toHaveLength(0);
      expect(result.ok).toBe(true);
    });

    it("errors when component.tokens references a non-existent token", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "card",
            name: "Card",
            description: "A simple card",
            variants: ["elevated"],
            states: ["default"],
            tokens: ["color.text.primary", "color.missing.token"],
            html: `<div>Card</div>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const tokenRefIssues = result.issues.filter((i) => i.rule === "token-ref");
      expect(tokenRefIssues).toHaveLength(1);
      expect(tokenRefIssues[0].severity).toBe("error");
      expect(tokenRefIssues[0].path).toBe("card.tokens.color.missing.token");
      expect(result.ok).toBe(false);
    });
  });

  describe("rule: raw-color", () => {
    it("passes when HTML uses CSS variables for colors", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "badge",
            name: "Badge",
            description: "Badge component",
            variants: ["default"],
            states: ["default"],
            tokens: ["color.text.primary"],
            html: `<span style="color: var(--color-text-primary);">Badge</span>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const rawColorIssues = result.issues.filter((i) => i.rule === "raw-color");
      expect(rawColorIssues).toHaveLength(0);
    });

    it("errors when HTML contains raw hex color literal", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "badge",
            name: "Badge",
            description: "Badge component",
            variants: ["default"],
            states: ["default"],
            tokens: [],
            html: `<span style="color: #ff0000;">Badge</span>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const rawColorIssues = result.issues.filter((i) => i.rule === "raw-color");
      expect(rawColorIssues).toHaveLength(1);
      expect(rawColorIssues[0].severity).toBe("error");
      expect(rawColorIssues[0].fix).toContain("var(--color-...)");
      expect(result.ok).toBe(false);
    });

    it("errors when HTML contains raw rgb/hsl/oklch literal", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "badge",
            name: "Badge",
            description: "Badge component",
            variants: ["default"],
            states: ["default"],
            tokens: [],
            html: `<span style="background: rgb(255, 0, 0);">Badge</span>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const rawColorIssues = result.issues.filter((i) => i.rule === "raw-color");
      expect(rawColorIssues).toHaveLength(1);
      expect(rawColorIssues[0].severity).toBe("error");
      expect(result.ok).toBe(false);
    });
  });

  describe("rule: raw-radius", () => {
    it("passes when border-radius uses var()", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "box",
            name: "Box",
            description: "Box",
            variants: [],
            states: ["default"],
            tokens: [],
            html: `<div style="border-radius: var(--radius-inner);">Box</div>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const radiusIssues = result.issues.filter((i) => i.rule === "raw-radius");
      expect(radiusIssues).toHaveLength(0);
    });

    it("errors when border-radius contains raw px literal outside var()", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "box",
            name: "Box",
            description: "Box",
            variants: [],
            states: ["default"],
            tokens: [],
            html: `<div style="border-radius: 8px;">Box</div>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const radiusIssues = result.issues.filter((i) => i.rule === "raw-radius");
      expect(radiusIssues).toHaveLength(1);
      expect(radiusIssues[0].severity).toBe("error");
      expect(result.ok).toBe(false);
    });
  });

  describe("rule: raw-spacing", () => {
    it("passes when padding/margin/gap use var(), or 0, or 1px", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "container",
            name: "Container",
            description: "Container",
            variants: [],
            states: ["default"],
            tokens: [],
            html: `<div style="padding: 0; margin: 1px; gap: var(--space-md);">Content</div>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const spacingIssues = result.issues.filter(
        (i) => i.rule === "raw-spacing"
      );
      expect(spacingIssues).toHaveLength(0);
    });

    it("warns when padding, margin, or gap contains raw px values other than 0 and 1px", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "container",
            name: "Container",
            description: "Container",
            variants: [],
            states: ["default"],
            tokens: [],
            html: `<div style="padding: 16px; margin: 8px;">Content</div>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const spacingIssues = result.issues.filter(
        (i) => i.rule === "raw-spacing"
      );
      expect(spacingIssues.length).toBeGreaterThan(0);
      expect(spacingIssues[0].severity).toBe("warning");
    });
  });

  describe("rule: concentric", () => {
    it("passes when inner radius equals max(0, outer - padding) within 1px", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "nested-card",
            name: "Card",
            description: "Nested card",
            variants: [],
            states: ["default"],
            tokens: [],
            html: `<div>Card</div>`,
            nesting: [
              {
                outer: "radius.outer", // 16px
                padding: "space.md", // 8px
                inner: "radius.inner", // 8px (16 - 8 = 8)
              },
            ],
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const concentricIssues = result.issues.filter(
        (i) => i.rule === "concentric"
      );
      expect(concentricIssues).toHaveLength(0);
      expect(result.ok).toBe(true);
    });

    it("errors when concentric nesting math is violated and provides correct fix", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "nested-card",
            name: "Card",
            description: "Nested card",
            variants: [],
            states: ["default"],
            tokens: [],
            html: `<div>Card</div>`,
            nesting: [
              {
                outer: "radius.outer", // 16px
                padding: "space.md", // 8px
                inner: "radius.badInner", // 4px (expected 8px, difference 4 > 1)
              },
            ],
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const concentricIssues = result.issues.filter(
        (i) => i.rule === "concentric"
      );
      expect(concentricIssues).toHaveLength(1);
      expect(concentricIssues[0].severity).toBe("error");
      expect(concentricIssues[0].fix).toBe("8px");
      expect(result.ok).toBe(false);
    });
  });

  describe("rule: states", () => {
    it("passes when interactive component lists all 5 required states", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "primary-button",
            name: "Primary Button",
            description: "Main action button",
            variants: ["solid"],
            states: ["default", "hover", "pressed", "focus", "disabled"],
            tokens: [],
            html: `<button>Submit</button>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const statesIssues = result.issues.filter((i) => i.rule === "states");
      expect(statesIssues).toHaveLength(0);
      expect(result.ok).toBe(true);
    });

    it("errors for each missing state on interactive components", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "submit-button",
            name: "Submit Button",
            description: "Submit button",
            variants: [],
            states: ["default", "hover"], // missing pressed, focus, disabled
            tokens: [],
            html: `<button>Submit</button>`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const statesIssues = result.issues.filter((i) => i.rule === "states");
      expect(statesIssues).toHaveLength(3);
      for (const issue of statesIssues) {
        expect(issue.severity).toBe("error");
      }
      const missingStates = statesIssues.map((i) => i.message);
      expect(missingStates.some((m) => m.includes("pressed"))).toBe(true);
      expect(missingStates.some((m) => m.includes("focus"))).toBe(true);
      expect(missingStates.some((m) => m.includes("disabled"))).toBe(true);
      expect(result.ok).toBe(false);
    });

    it("ignores state requirements for non-interactive components", () => {
      const file: ComponentsFile = {
        components: [
          {
            id: "avatar",
            name: "Avatar",
            description: "User avatar image",
            variants: ["circle"],
            states: ["default"],
            tokens: [],
            html: `<img alt="user" />`,
          },
        ],
      };
      const result = validateComponents(file, baseTokens);
      const statesIssues = result.issues.filter((i) => i.rule === "states");
      expect(statesIssues).toHaveLength(0);
    });
  });
});
