import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MockedResponse } from "@apollo/client/testing";
import { ARTIST_OPTIONS, ARTIST_SONG_OPTIONS } from "@/graphql/library";
import { renderWithProviders } from "@/test/utils";
import LogReviewDialog from "./LogReviewDialog";

const ocrResult = {
  __typename: "ExtractedReview",
  songTitle: "アイドル",
  artistName: "ＹＯＡＳＯＢＩ",
  songTitleAlt: null,
  artistNameAlt: null,
  score: 91.23456,
  date: "2026-11-20",
  machineType: "KSTAGE",
  notes: null,
  genres: ["ANIME"],
  issues: [],
  details: null,
};

vi.mock("@/lib/heic", async (orig) => ({
  ...(await orig<typeof import("@/lib/heic")>()),
  heicToJpeg: vi.fn(
    async (f: File) =>
      new File(["jpeg"], f.name.replace(/\.heic$/i, ".jpg"), { type: "image/jpeg" }),
  ),
}));

vi.mock("@/lib/upload", () => ({
  uploadMutation: vi.fn(async () => ({ extractReviewFromImage: ocrResult })),
}));

const artistsMock: MockedResponse = {
  request: { query: ARTIST_OPTIONS, variables: { search: "ＹＯＡＳＯＢＩ" } },
  result: {
    data: {
      artists: {
        __typename: "ArtistPage",
        items: [{ __typename: "Artist", id: "a1", name: "YOASOBI", songCount: 1 }],
      },
    },
  },
};
const songsMock = (songs: { id: string; title: string }[]): MockedResponse => ({
  request: { query: ARTIST_SONG_OPTIONS, variables: { id: "a1" } },
  result: {
    data: {
      artist: {
        __typename: "Artist",
        id: "a1",
        songs: songs.map((s) => ({
          __typename: "Song",
          ...s,
          genres: ["ANIME"],
          youtubeUrl: null,
          generatedYoutube: false,
        })),
      },
    },
  },
  maxUsageCount: 5,
});

async function readScreenshot() {
  const { uploadMutation } = await import("@/lib/upload");
  vi.mocked(uploadMutation).mockClear();
  const input = document.querySelector<HTMLInputElement>('input[type="file"]:not([capture])')!;
  fireEvent.change(input, {
    target: { files: [new File(["\x89PNG"], "shot.png", { type: "image/png" })] },
  });
  const send = await screen.findByRole("button", { name: "Send to Anthropic to read" });
  expect(uploadMutation).not.toHaveBeenCalled();
  fireEvent.click(send);
}

describe("LogReviewDialog screenshot import", () => {
  it("keeps the song when the artist already exists (FE-01) and matches across width", async () => {
    renderWithProviders(<LogReviewDialog open onOpenChange={() => undefined} />, [
      artistsMock,
      songsMock([{ id: "s1", title: "アイドル" }]),
    ]);
    await screen.findByText("Read from photo");
    await readScreenshot();
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Song" })).toHaveTextContent("アイドル"),
    );
    expect(screen.getByRole("combobox", { name: "Artist" })).toHaveTextContent("YOASOBI");
    // existing song: no "New" badge and no new-song fields
    expect(screen.getByRole("combobox", { name: "Song" })).not.toHaveTextContent("New");
    expect(screen.queryByText("Genres")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Score (0–100)")).toHaveValue(91.235);
    expect(screen.getByRole("radio", { name: "K-STAGE" })).toHaveAttribute("aria-checked", "true");
  });

  it("offers a new song under the existing artist when the title is unknown", async () => {
    renderWithProviders(<LogReviewDialog open onOpenChange={() => undefined} />, [
      artistsMock,
      songsMock([{ id: "s2", title: "夜に駆ける" }]),
    ]);
    await screen.findByText("Read from photo");
    await readScreenshot();
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Song" })).toHaveTextContent("アイドル"),
    );
    expect(screen.getByRole("combobox", { name: "Song" })).toHaveTextContent("New");
    expect(screen.getByRole("combobox", { name: "Artist" })).not.toHaveTextContent("New");
    expect(screen.getByText("Genres")).toBeInTheDocument();
  });

  it("validates before sending", async () => {
    renderWithProviders(<LogReviewDialog open onOpenChange={() => undefined} />);
    fireEvent.click(await screen.findByRole("button", { name: "Save take" }));
    expect(await screen.findByText("Choose or add an artist.")).toBeInTheDocument();
    expect(screen.getByText("Enter a score between 0 and 100.")).toBeInTheDocument();
  });

  it("does not overwrite a manual artist selection made while OCR is in flight", async () => {
    const { uploadMutation } = await import("@/lib/upload");
    let resolveOcr!: (value: { extractReviewFromImage: typeof ocrResult }) => void;
    vi.mocked(uploadMutation).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOcr = resolve;
        }),
    );

    renderWithProviders(<LogReviewDialog open onOpenChange={() => undefined} />, [
      artistsMock,
      songsMock([{ id: "s1", title: "アイドル" }]),
    ]);
    await screen.findByText("Read from photo");
    const input = document.querySelector<HTMLInputElement>('input[type="file"]:not([capture])')!;
    fireEvent.change(input, {
      target: { files: [new File(["\x89PNG"], "shot.png", { type: "image/png" })] },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Send to Anthropic to read" }));

    // While OCR is pending, the user manually chooses a different artist.
    fireEvent.click(screen.getByRole("combobox", { name: "Artist" }));
    const search = await screen.findByPlaceholderText(/search|artist/i);
    fireEvent.change(search, { target: { value: "Ado" } });
    fireEvent.click(await screen.findByRole("option", { name: /Ado/i }));
    expect(screen.getByRole("combobox", { name: "Artist" })).toHaveTextContent("Ado");

    // Now OCR resolves: score populates, but manually selected artist stays "Ado".
    resolveOcr({ extractReviewFromImage: ocrResult });
    await waitFor(() => expect(screen.getByLabelText("Score (0–100)")).toHaveValue(91.235));
    expect(screen.getByRole("combobox", { name: "Artist" })).toHaveTextContent("Ado");
  });

  it("keeps extracted OCR result even when library matching query fails", async () => {
    const failingArtistsMock: MockedResponse = {
      request: { query: ARTIST_OPTIONS, variables: { search: "ＹＯＡＳＯＢＩ" } },
      error: new Error("Library search unavailable"),
    };
    renderWithProviders(<LogReviewDialog open onOpenChange={() => undefined} />, [
      failingArtistsMock,
    ]);
    await screen.findByText("Read from photo");
    await readScreenshot();
    await waitFor(() => expect(screen.getByLabelText("Score (0–100)")).toHaveValue(91.235));
    expect(screen.getByRole("combobox", { name: "Artist" })).toHaveTextContent("ＹＯＡＳＯＢＩ");
    expect(screen.getByRole("combobox", { name: "Song" })).toHaveTextContent("アイドル");
    expect(screen.getByRole("button", { name: "Resend to Anthropic" })).toBeInTheDocument();
  });
});

