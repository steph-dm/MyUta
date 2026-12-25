import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MockedResponse } from "@apollo/client/testing";
import { ARTIST_OPTIONS, ARTIST_SONG_OPTIONS } from "@/graphql/library";
import { LOG_REVIEW } from "@/graphql/reviews";
import { UploadError } from "@/lib/errors";
import { renderWithProviders } from "@/test/utils";
import { toast } from "@/lib/toast";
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
    expect(screen.getByRole("group", { name: "Result photo" })).toHaveTextContent(
      "Your library could not be searched",
    );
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

describe("messages while the dialog is open", () => {
  const floating = () =>
    [vi.spyOn(toast, "success"), vi.spyOn(toast, "error")].map((s) => s.mockReturnValue());
  const preset = {
    artist: { id: "a1", name: "YOASOBI" },
    song: { id: "s1", title: "アイドル" },
  };
  const saved: MockedResponse = {
    request: { query: LOG_REVIEW },
    variableMatcher: () => true,
    result: {
      data: {
        logReview: {
          __typename: "Review",
          id: "r1",
          date: "2026-12-24",
          score: 81.5,
          machineType: "DAM",
          keyChange: 0,
          variant: null,
          issues: [],
          notes: null,
          isPersonalBest: true,
          createdAt: "2026-12-24T00:00:00Z",
          details: null,
          song: {
            __typename: "Song",
            id: "s1",
            title: "アイドル",
            genres: ["ANIME"],
            youtubeUrl: null,
            artist: { __typename: "Artist", id: "a1", name: "YOASOBI" },
          },
        },
      },
    },
  };

  it("confirms 'Save & sing again' inside the dialog, above its buttons", async () => {
    const outside = floating();
    renderWithProviders(<LogReviewDialog open onOpenChange={() => undefined} preset={preset} />, [
      saved,
    ]);
    const score = await screen.findByLabelText("Score (0–100)");
    fireEvent.change(score, { target: { value: "81.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & sing again" }));
    const message = await within(screen.getByRole("dialog")).findByText("Take saved");
    expect(message.closest("[role=status]")).toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Save take" });
    expect(message.compareDocumentPosition(save)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() => expect(score).toHaveValue(null));
    expect(message).toBeInTheDocument(); // typing the next score does not erase it
    fireEvent.change(score, { target: { value: "8" } });
    expect(message).toBeInTheDocument();
    outside.forEach((s) => expect(s).not.toHaveBeenCalled());
  });

  it("keeps the reason under the photo when it could not be read, until the next try", async () => {
    const outside = floating();
    renderWithProviders(<LogReviewDialog open onOpenChange={() => undefined} />, [
      artistsMock,
      songsMock([{ id: "s1", title: "アイドル" }]),
    ]);
    await screen.findByText("Read from photo");
    const { uploadMutation } = await import("@/lib/upload");
    vi.mocked(uploadMutation).mockRejectedValueOnce(
      new UploadError([{ message: "x", extensions: { reason: "OCR_UNREADABLE" } }]),
    );
    await readScreenshot();
    const photo = await screen.findByRole("group", { name: "Result photo" });
    expect(await within(photo).findByRole("alert")).toHaveTextContent(
      /No karaoke result could be read/,
    );
    fireEvent.click(within(photo).getByRole("button", { name: "Resend to Anthropic" }));
    await within(photo).findByText("Result read. Please check the values.");
    expect(within(photo).queryByRole("alert")).not.toBeInTheDocument();
    outside.forEach((s) => expect(s).not.toHaveBeenCalled());
  });

  it("refuses a file that is not a picture inside the dialog", async () => {
    const outside = floating();
    renderWithProviders(<LogReviewDialog open onOpenChange={() => undefined} />);
    await screen.findByText("Read from photo");
    fireEvent.change(document.querySelector('input[type="file"]:not([capture])')!, {
      target: { files: [new File(["text"], "notes.txt", { type: "text/plain" })] },
    });
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    outside.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe("choosing artist and song", () => {
  const answer = (title: string) => ({
    __typename: "Review",
    id: "r1",
    date: "2026-12-24",
    score: 81.5,
    machineType: "DAM",
    keyChange: 0,
    variant: null,
    issues: [],
    notes: null,
    isPersonalBest: true,
    createdAt: "2026-12-24T00:00:00Z",
    details: null,
    song: {
      __typename: "Song",
      id: "new",
      title,
      genres: ["ANIME"],
      youtubeUrl: "https://youtu.be/aaaaaaaaaaa",
      artist: { __typename: "Artist", id: "a1", name: "YOASOBI" },
    },
  });

  it("does not claim that an artist is missing when the search failed", async () => {
    renderWithProviders(<LogReviewDialog open onOpenChange={() => undefined} />, [
      {
        request: { query: ARTIST_OPTIONS, variables: { search: null } },
        error: new Error("offline"),
      },
    ]);
    fireEvent.click(await screen.findByRole("combobox", { name: "Artist" }));
    expect(await screen.findByText("The data could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByText("No artist found.")).not.toBeInTheDocument();
  });

  it("looks for the songs again when the list is opened after a failure", async () => {
    renderWithProviders(
      <LogReviewDialog
        open
        onOpenChange={() => undefined}
        preset={{ artist: { id: "a1", name: "YOASOBI" } }}
      />,
      [
        {
          request: { query: ARTIST_SONG_OPTIONS, variables: { id: "a1" } },
          error: new Error("offline"),
        },
        songsMock([{ id: "s1", title: "アイドル" }]),
      ],
    );
    const picker = await screen.findByRole("combobox", { name: "Song" });
    await waitFor(() => {
      if (picker.getAttribute("aria-expanded") === "false") fireEvent.click(picker);
      expect(screen.getByRole("option", { name: "アイドル" })).toBeInTheDocument();
    });
  });

  it("does not carry a new song's genres and link over to the next new song", async () => {
    renderWithProviders(
      <LogReviewDialog
        open
        onOpenChange={() => undefined}
        preset={{ artist: { id: "a1", name: "YOASOBI" }, song: { title: "First" } }}
      />,
      [
        songsMock([]),
        {
          request: { query: LOG_REVIEW },
          variableMatcher: () => true,
          result: { data: { logReview: answer("First") } },
        },
      ],
    );
    fireEvent.click(await screen.findByRole("combobox", { name: "Genres" }));
    fireEvent.click(await screen.findByRole("option", { name: "Anime" }));
    fireEvent.change(screen.getByLabelText(/YouTube/), {
      target: { value: "https://youtu.be/aaaaaaaaaaa" },
    });
    fireEvent.change(screen.getByLabelText("Score (0–100)"), { target: { value: "81.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & sing again", hidden: true }));
    // the focus moves one frame after the message, and would close a list opened before that
    await waitFor(() => expect(screen.getByLabelText("Score (0–100)")).toHaveFocus());

    fireEvent.click(screen.getByRole("combobox", { name: "Song" }));
    fireEvent.change(await screen.findByPlaceholderText(/song/i), { target: { value: "Second" } });
    fireEvent.click(await screen.findByRole("option", { name: /Second/ }));
    expect(await screen.findByLabelText(/YouTube/)).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Remove Anime" })).not.toBeInTheDocument();
  });

  it("knows a new song right after 'Save & sing again'", async () => {
    renderWithProviders(
      <LogReviewDialog
        open
        onOpenChange={() => undefined}
        preset={{ artist: { id: "a1", name: "YOASOBI" }, song: { title: "First" } }}
      />,
      [
        { ...songsMock([]), maxUsageCount: 1 },
        songsMock([{ id: "new", title: "First" }]),
        {
          request: { query: LOG_REVIEW },
          variableMatcher: () => true,
          result: { data: { logReview: answer("First") } },
        },
      ],
    );
    fireEvent.click(await screen.findByRole("combobox", { name: "Genres" }));
    fireEvent.click(await screen.findByRole("option", { name: "Anime" }));
    fireEvent.change(screen.getByLabelText("Score (0–100)"), { target: { value: "81.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & sing again", hidden: true }));
    await waitFor(() => expect(screen.getByLabelText("Score (0–100)")).toHaveFocus());

    fireEvent.click(screen.getByRole("combobox", { name: "Song" }));
    fireEvent.change(await screen.findByPlaceholderText(/song/i), { target: { value: "First" } });
    expect(await screen.findByRole("option", { name: "First" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Add/ })).not.toBeInTheDocument();
  });
});
