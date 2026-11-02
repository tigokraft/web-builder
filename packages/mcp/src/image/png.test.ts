import { describe, it, expect } from "vitest";
import { encode as encodeJpeg } from "jpeg-js";
import type { DecodedImage } from "./png.js";
import {
  decodeImage,
  decodePng,
  encodePng,
  cropPng,
  downscaleIfLarger,
} from "./png.js";

describe("png", () => {
  it("crops a 10 by 10 image to its right blue half", () => {
    const width = 10;
    const height = 10;
    const data = new Uint8Array(width * height * 4);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        if (x < 5) {
          // left half: red
          data[idx] = 255;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
          data[idx + 3] = 255;
        } else {
          // right half: blue
          data[idx] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 255;
          data[idx + 3] = 255;
        }
      }
    }

    const pngBuffer = encodePng({ width, height, data });
    const cropped = cropPng(pngBuffer, { x: 0.5, width: 0.5, y: 0, height: 1 });
    const decoded = decodePng(cropped);

    expect(decoded.width).toBe(5);
    expect(decoded.height).toBe(10);

    for (let i = 0; i < decoded.data.length; i += 4) {
      expect(decoded.data[i]).toBe(0);
      expect(decoded.data[i + 1]).toBe(0);
      expect(decoded.data[i + 2]).toBe(255);
      expect(decoded.data[i + 3]).toBe(255);
    }
  });

  it("returns at least 1 by 1 for tiny crop rects", () => {
    const width = 10;
    const height = 10;
    const data = new Uint8Array(width * height * 4);
    const pngBuffer = encodePng({ width, height, data });

    const cropped = cropPng(pngBuffer, {
      x: 0.1,
      y: 0.1,
      width: 0.00001,
      height: 0.00001,
    });
    const decoded = decodePng(cropped);

    expect(decoded.width).toBeGreaterThanOrEqual(1);
    expect(decoded.height).toBeGreaterThanOrEqual(1);
  });

  it("throws BAD_REQUEST when decodePng receives non-PNG bytes", () => {
    const randomBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(() => decodePng(randomBytes)).toThrowError("Image must be a PNG");

    try {
      decodePng(randomBytes);
      expect.unreachable();
    } catch (err: unknown) {
      expect(err).toBeInstanceOf(Error);
      expect((err as { code?: string }).code).toBe("BAD_REQUEST");
      expect((err as Error).message).toBe("Image must be a PNG");
    }
  });

  it("downscales a 400 by 100 image with max 200 to 200 by 50", () => {
    const img400x100: DecodedImage = {
      width: 400,
      height: 100,
      data: new Uint8Array(400 * 100 * 4),
    };

    const downscaled = downscaleIfLarger(img400x100, 200);
    expect(downscaled.width).toBe(200);
    expect(downscaled.height).toBe(50);
    expect(downscaled.data.length).toBe(200 * 50 * 4);
  });

  it("returns image unchanged if longer side does not exceed maxSide", () => {
    const img100x50: DecodedImage = {
      width: 100,
      height: 50,
      data: new Uint8Array(100 * 50 * 4),
    };

    const unchanged = downscaleIfLarger(img100x50, 200);
    expect(unchanged).toBe(img100x50);
  });

  it("decodes and crops a JPEG image", () => {
    const width = 20;
    const height = 10;
    const data = new Uint8Array(width * height * 4);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        if (x < 10) {
          // left half: red
          data[idx] = 255;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
          data[idx + 3] = 255;
        } else {
          // right half: blue
          data[idx] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 255;
          data[idx + 3] = 255;
        }
      }
    }

    const jpegBuffer = encodeJpeg({ width, height, data }, 90).data;
    const decoded = decodeImage(jpegBuffer);
    expect(decoded.width).toBe(20);
    expect(decoded.height).toBe(10);

    const cropped = cropPng(jpegBuffer, {
      x: 0.5,
      y: 0,
      width: 0.5,
      height: 1,
    });
    const croppedDecoded = decodePng(cropped);

    expect(croppedDecoded.width).toBe(10);
    expect(croppedDecoded.height).toBe(10);

    const centreX = 5;
    const centreY = 5;
    const centreIdx = (centreY * 10 + centreX) * 4;
    const centreR = croppedDecoded.data[centreIdx] ?? 0;
    const centreB = croppedDecoded.data[centreIdx + 2] ?? 0;
    expect(centreB).toBeGreaterThan(200);
    expect(centreR).toBeLessThan(60);
  });

  it("throws BAD_REQUEST when decodeImage receives random bytes", () => {
    const randomBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(() => decodeImage(randomBytes)).toThrowError(
      "Image must be a PNG or JPEG"
    );

    try {
      decodeImage(randomBytes);
      expect.unreachable();
    } catch (err: unknown) {
      expect(err).toBeInstanceOf(Error);
      expect((err as { code?: string }).code).toBe("BAD_REQUEST");
      expect((err as Error).message).toBe("Image must be a PNG or JPEG");
    }
  });
});
