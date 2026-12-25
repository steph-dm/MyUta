import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Command, CommandItem, CommandList } from "./command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

/** A list like the song list: in a popover that is drawn outside the dialog it belongs to. */
function openList() {
  render(
    <Dialog open>
      <DialogContent>
        <DialogTitle>Log a take</DialogTitle>
        <DialogDescription>dialog text</DialogDescription>
        <Popover open>
          <PopoverTrigger>song</PopoverTrigger>
          <PopoverContent>
            <Command>
              <CommandList>
                <CommandItem>first song</CommandItem>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </DialogContent>
    </Dialog>,
  );
  const list = document.querySelector<HTMLElement>("[cmdk-list]")!;
  // jsdom has no layout and no stylesheet: a list with more than it can show
  list.style.overflowY = "auto";
  Object.defineProperties(list, {
    clientHeight: { value: 300 },
    scrollHeight: { value: 3000 },
  });
  return { list, dialog: screen.getByRole("dialog", { name: "Log a take", hidden: true }) };
}

describe("CommandList in a dialog", () => {
  it("leaves the scrolling to the browser: one step of the wheel must not count twice", () => {
    const { list } = openList();
    fireEvent.wheel(screen.getByText("first song"), { deltaY: 100 });
    expect(list.scrollTop).toBe(0); // jsdom does not scroll, so only our own code could
  });

  it("is not blocked by the scroll lock of the dialog, for the wheel and for a finger", () => {
    const { list, dialog } = openList();
    expect(dialog.contains(list)).toBe(false);
    const item = screen.getByText("first song");
    // false means cancelled: the browser would not scroll
    expect(fireEvent.wheel(item, { deltaY: 100 })).toBe(true);
    fireEvent.touchStart(item, { changedTouches: [{ clientX: 0, clientY: 200 }] });
    const finger = { touches: [{}], changedTouches: [{ clientX: 0, clientY: 100 }] };
    expect(fireEvent.touchMove(item, finger)).toBe(true);
    // the lock is there: the page behind the dialog does not scroll
    expect(fireEvent.wheel(document.body, { deltaY: 100 })).toBe(false);
  });
});
