import { decode as decodeJpeg } from "jpeg-js";
import { PNG } from "pngjs";

export interface DecodedImage {
  width: number;
  height: number;
  data: Uint8Array;
}

function isPng(buffer: Uint8Array): boolean {
  return (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  );
}

function isJpeg(buffer: Uint8Array): boolean {
  return (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  );
}

export function decodeImage(buffer: Uint8Array): DecodedImage {
  if (isPng(buffer)) {
    return decodePng(buffer);
  }

  if (isJpeg(buffer)) {
    try {
      const buf = Buffer.isBuffer(buffer)
        ? buffer
        : Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      const decoded = decodeJpeg(buf, { useTArray: true, formatAsRGBA: true });
      if (
        !decoded ||
        typeof decoded.width !== "number" ||
        typeof decoded.height !== "number" ||
        !decoded.data
      ) {
        const err = new Error("Image must be a PNG or JPEG");
        Object.assign(err, { code: "BAD_REQUEST" });
        throw err;
      }
      return {
        width: decoded.width,
        height: decoded.height,
        data: decoded.data,
      };
    } catch (err: unknown) {
      if (
        err instanceof Error &&
        "code" in err &&
        (err as { code: unknown }).code === "BAD_REQUEST"
      ) {
        throw err;
      }
      const badReqErr = new Error("Image must be a PNG or JPEG");
      Object.assign(badReqErr, { code: "BAD_REQUEST" });
      throw badReqErr;
    }
  }

  const err = new Error("Image must be a PNG or JPEG");
  Object.assign(err, { code: "BAD_REQUEST" });
  throw err;
}

export function decodePng(buffer: Uint8Array): DecodedImage {
  try {
    const buf = Buffer.isBuffer(buffer)
      ? buffer
      : Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    const png = PNG.sync.read(buf);
    if (!png || typeof png.width !== "number" || typeof png.height !== "number" || !png.data) {
      const err = new Error("Image must be a PNG");
      Object.assign(err, { code: "BAD_REQUEST" });
      throw err;
    }
    return {
      width: png.width,
      height: png.height,
      data: new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.byteLength),
    };
  } catch (err: unknown) {
    if (err instanceof Error && "code" in err && (err as { code: unknown }).code === "BAD_REQUEST") {
      throw err;
    }
    const badReqErr = new Error("Image must be a PNG");
    Object.assign(badReqErr, { code: "BAD_REQUEST" });
    throw badReqErr;
  }
}

export function encodePng(image: DecodedImage): Buffer {
  const png = new PNG({ width: image.width, height: image.height });
  png.data = Buffer.isBuffer(image.data)
    ? image.data
    : Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength);
  return PNG.sync.write(png);
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function cropPng(buffer: Uint8Array, rect: NormalizedRect): Buffer {
  const decoded = decodeImage(buffer);
  const { width, height, data } = decoded;

  let left = Math.floor(rect.x * width);
  let top = Math.floor(rect.y * height);
  let right = Math.ceil((rect.x + rect.width) * width);
  let bottom = Math.ceil((rect.y + rect.height) * height);

  left = Math.max(0, Math.min(width, left));
  right = Math.max(0, Math.min(width, right));
  top = Math.max(0, Math.min(height, top));
  bottom = Math.max(0, Math.min(height, bottom));

  if (right <= left) {
    if (left < width) {
      right = left + 1;
    } else {
      left = Math.max(0, width - 1);
      right = width;
    }
  }

  if (bottom <= top) {
    if (top < height) {
      bottom = top + 1;
    } else {
      top = Math.max(0, height - 1);
      bottom = height;
    }
  }

  const cropWidth = right - left;
  const cropHeight = bottom - top;
  const croppedData = new Uint8Array(cropWidth * cropHeight * 4);
  const rowBytes = cropWidth * 4;

  for (let y = 0; y < cropHeight; y++) {
    const srcRow = top + y;
    const srcOffset = (srcRow * width + left) * 4;
    const dstOffset = y * rowBytes;
    croppedData.set(data.subarray(srcOffset, srcOffset + rowBytes), dstOffset);
  }

  return encodePng({
    width: cropWidth,
    height: cropHeight,
    data: croppedData,
  });
}

export function downscaleIfLarger(
  image: DecodedImage,
  maxSide: number
): DecodedImage {
  const longerSide = Math.max(image.width, image.height);
  if (longerSide <= maxSide) {
    return image;
  }

  const scale = maxSide / longerSide;
  const newWidth = Math.max(1, Math.round(image.width * scale));
  const newHeight = Math.max(1, Math.round(image.height * scale));

  const outData = new Uint8Array(newWidth * newHeight * 4);

  for (let y = 0; y < newHeight; y++) {
    const srcY = Math.min(
      image.height - 1,
      Math.floor((y * image.height) / newHeight)
    );
    for (let x = 0; x < newWidth; x++) {
      const srcX = Math.min(
        image.width - 1,
        Math.floor((x * image.width) / newWidth)
      );
      const srcIdx = (srcY * image.width + srcX) * 4;
      const dstIdx = (y * newWidth + x) * 4;
      outData[dstIdx] = image.data[srcIdx] ?? 0;
      outData[dstIdx + 1] = image.data[srcIdx + 1] ?? 0;
      outData[dstIdx + 2] = image.data[srcIdx + 2] ?? 0;
      outData[dstIdx + 3] = image.data[srcIdx + 3] ?? 0;
    }
  }

  return {
    width: newWidth,
    height: newHeight,
    data: outData,
  };
}