describe("LogReviewDialog with a photo from the Share menu", () => {
  it("shows the shared photo as an attachment and reads it only when asked", async () => {
    const { uploadMutation } = await import("@/lib/upload");
    vi.mocked(uploadMutation).mockClear();
    const shared = new File([new Uint8Array([0x89, 0x50])], "Screenshot_20261121.png", {
      type: "image/png",
    });
    renderWithProviders(
      <LogReviewDialog open onOpenChange={() => undefined} initialImage={shared} />,
      [artistsMock, songsMock([{ id: "s1", title: "アイドル" }])],
    );
    const group = await screen.findByRole("group", { name: "Result photo" });
    expect(group).toHaveTextContent("Screenshot_20261121.png");
    expect(group).toHaveTextContent("Check the shared photo");
    expect(
      screen.getByRole("img", { name: "Preview of Screenshot_20261121.png" }),
    ).toBeInTheDocument();
    expect(uploadMutation).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Send to Anthropic to read" }));
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Song" })).toHaveTextContent("アイドル"),
    );
    expect(vi.mocked(uploadMutation).mock.calls[0]![3]).toBe(shared);
    expect(screen.getByRole("button", { name: "Resend to Anthropic" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    expect(screen.queryByRole("group", { name: "Result photo" })).not.toBeInTheDocument();
  });

  it("explains when the photo is too large to read", async () => {
    const big = new File([new Uint8Array(11 * 1024 * 1024)], "huge.jpg", { type: "image/jpeg" });
    renderWithProviders(<LogReviewDialog open onOpenChange={() => undefined} initialImage={big} />);
    expect(await screen.findByText(/larger than 10 MB/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Send to Anthropic to read" }),
    ).not.toBeInTheDocument();
  });
});

describe("HEIC photos", () => {
  it("converts a shared HEIC photo to JPEG before attaching it", async () => {
    const { heicToJpeg } = await import("@/lib/heic");
    const heic = new File(["heic"], "IMG_1234.HEIC", { type: "image/heic" });
    renderWithProviders(
      <LogReviewDialog open onOpenChange={() => undefined} initialImage={heic} />,
    );
    const group = await screen.findByRole("group", { name: "Result photo" });
    await waitFor(() => expect(group).toHaveTextContent("IMG_1234.jpg"));
    expect(heicToJpeg).toHaveBeenCalledWith(heic);
    expect(screen.getByRole("button", { name: "Send to Anthropic to read" })).toBeInTheDocument();
  });

  it("surfaces HEIC decode error cause in role=alert with Retry button", async () => {
    const { heicToJpeg } = await import("@/lib/heic");
    vi.mocked(heicToJpeg).mockRejectedValueOnce(new Error("libheif decode boom"));
    vi.mocked(heicToJpeg).mockResolvedValueOnce(
      new File(["jpeg"], "IMG_9999.jpg", { type: "image/jpeg" }),
    );
    const heic = new File(["heic"], "IMG_9999.HEIC", { type: "image/heic" });
    renderWithProviders(
      <LogReviewDialog open onOpenChange={() => undefined} initialImage={heic} />,
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("libheif decode boom");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    const group = await screen.findByRole("group", { name: "Result photo" });
    await waitFor(() => expect(group).toHaveTextContent("IMG_9999.jpg"));
    expect(screen.getByRole("button", { name: "Send to Anthropic to read" })).toBeInTheDocument();
  });
});
