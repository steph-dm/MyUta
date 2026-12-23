import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

const props = vi.hoisted(() => ({ last: {} as Record<string, unknown> }));
vi.mock("@radix-ui/react-popover", async (original) => {
  const radix = await original<typeof import("@radix-ui/react-popover")>();
  return {
    ...radix,
    Content: (p: ComponentProps<typeof radix.Content>) => {
      props.last = p as Record<string, unknown>;
      return <radix.Content {...p} />;
    },
  };
});

describe("PopoverContent", () => {
  it("fits small screens: scrolls inside the free height and keeps off the edges", () => {
    render(
      <Popover open>
        <PopoverTrigger>open</PopoverTrigger>
        <PopoverContent>options</PopoverContent>
      </Popover>,
    );
    const classes = screen.getByText("options").className.split(" ");
    expect(classes).toContain("max-h-[--radix-popover-content-available-height]");
    expect(classes).toContain("overflow-y-auto");
    expect(classes).toContain("max-w-[calc(100vw-1rem)]");
    expect(props.last.collisionPadding).toBe(8);
  });
});
