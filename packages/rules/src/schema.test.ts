import { describe, it, expect } from "vitest";
import {
  ProjectFileSchema,
  BriefSchema,
  BriefKindSchema,
  CommentSchema,
  CommentTargetSchema,
  CommentTriageSchema,
  DecisionAlternativeSchema,
  DecisionRecordSchema,
  DecisionsFileSchema,
  InspirationSchema,
  InspirationRegionSchema,
  InspirationRegionTagSchema,
  InspirationPaletteColorSchema,
  INSPIRATION_REGION_TAGS,
} from "./schema.js";

describe("schema", () => {
  describe("ProjectFileSchema and InspirationSchema", () => {
    it("parses an old-style project without the new inspiration fields", () => {
      const oldProject = {
        name: "Old Project",
        platforms: ["web"],
        stage: "inspiration",
        inspiration: [
          {
            id: "insp-1",
            kind: "url",
            source: "https://example.com",
            traits: ["clean layout", "sans-serif typography"],
          },
        ],
      };

      const result = ProjectFileSchema.safeParse(oldProject);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.name).toBe("Old Project");
        expect(result.data.inspiration[0]?.screenshots).toBeUndefined();
        expect(result.data.inspiration[0]?.capture).toBeUndefined();
        expect(result.data.inspiration[0]?.capturedAt).toBeUndefined();
        expect(result.data.inspiration[0]?.status).toBeUndefined();
        expect(result.data.inspiration[0]?.error).toBeUndefined();
      }
    });

    it("parses a project with screenshots and capture metadata", () => {
      const projectWithScreenshots = {
        name: "Project with Screenshots",
        platforms: ["web", "ios"],
        stage: "inspiration",
        inspiration: [
          {
            id: "insp-captured",
            kind: "url",
            source: "https://example.com",
            traits: ["dark mode", "high contrast"],
            screenshots: [
              {
                path: "design/inspiration/insp-captured/desktop.png",
                viewport: "desktop",
                url: "https://example.com",
              },
              {
                path: "design/inspiration/insp-captured/mobile.png",
                viewport: "mobile",
                url: "https://example.com",
              },
            ],
            capture: "design/inspiration/insp-captured.json",
            capturedAt: "2026-10-26T12:00:00.000Z",
            status: "captured",
          },
          {
            id: "insp-failed",
            kind: "url",
            source: "https://invalid.example.com",
            traits: [],
            status: "failed",
            error: "Failed to resolve host",
          },
        ],
      };

      const result = ProjectFileSchema.safeParse(projectWithScreenshots);
      expect(result.success).toBe(true);
      if (result.success) {
        const first = result.data.inspiration[0];
        expect(first?.screenshots).toHaveLength(2);
        expect(first?.screenshots?.[0]?.viewport).toBe("desktop");
        expect(first?.screenshots?.[0]?.path).toBe(
          "design/inspiration/insp-captured/desktop.png"
        );
        expect(first?.screenshots?.[1]?.viewport).toBe("mobile");
        expect(first?.capture).toBe("design/inspiration/insp-captured.json");
        expect(first?.capturedAt).toBe("2026-10-26T12:00:00.000Z");
        expect(first?.status).toBe("captured");

        const second = result.data.inspiration[1];
        expect(second?.status).toBe("failed");
        expect(second?.error).toBe("Failed to resolve host");
      }
    });

    it("rejects invalid screenshot viewport or invalid status", () => {
      const invalidViewport = {
        id: "insp-inv",
        kind: "url",
        source: "https://example.com",
        traits: [],
        screenshots: [
          {
            path: "foo.png",
            viewport: "tablet",
            url: "https://example.com",
          },
        ],
      };
      expect(InspirationSchema.safeParse(invalidViewport).success).toBe(false);

      const invalidStatus = {
        id: "insp-inv",
        kind: "url",
        source: "https://example.com",
        traits: [],
        status: "in-progress",
      };
      expect(InspirationSchema.safeParse(invalidStatus).success).toBe(false);
    });
  });

  describe("CommentTargetKindSchema and CommentSchema", () => {
    it("parses a comment targeting inspiration", () => {
      const comment = {
        id: "comment-1",
        target: {
          kind: "inspiration",
          id: "insp-captured",
          x: 120,
          y: 340,
        },
        author: "user",
        body: "Love the color palette here.",
        createdAt: "2026-10-26T12:10:00.000Z",
        resolved: false,
      };

      const result = CommentSchema.safeParse(comment);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.target.kind).toBe("inspiration");
        expect(result.data.target.id).toBe("insp-captured");
        expect(result.data.target.x).toBe(120);
        expect(result.data.target.y).toBe(340);
      }
    });

    it("parses a CommentTarget targeting inspiration", () => {
      const target = {
        kind: "inspiration",
        id: "insp-1",
      };
      const result = CommentTargetSchema.safeParse(target);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.kind).toBe("inspiration");
      }
    });

    it("parses comments with and without triage", () => {
      const baseComment = {
        id: "comment-2",
        target: { kind: "screen", id: "home" },
        author: "user",
        body: "Try a tighter grid.",
        createdAt: "2026-10-26T12:15:00.000Z",
        resolved: false,
      };

      const withoutTriage = CommentSchema.safeParse(baseComment);
      expect(withoutTriage.success).toBe(true);
      if (withoutTriage.success) {
        expect(withoutTriage.data.triage).toBeUndefined();
      }

      for (const triage of ["do", "try", "consider"] as const) {
        expect(CommentTriageSchema.safeParse(triage).success).toBe(true);
        const withTriage = CommentSchema.safeParse({ ...baseComment, triage });
        expect(withTriage.success).toBe(true);
        if (withTriage.success) {
          expect(withTriage.data.triage).toBe(triage);
        }
      }
    });

    it("fails when comment triage is invalid", () => {
      const result = CommentSchema.safeParse({
        id: "comment-3",
        target: { kind: "screen", id: "home" },
        author: "user",
        body: "Invalid triage",
        createdAt: "2026-10-26T12:15:00.000Z",
        resolved: false,
        triage: "must",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("Inspiration regions and palette", () => {
    it("parses a valid region", () => {
      const validRegion = {
        id: "reg-1",
        image: "design/inspiration/insp-1/desktop.png",
        tag: "hero",
        note: "Hero banner area",
        x: 0.1,
        y: 0.2,
        width: 0.5,
        height: 0.4,
      };

      const result = InspirationRegionSchema.safeParse(validRegion);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.id).toBe("reg-1");
        expect(result.data.image).toBe("design/inspiration/insp-1/desktop.png");
        expect(result.data.tag).toBe("hero");
        expect(result.data.note).toBe("Hero banner area");
        expect(result.data.x).toBe(0.1);
        expect(result.data.y).toBe(0.2);
        expect(result.data.width).toBe(0.5);
        expect(result.data.height).toBe(0.4);
      }
    });

    it("parses each tag value", () => {
      expect(INSPIRATION_REGION_TAGS).toEqual([
        "nav",
        "hero",
        "card",
        "footer",
        "form",
        "button",
        "typography",
        "color",
        "layout",
        "other",
      ]);

      for (const tag of INSPIRATION_REGION_TAGS) {
        const tagResult = InspirationRegionTagSchema.safeParse(tag);
        expect(tagResult.success).toBe(true);
        if (tagResult.success) {
          expect(tagResult.data).toBe(tag);
        }

        const regionResult = InspirationRegionSchema.safeParse({
          id: `reg-${tag}`,
          image: "image.png",
          tag,
          x: 0,
          y: 0,
          width: 0.5,
          height: 0.5,
        });
        expect(regionResult.success).toBe(true);
      }
    });

    it("fails when an unknown tag is provided", () => {
      const tagResult = InspirationRegionTagSchema.safeParse("sidebar");
      expect(tagResult.success).toBe(false);

      const regionResult = InspirationRegionSchema.safeParse({
        id: "reg-1",
        image: "image.png",
        tag: "sidebar",
        x: 0,
        y: 0,
        width: 0.5,
        height: 0.5,
      });
      expect(regionResult.success).toBe(false);
    });

    it("fails with inside-the-image message when x is 0.8 and width is 0.3", () => {
      const result = InspirationRegionSchema.safeParse({
        id: "reg-1",
        image: "image.png",
        tag: "hero",
        x: 0.8,
        y: 0.1,
        width: 0.3,
        height: 0.2,
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        const messages = result.error.issues.map((i) => i.message);
        expect(messages).toContain("Region must stay inside the image");
      }
    });

    it("fails when width is 0", () => {
      const result = InspirationRegionSchema.safeParse({
        id: "reg-1",
        image: "image.png",
        tag: "hero",
        x: 0,
        y: 0,
        width: 0,
        height: 0.5,
      });
      expect(result.success).toBe(false);
    });

    it("parses an inspiration item without regions and palette (backward compatible)", () => {
      const itemWithoutNewFields = {
        id: "insp-legacy",
        kind: "url",
        source: "https://example.com",
        traits: ["clean layout"],
      };

      const result = InspirationSchema.safeParse(itemWithoutNewFields);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.regions).toBeUndefined();
        expect(result.data.palette).toBeUndefined();
      }
    });

    it("parses an inspiration item with regions and palette", () => {
      const itemWithRegionsAndPalette = {
        id: "insp-full",
        kind: "image",
        source: "design/inspiration/insp-1/desktop.png",
        traits: ["minimal", "dark mode"],
        regions: [
          {
            id: "reg-1",
            image: "design/inspiration/insp-1/desktop.png",
            tag: "nav",
            note: "Header navigation",
            x: 0,
            y: 0,
            width: 1,
            height: 0.1,
          },
          {
            id: "reg-2",
            image: "design/inspiration/insp-1/desktop.png",
            tag: "hero",
            x: 0,
            y: 0.1,
            width: 1,
            height: 0.5,
          },
        ],
        palette: [
          { hex: "#000000", share: 0.5 },
          { hex: "#ffffff", share: 0.3 },
          { hex: "#3b82f6", share: 0.2 },
        ],
      };

      const result = InspirationSchema.safeParse(itemWithRegionsAndPalette);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.regions).toHaveLength(2);
        expect(result.data.regions?.[0]?.id).toBe("reg-1");
        expect(result.data.regions?.[0]?.tag).toBe("nav");
        expect(result.data.regions?.[0]?.note).toBe("Header navigation");
        expect(result.data.palette).toHaveLength(3);
        expect(result.data.palette?.[0]?.hex).toBe("#000000");
        expect(result.data.palette?.[0]?.share).toBe(0.5);
      }
    });

    it("fails when an uppercase hex color is provided", () => {
      const uppercasePalette = {
        hex: "#FFFFFF",
        share: 0.5,
      };
      const result = InspirationPaletteColorSchema.safeParse(uppercasePalette);
      expect(result.success).toBe(false);

      const itemWithUppercaseHex = {
        id: "insp-upper-hex",
        kind: "image",
        source: "desktop.png",
        traits: [],
        palette: [{ hex: "#AABBCC", share: 0.5 }],
      };
      expect(InspirationSchema.safeParse(itemWithUppercaseHex).success).toBe(
        false
      );
    });
  });

  describe("BriefSchema and ProjectFileSchema brief", () => {
    it("parses ProjectFileSchema without brief", () => {
      const projectWithoutBrief = {
        name: "Old Project",
        platforms: ["web"],
        stage: "brief",
        inspiration: [],
      };
      const result = ProjectFileSchema.safeParse(projectWithoutBrief);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.brief).toBeUndefined();
      }
    });

    it("parses ProjectFileSchema with a brief and fills facts and people with empty arrays", () => {
      const projectWithBrief = {
        name: "Project With Brief",
        platforms: ["web"],
        stage: "brief",
        inspiration: [],
        brief: {
          kind: "software",
        },
      };
      const result = ProjectFileSchema.safeParse(projectWithBrief);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.brief).toBeDefined();
        expect(result.data.brief?.kind).toBe("software");
        expect(result.data.brief?.facts).toEqual([]);
        expect(result.data.brief?.people).toEqual([]);
        expect(result.data.brief?.trade).toBeUndefined();
        expect(result.data.brief?.audience).toBeUndefined();
      }
    });

    it("parses ProjectFileSchema with a complete brief", () => {
      const projectWithFullBrief = {
        name: "Place Project",
        platforms: ["web"],
        stage: "brief",
        inspiration: [],
        brief: {
          kind: "place",
          trade: "cafe",
          audience: "coffee drinkers",
          facts: ["open 7am-4pm", "single origin only"],
          people: ["Maya", "Leo"],
        },
      };
      const result = ProjectFileSchema.safeParse(projectWithFullBrief);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.brief?.kind).toBe("place");
        expect(result.data.brief?.trade).toBe("cafe");
        expect(result.data.brief?.audience).toBe("coffee drinkers");
        expect(result.data.brief?.facts).toEqual([
          "open 7am-4pm",
          "single origin only",
        ]);
        expect(result.data.brief?.people).toEqual(["Maya", "Leo"]);
      }
    });

    it("rejects an unknown kind in ProjectFileSchema brief", () => {
      const projectWithUnknownKind = {
        name: "Invalid Brief",
        platforms: ["web"],
        stage: "brief",
        inspiration: [],
        brief: {
          kind: "restaurant",
        },
      };
      const result = ProjectFileSchema.safeParse(projectWithUnknownKind);
      expect(result.success).toBe(false);
    });

    it("validates BriefKindSchema enum options", () => {
      for (const kind of ["software", "product", "service", "place", "game"]) {
        expect(BriefKindSchema.safeParse(kind).success).toBe(true);
      }
      expect(BriefKindSchema.safeParse("automobile").success).toBe(false);
      expect(BriefKindSchema.safeParse("").success).toBe(false);
    });

    it("parses an old brief with only kind and has no new keys", () => {
      const result = BriefSchema.safeParse({ kind: "software" });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.kind).toBe("software");
        expect(result.data.facts).toEqual([]);
        expect(result.data.people).toEqual([]);
        expect("onlyness" in result.data).toBe(false);
        expect("thisNotThat" in result.data).toBe(false);
        expect("antiReferences" in result.data).toBe(false);
        expect("gutTest" in result.data).toBe(false);
      }
    });

    it("parses a full brief with all creative-intake fields", () => {
      const fullBrief = {
        kind: "service",
        trade: "architecture studio",
        audience: "public cultural institutions",
        facts: ["founded 2018", "14 completed museums"],
        people: ["Elena"],
        onlyness: "The only civic studio pairing mass timber with passive cooling",
        thisNotThat: [
          {
            trait: "confident",
            isThis: "measured proportions and clear typography",
            notThat: "oversized display slogans and neon gradients",
          },
          {
            trait: "tactile",
            isThis: "warm paper grain and crisp hairlines",
            notThat: "glossy 3D glass cards",
          },
        ],
        antiReferences: [
          {
            label: "Generic SaaS template",
            forbiddenTraits: ["purple gradient hero", "floating dashboard mockup"],
            rationale: "Erases physical architectural craft",
          },
          {
            label: "Brutalist manifesto blog",
          },
        ],
        gutTest: {
          items: [
            {
              refId: "ref-1",
              score: 5,
              traits: ["editorial grid", "restrained palette"],
            },
            {
              refId: "ref-2",
              score: 1,
            },
          ],
          contradictions: ["Scored dense tables 5 while rejecting data-heavy UI"],
        },
      };

      const result = BriefSchema.safeParse(fullBrief);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.onlyness).toBe(
          "The only civic studio pairing mass timber with passive cooling"
        );
        expect(result.data.thisNotThat).toHaveLength(2);
        expect(result.data.thisNotThat?.[0]?.trait).toBe("confident");
        expect(result.data.antiReferences).toHaveLength(2);
        expect(result.data.antiReferences?.[1]?.forbiddenTraits).toEqual([]);
        expect(result.data.antiReferences?.[1]?.rationale).toBeUndefined();
        expect(result.data.gutTest?.items).toHaveLength(2);
        expect(result.data.gutTest?.items[1]?.traits).toEqual([]);
        expect(result.data.gutTest?.contradictions).toEqual([
          "Scored dense tables 5 while rejecting data-heavy UI",
        ]);
      }
    });

    it("fails when a gut test score is 6", () => {
      const result = BriefSchema.safeParse({
        kind: "product",
        gutTest: {
          items: [{ refId: "ref-1", score: 6 }],
        },
      });
      expect(result.success).toBe(false);
    });

    it("fails when thisNotThat has 6 entries", () => {
      const result = BriefSchema.safeParse({
        kind: "product",
        thisNotThat: Array.from({ length: 6 }, (_, i) => ({
          trait: `trait-${i}`,
          isThis: `this-${i}`,
          notThat: `that-${i}`,
        })),
      });
      expect(result.success).toBe(false);
    });
  });

  describe("DecisionRecordSchema and DecisionsFileSchema", () => {
    const validDecision = {
      id: "ddr-1",
      title: "Use warm paper background",
      context: "Need high readability without stark white glare.",
      decision: "Set surface.canvas to #f7f4ef.",
      alternatives: [
        { option: "Pure white #ffffff", whyRejected: "Too harsh for long reading." },
        { option: "Dark charcoal #141414", whyRejected: "Conflicts with editorial print brief." },
      ],
      createdAt: "2026-10-26T12:20:00.000Z",
    };

    it("parses a valid DDR with defaults", () => {
      const result = DecisionRecordSchema.safeParse(validDecision);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.consequences).toEqual([]);
        expect(result.data.nodes).toEqual([]);
        expect(result.data.commentIds).toEqual([]);
        expect(result.data.status).toBe("accepted");
        expect(result.data.supersededBy).toBeUndefined();
      }
    });

    it("fails when a DDR has fewer than two alternatives", () => {
      const result = DecisionRecordSchema.safeParse({
        ...validDecision,
        alternatives: [
          { option: "Pure white #ffffff", whyRejected: "Too harsh." },
        ],
      });
      expect(result.success).toBe(false);
    });

    it("fails when a DDR has duplicate alternatives after trim and lowercase", () => {
      const result = DecisionRecordSchema.safeParse({
        ...validDecision,
        alternatives: [
          { option: "Pure White", whyRejected: "Too harsh." },
          { option: "  pure white ", whyRejected: "Still too harsh." },
        ],
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        const messages = result.error.issues.map((i) => i.message);
        expect(messages).toContain("Rejected alternatives must be distinct");
      }
    });

    it("parses DecisionsFileSchema version 1 with no decisions", () => {
      const result = DecisionsFileSchema.safeParse({ version: 1 });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.version).toBe(1);
        expect(result.data.decisions).toEqual([]);
      }
    });
  });
});
