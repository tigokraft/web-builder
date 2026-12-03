import { describe, expect, it } from "vitest";
import { isQuantity, isTitleCase, isUppercaseText, textIssues } from "./text.js";
import {
  EMPTY_USABILITY_FINDINGS,
  type UsabilityContext,
  type UsabilityFindings,
  type UsabilityLabel,
} from "./types.js";

const ctx: UsabilityContext = { path: "screens.a", where: "at desktop light", isScreen: true };

function run(overrides: Partial<UsabilityFindings>) {
  return textIssues({ ...EMPTY_USABILITY_FINDINGS, ...overrides }, ctx);
}

function label(text: string, overrides: Partial<UsabilityLabel> = {}): UsabilityLabel {
  return { kind: "button", text, size: 14, letterSpacingEm: 0, ...overrides };
}

describe("typ-heading-space", () => {
  it("warns when a heading sits closer to the content above it", () => {
    const issues = run({
      headings: [{ text: "Pricing", level: 2, spaceAbove: 16, spaceBelow: 16 }],
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.rule).toBe("typ-heading-space");
    expect(issues[0]?.message).toContain("ratio 1.00");
  });

  it("passes 2:1 spacing, zero space below and untouched headings", () => {
    expect(
      run({
        headings: [
          { text: "A", level: 2, spaceAbove: 48, spaceBelow: 24 },
          { text: "B", level: 3, spaceAbove: 12, spaceBelow: 0 },
          { text: "C", level: 3, spaceAbove: 0, spaceBelow: 0 },
        ],
      })
    ).toHaveLength(0);
  });
});

describe("typ-label-case", () => {
  it("detects Title Case and ignores minor words and acronyms", () => {
    expect(isTitleCase("Start Your Free Trial")).toBe(true);
    expect(isTitleCase("Sign in to Your Account")).toBe(true);
    expect(isTitleCase("Get started with Acme Cloud")).toBe(false);
    expect(isTitleCase("Talk to Sales")).toBe(false);
    expect(isTitleCase("Export CSV and PDF files")).toBe(false);
  });

  it("detects uppercase text", () => {
    expect(isUppercaseText("VIEW ALL")).toBe(true);
    expect(isUppercaseText("View all")).toBe(false);
    expect(isUppercaseText("2026")).toBe(false);
  });

  it("warns on long uppercase labels and Title Case, once per text", () => {
    const issues = run({
      labels: [
        label("CONTINUE TO PAYMENT DETAILS"),
        label("Start Your Free Trial"),
        label("Start Your Free Trial", { kind: "link" }),
      ],
    });
    expect(issues.map((i) => i.message)).toEqual([
      expect.stringContaining("set in capitals"),
      expect.stringContaining("uses Title Case"),
    ]);
  });

  it("leaves headline-case headings to the art direction", () => {
    expect(
      run({ labels: [label("Structures of Quiet Ink", { kind: "heading" })] })
    ).toHaveLength(0);
  });

  it("allows short eyebrows and tracked micro headers", () => {
    expect(
      run({
        labels: [
          label("NEW"),
          label("PRICING PLANS"),
          label("TRANSACTION REFERENCE NUMBER", {
            kind: "header-cell",
            size: 11,
            letterSpacingEm: 0.06,
          }),
        ],
      })
    ).toHaveLength(0);
  });
});

describe("typ-numeric-align", () => {
  it("classifies quantities and nominal numbers", () => {
    for (const q of ["1,234", "$42.00", "-3.2%", "(120)", "€ 9", "12k", "−4.5"]) {
      expect(isQuantity(q), q).toBe(true);
    }
    for (const n of ["94107", "2026", "1.2.3", "+1 415 555 0132", "#00421", "12:30", "2026-12-03", "Pending"]) {
      expect(isQuantity(n), n).toBe(false);
    }
  });

  it("warns once per left-aligned numeric column", () => {
    const issues = run({
      columns: [
        { table: 0, column: 1, header: "Amount", cells: 3 },
        { table: 0, column: 0, header: "Zip", cells: 3 },
      ],
      numericCells: [
        { table: 0, column: 1, text: "$12.00", align: "left" },
        { table: 0, column: 1, text: "$1,240.50", align: "left" },
        { table: 0, column: 1, text: "$3.10", align: "fill" },
        { table: 0, column: 0, text: "94107", align: "left" },
        { table: 0, column: 0, text: "10001", align: "left" },
      ],
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain('"Amount"');
    expect(issues[0]?.message).toContain("left-aligned (2 of 2 cells)");
  });

  it("passes right-aligned columns and mostly-text columns", () => {
    expect(
      run({
        columns: [
          { table: 0, column: 0, header: "Total", cells: 2 },
          { table: 0, column: 1, header: "Note", cells: 5 },
        ],
        numericCells: [
          { table: 0, column: 0, text: "12", align: "right" },
          { table: 0, column: 0, text: "140", align: "right" },
          { table: 0, column: 1, text: "3", align: "left" },
          { table: 0, column: 1, text: "4", align: "left" },
        ],
      })
    ).toHaveLength(0);
  });
});
