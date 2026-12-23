import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EditArtistDialog } from "@/components/artists/ArtistDialogs";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { renderWithProviders } from "@/test/utils";
import { useDiscardGuard } from "./useDiscardGuard";

function Editor({ onClose, busy = false }: { onClose: () => void; busy?: boolean }) {
  const [text, setText] = useState("old");
  const { requestClose, confirmation } = useDiscardGuard({
    dirty: text !== "old",
    busy,
    onClose,
  });
  return (
    <>
      <Dialog open onOpenChange={(open) => !open && requestClose()}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Edit</DialogTitle>
          <input aria-label="text" value={text} onChange={(e) => setText(e.target.value)} />
        </DialogContent>
      </Dialog>
      {confirmation}
    </>
  );
}

describe("closing an edit dialog", () => {
  const type = (value: string) =>
    fireEvent.change(screen.getByLabelText("text"), { target: { value } });
  const escape = (init: object = {}) =>
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape", ...init });
  const question = () => screen.queryByRole("alertdialog", { name: "Discard your changes?" });

  it("does not ask when nothing changed, or when it was typed back", () => {
    const onClose = vi.fn();
    render(<Editor onClose={onClose} />);
    type("new");
    type("old");
    escape();
    expect(question()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks before throwing edits away, and keeps them on request", async () => {
    const onClose = vi.fn();
    render(<Editor onClose={onClose} />);
    screen.getByLabelText("text").focus();
    type("new");
    escape();
    expect(question()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(question()).not.toBeInTheDocument());
    expect(screen.getByLabelText("text")).toHaveValue("new");
    await waitFor(() => expect(screen.getByLabelText("text")).toHaveFocus());
    escape();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ignores the Escape that cancels a Japanese conversion", () => {
    const onClose = vi.fn();
    render(<Editor onClose={onClose} />);
    escape({ isComposing: true });
    escape({ keyCode: 229 });
    type("へん");
    escape({ isComposing: true });
    expect(question()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("waits for a running save", () => {
    const onClose = vi.fn();
    render(<Editor onClose={onClose} busy />);
    type("new");
    escape();
    expect(question()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("focus after a dialog closes", () => {
  function Opener() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>edit</button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>Edit</DialogTitle>
            <input aria-label="text" />
          </DialogContent>
        </Dialog>
      </>
    );
  }

  it("returns to the button that opened it", async () => {
    render(<Opener />);
    const opener = screen.getByRole("button", { name: "edit" });
    opener.focus();
    fireEvent.click(opener);
    await waitFor(() => expect(screen.getByLabelText("text")).toHaveFocus());
    fireEvent.keyDown(screen.getByLabelText("text"), { key: "Escape" });
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("does so for the artist dialog as well", async () => {
    function Page() {
      const [artist, setArtist] = useState<{ id: string; name: string } | null>(null);
      return (
        <>
          <button onClick={() => setArtist({ id: "a1", name: "YOASOBI" })}>rename</button>
          <EditArtistDialog artist={artist} onClose={() => setArtist(null)} />
        </>
      );
    }
    renderWithProviders(<Page />);
    const opener = await screen.findByRole("button", { name: "rename" });
    opener.focus();
    fireEvent.click(opener);
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveFocus());
    fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Escape" });
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
