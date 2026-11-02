import { describe, it, expect } from "vitest";
import {
  rectFromDrag,
  toPercentStyle,
  newRegionId,
  isLikelyUrl,
  urlsFromText,
} from "./regions";

describe("rectFromDrag", () => {
  const box = { left: 100, top: 50, width: 200, height: 100 };

  it("handles a normal drag from top-left to bottom-right", () => {
    const start = { x: 120, y: 60 }; // (120-100)/200 = 0.1, (60-50)/100 = 0.1
    const end = { x: 180, y: 90 }; // (180-100)/200 = 0.4, (90-50)/100 = 0.4
    const rect = rectFromDrag(start, end, box);
    expect(rect).toEqual({
      x: 0.1,
      y: 0.1,
      width: 0.3,
      height: 0.3,
    });
  });

  it("handles reversed drag from bottom-right to top-left", () => {
    const start = { x: 180, y: 90 };
    const end = { x: 120, y: 60 };
    const rect = rectFromDrag(start, end, box);
    expect(rect).toEqual({
      x: 0.1,
      y: 0.1,
      width: 0.3,
      height: 0.3,
    });
  });

  it("handles reversed drag from bottom-left to top-right", () => {
    const start = { x: 120, y: 90 };
    const end = { x: 180, y: 60 };
    const rect = rectFromDrag(start, end, box);
    expect(rect).toEqual({
      x: 0.1,
      y: 0.1,
      width: 0.3,
      height: 0.3,
    });
  });

  it("handles reversed drag from top-right to bottom-left", () => {
    const start = { x: 180, y: 60 };
    const end = { x: 120, y: 90 };
    const rect = rectFromDrag(start, end, box);
    expect(rect).toEqual({
      x: 0.1,
      y: 0.1,
      width: 0.3,
      height: 0.3,
    });
  });

  it("clamps coordinates when dragging beyond box boundaries", () => {
    const start = { x: 50, y: 20 }; // outside top-left
    const end = { x: 350, y: 180 }; // outside bottom-right
    const rect = rectFromDrag(start, end, box);
    expect(rect).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
  });

  it("clamps coordinates when drag starts inside and ends outside", () => {
    const start = { x: 150, y: 75 }; // x = 0.25, y = 0.25
    const end = { x: 400, y: 200 }; // clamps to 1.0, 1.0
    const rect = rectFromDrag(start, end, box);
    expect(rect).toEqual({
      x: 0.25,
      y: 0.25,
      width: 0.75,
      height: 0.75,
    });
  });

  it("returns null when width is under 1 percent of the image", () => {
    const start = { x: 120, y: 60 };
    // dx = 1px on 200px width = 0.005 (0.5% < 1%)
    const end = { x: 121, y: 90 };
    const rect = rectFromDrag(start, end, box);
    expect(rect).toBeNull();
  });

  it("returns null when height is under 1 percent of the image", () => {
    const start = { x: 120, y: 60 };
    // dy = 0.5px on 100px height = 0.005 (0.5% < 1%)
    const end = { x: 160, y: 60.5 };
    const rect = rectFromDrag(start, end, box);
    expect(rect).toBeNull();
  });

  it("returns null when there is no drag movement (click in place)", () => {
    const start = { x: 120, y: 60 };
    const end = { x: 120, y: 60 };
    const rect = rectFromDrag(start, end, box);
    expect(rect).toBeNull();
  });

  it("accepts exactly 1 percent width and height", () => {
    const start = { x: 100, y: 50 };
    // dx = 2px on 200px width = 0.01; dy = 1px on 100px height = 0.01
    const end = { x: 102, y: 51 };
    const rect = rectFromDrag(start, end, box);
    expect(rect).toEqual({
      x: 0,
      y: 0,
      width: 0.01,
      height: 0.01,
    });
  });

  it("supports clientX and clientY properties on points", () => {
    const start = { clientX: 120, clientY: 60 };
    const end = { clientX: 180, clientY: 90 };
    const rect = rectFromDrag(start, end, box);
    expect(rect).toEqual({
      x: 0.1,
      y: 0.1,
      width: 0.3,
      height: 0.3,
    });
  });

  it("returns null for non-positive box dimensions", () => {
    expect(rectFromDrag({ x: 0, y: 0 }, { x: 10, y: 10 }, { left: 0, top: 0, width: 0, height: 100 })).toBeNull();
    expect(rectFromDrag({ x: 0, y: 0 }, { x: 10, y: 10 }, { left: 0, top: 0, width: 100, height: -10 })).toBeNull();
  });
});

