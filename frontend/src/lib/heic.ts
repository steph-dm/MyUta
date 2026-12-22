/**
 * HEIC/HEIF photos (the default camera format on many phones) cannot be read by the
 * score reader or shown by most browsers, so they are converted to JPEG in the browser.
 * The converter (libheif compiled to WebAssembly, ~3 MB) is only downloaded when a HEIC
 * photo is actually attached.
 */
const HEIF_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
]);

/** True for HEIC/HEIF by MIME type, file name or the file's "ftyp" header (type is sometimes empty). */
export async function isHeicFile(file: Blob & { name?: string }): Promise<boolean> {
  if (/^image\/hei[cf](-sequence)?$/i.test(file.type)) return true;
  if (file.name && /\.hei[cf]$/i.test(file.name)) return true;
  if (file.type && file.type !== "application/octet-stream") return false;
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = String.fromCharCode(...head);
  return ascii.slice(4, 8) === "ftyp" && HEIF_BRANDS.has(ascii.slice(8, 12));
}

/** Converts a HEIC/HEIF photo to a JPEG file with the same base name. */
export async function heicToJpeg(file: File): Promise<File> {
  const { heicTo } = await import("heic-to/csp");
  const blob = await heicTo({ blob: file, type: "image/jpeg", quality: 0.9 });
  const name = (file.name || "photo").replace(/\.(heic|heif)$/i, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
}

export interface DownscaleOptions {
  maxDimension?: number;
  minBytes?: number;
  quality?: number;
}

const DEFAULT_MAX_DIMENSION = 2048;
const DEFAULT_MIN_DOWNSCALE_BYTES = 1.5 * 1024 * 1024;
const DEFAULT_JPEG_QUALITY = 0.85;

/**
 * Downscales large raster images to JPEG in the browser before OCR upload.
 * Returns the original file when already small or when Canvas/ImageBitmap is unavailable.
 */
export async function downscaleImage(file: File, options: DownscaleOptions = {}): Promise<File> {
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const minBytes = options.minBytes ?? DEFAULT_MIN_DOWNSCALE_BYTES;
  const quality = options.quality ?? DEFAULT_JPEG_QUALITY;
  if (file.size <= minBytes) return file;
  if (typeof globalThis.createImageBitmap !== "function" || typeof document === "undefined") {
    return file;
  }
  const bitmap = await globalThis.createImageBitmap(file);
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = longest > maxDimension ? maxDimension / longest : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (!blob) return file;
    const base = (file.name || "photo").replace(/\.[a-z0-9]+$/i, "");
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } finally {
    bitmap.close();
  }
}
