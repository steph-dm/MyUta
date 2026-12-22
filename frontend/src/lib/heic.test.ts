import { describe, expect, it, vi } from "vitest";
import { downscaleImage, isHeicFile } from "./heic";

const header = (brand: string) => {
  const b = new Uint8Array(16);
  b.set([0, 0, 0, 24], 0);
  b.set(
    [...("ftyp" + brand)].map((c) => c.charCodeAt(0)),
    4,
  );
  return b;
};

describe("isHeicFile", () => {
  it("recognises HEIC by type, extension or file header", async () => {
    expect(await isHeicFile(new File(["x"], "a.jpg", { type: "image/heic" }))).toBe(true);
    expect(await isHeicFile(new File(["x"], "IMG_0001.HEIC", { type: "" }))).toBe(true);
    expect(await isHeicFile(new File([header("heic")], "shared", { type: "" }))).toBe(true);
    expect(
      await isHeicFile(new File([header("mif1")], "shared", { type: "application/octet-stream" })),
    ).toBe(true);
  });
  it("leaves other images alone", async () => {
    expect(await isHeicFile(new File(["x"], "a.jpg", { type: "image/jpeg" }))).toBe(false);
    expect(await isHeicFile(new File([header("isom")], "video", { type: "" }))).toBe(false);
  });
});

describe("downscaleImage", () => {
  it("leaves small images unchanged", async () => {
    const small = new File([new Uint8Array(128)], "small.jpg", { type: "image/jpeg" });
    expect(await downscaleImage(small)).toBe(small);
  });

  it("downscales oversized images to JPEG within maxDimension", async () => {
    const origBitmap = globalThis.createImageBitmap;
    const drawImage = vi.fn();
    const close = vi.fn();
    globalThis.createImageBitmap = vi.fn(
      async () => ({ width: 4000, height: 3000, close }) as unknown as ImageBitmap,
    );
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ drawImage }),
          toBlob: (cb: BlobCallback, type?: string) => cb(new Blob(["scaled"], { type })),
        } as unknown as HTMLCanvasElement;
      }
      return origCreate(tag);
    });
    try {
      const large = new File([new Uint8Array(2 * 1024 * 1024)], "camera.png", {
        type: "image/png",
      });
      const out = await downscaleImage(large, { maxDimension: 2048, minBytes: 1024 });
      expect(out.type).toBe("image/jpeg");
      expect(out.name).toBe("camera.jpg");
      expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2048, 1536);
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.createImageBitmap = origBitmap;
      vi.restoreAllMocks();
    }
  });
});
