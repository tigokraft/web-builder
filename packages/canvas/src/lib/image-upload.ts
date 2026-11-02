export interface PngBase64Result {
  fileName: string;
  dataBase64: string;
}

const MAX_SIDE = 4096;

/**
 * Decodes an image File or Blob with createImageBitmap, draws it onto a canvas
 * scaled so the longer side is at most 4096 pixels, exports PNG, and returns the
 * base64 string without data URL prefix plus a file name ending in .png derived
 * from the original name (or "pasted-image.png").
 */
export async function fileToPngBase64(
  fileOrBlob: File | Blob
): Promise<PngBase64Result> {
  const bitmap = await createImageBitmap(fileOrBlob);
  try {
    const w = bitmap.width;
    const h = bitmap.height;
    let destWidth = w;
    let destHeight = h;

    if (w > MAX_SIDE || h > MAX_SIDE) {
      if (w >= h) {
        const scale = MAX_SIDE / w;
        destWidth = MAX_SIDE;
        destHeight = Math.max(1, Math.round(h * scale));
      } else {
        const scale = MAX_SIDE / h;
        destWidth = Math.max(1, Math.round(w * scale));
        destHeight = MAX_SIDE;
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = destWidth;
    canvas.height = destHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not get 2d canvas context");
    }

    ctx.drawImage(bitmap, 0, 0, destWidth, destHeight);

    const dataUrl = canvas.toDataURL("image/png");
    const commaIndex = dataUrl.indexOf(",");
    const dataBase64 = commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;

    let fileName = "pasted-image.png";
    if (
      "name" in fileOrBlob &&
      typeof fileOrBlob.name === "string" &&
      fileOrBlob.name.trim()
    ) {
      const base = fileOrBlob.name.trim().replace(/\.[^/.]+$/, "");
      fileName = `${base || "image"}.png`;
    }

    return {
      fileName,
      dataBase64,
    };
  } finally {
    bitmap.close?.();
  }
}
