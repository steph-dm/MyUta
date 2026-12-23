import { afterEach, describe, expect, it, vi } from "vitest";
import { EXTRACT_REVIEW } from "@/graphql/reviews";
import { sessionEvents } from "./apollo";
import { UploadError } from "./errors";
import { uploadMutation } from "./upload";

const sampleFile = () => new File(["x"], "shot.png", { type: "image/png" });

describe("uploadMutation session and HTTP error handling", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits session expired on GraphQL UNAUTHENTICATED", async () => {
    const expired = vi.fn();
    const off = sessionEvents.on("expired", expired);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          errors: [{ message: "unauth", extensions: { code: "UNAUTHENTICATED" } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    try {
      await expect(uploadMutation(EXTRACT_REVIEW, {}, "image", sampleFile())).rejects.toThrow(
        UploadError,
      );
      expect(expired).toHaveBeenCalledTimes(1);
    } finally {
      off();
    }
  });

  it("maps HTTP 413 without JSON body to PAYLOAD_TOO_LARGE using server maxUploadBytes", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Too Large", { status: 413 }));
    const customMax = 5 * 1024 * 1024;
    try {
      await uploadMutation(EXTRACT_REVIEW, {}, "image", sampleFile(), customMax);
      expect.unreachable("should reject");
    } catch (err) {
      expect(err).toBeInstanceOf(UploadError);
      expect((err as UploadError).errors[0]?.extensions?.code).toBe("PAYLOAD_TOO_LARGE");
      expect((err as UploadError).errors[0]?.extensions?.maxBytes).toBe(customMax);
    }
  });

  it("reports HTTP 503 and a lost connection once, to the dialog that sent the file", async () => {
    const unavailable = vi.fn();
    const off = sessionEvents.on("unavailable", unavailable);
    const failure = () =>
      uploadMutation(EXTRACT_REVIEW, {}, "image", sampleFile()).then(
        () => expect.unreachable("should reject"),
        (e: UploadError) => e.errors[0]?.extensions?.code,
      );
    try {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("", { status: 503 }));
      expect(await failure()).toBe("SERVICE_UNAVAILABLE");
      vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("Failed to fetch"));
      expect(await failure()).toBe("NETWORK_ERROR");
      expect(unavailable).not.toHaveBeenCalled();
    } finally {
      off();
    }
  });
});