describe("toPercentStyle", () => {
  it("formats rect as percentage CSS declarations", () => {
    const rect = { x: 0.1, y: 0.25, width: 0.5, height: 0.3 };
    const style = toPercentStyle(rect);
    expect(style).toBe("left: 10%; top: 25%; width: 50%; height: 30%;");
  });

  it("handles 0 and 1 values", () => {
    const rect = { x: 0, y: 0, width: 1, height: 1 };
    const style = toPercentStyle(rect);
    expect(style).toBe("left: 0%; top: 0%; width: 100%; height: 100%;");
  });
});

describe("newRegionId", () => {
  it("returns r1 for an empty list", () => {
    expect(newRegionId([])).toBe("r1");
  });

  it("returns r3 when r1 and r2 exist", () => {
    expect(newRegionId(["r1", "r2"])).toBe("r3");
  });

  it("fills the first unused gap", () => {
    expect(newRegionId(["r1", "r3"])).toBe("r2");
    expect(newRegionId(["r2", "r3"])).toBe("r1");
  });

  it("ignores non-standard IDs and finds the next rN", () => {
    expect(newRegionId(["custom-1", "r1"])).toBe("r2");
  });
});

describe("isLikelyUrl", () => {
  it("returns true for valid http and https URLs", () => {
    expect(isLikelyUrl("http://example.com")).toBe(true);
    expect(isLikelyUrl("https://example.com/path?foo=bar#hash")).toBe(true);
  });

  it("ignores leading and trailing whitespace", () => {
    expect(isLikelyUrl("   https://example.com   ")).toBe(true);
  });

  it("returns false for URLs containing whitespace", () => {
    expect(isLikelyUrl("https://example.com with spaces")).toBe(false);
    expect(isLikelyUrl("https:// example.com")).toBe(false);
  });

  it("returns false for unsupported schemes and non-URLs", () => {
    expect(isLikelyUrl("ftp://example.com")).toBe(false);
    expect(isLikelyUrl("mailto:test@example.com")).toBe(false);
    expect(isLikelyUrl("just some text")).toBe(false);
    expect(isLikelyUrl("")).toBe(false);
    expect(isLikelyUrl("   ")).toBe(false);
  });
});

describe("urlsFromText", () => {
  it("extracts multiple URLs across newlines", () => {
    const text = "https://example.com\nhttp://other.org/page";
    expect(urlsFromText(text)).toEqual([
      "https://example.com",
      "http://other.org/page",
    ]);
  });

  it("handles CRLF newlines", () => {
    const text = "https://example.com\r\nhttps://second.com\r\n";
    expect(urlsFromText(text)).toEqual([
      "https://example.com",
      "https://second.com",
    ]);
  });

  it("ignores lines starting with # (text/uri-list comments)", () => {
    const text = "# comment 1\nhttps://example.com\n# comment 2\nhttps://test.com";
    expect(urlsFromText(text)).toEqual([
      "https://example.com",
      "https://test.com",
    ]);
  });

  it("ignores empty lines and non-URL text", () => {
    const text = "\nhttps://example.com\n\nnot a url\nhttps://other.com\n";
    expect(urlsFromText(text)).toEqual([
      "https://example.com",
      "https://other.com",
    ]);
  });

  it("deduplicates URLs while preserving original order", () => {
    const text = "https://a.com\nhttps://b.com\nhttps://a.com\nhttps://c.com\nhttps://b.com";
    expect(urlsFromText(text)).toEqual([
      "https://a.com",
      "https://b.com",
      "https://c.com",
    ]);
  });
});
