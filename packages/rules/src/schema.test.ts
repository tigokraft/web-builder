import { describe, it, expect } from "vitest";
import {
  ProjectFileSchema,
  CommentSchema,
  CommentTargetSchema,
  InspirationSchema,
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
  });
});
