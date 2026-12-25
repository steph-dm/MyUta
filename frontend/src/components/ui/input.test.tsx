import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Input } from "./input";

/** jsdom has no steppers. Like Chromium: after all listeners, only focused and writable. */
function stepLikeTheBrowser(e: Event) {
  const field = e.target;
  if (!(field instanceof HTMLInputElement) || field.type !== "number") return;
  if (field !== document.activeElement || field.readOnly || field.disabled) return;
  fireEvent.change(field, { target: { value: String(Number(field.value) - 1) } });
}

function Field({ type }: { type: string }) {
  const [value, setValue] = useState("85.5");
  return (
    <Input
      aria-label="field"
      type={type}
      value={value}
      onChange={(e) => setValue(e.target.value)}
    />
  );
}

describe("Input", () => {
  beforeEach(() => window.addEventListener("wheel", stepLikeTheBrowser));
  afterEach(() => {
    window.removeEventListener("wheel", stepLikeTheBrowser);
    vi.useRealTimers();
  });

  it("keeps the number, the focus and the scrolling when the wheel turns over it", () => {
    vi.useFakeTimers();
    render(<Field type="number" />);
    const field = screen.getByLabelText<HTMLInputElement>("field");
    act(() => field.focus());
    // several steps of the wheel before the browser gets to anything else
    const notCancelled = [100, 100, -100].map((deltaY) => fireEvent.wheel(field, { deltaY }));
    expect(field).toHaveValue(85.5);
    expect(notCancelled).toEqual([true, true, true]); // cancelling would stop the scrolling too
    expect(field).toHaveFocus();
    act(() => vi.runAllTimers());
    expect(field.readOnly).toBe(false); // typing and the arrow keys work again
  });

  it("leaves other fields and a read-only field as they are", () => {
    vi.useFakeTimers();
    render(
      <>
        <Field type="text" />
        <Input aria-label="fixed" type="number" readOnly value="1" />
      </>,
    );
    const text = screen.getByLabelText<HTMLInputElement>("field");
    const fixed = screen.getByLabelText<HTMLInputElement>("fixed");
    fireEvent.wheel(text, { deltaY: 100 });
    expect(text.readOnly).toBe(false);
    fireEvent.wheel(fixed, { deltaY: 100 });
    act(() => vi.runAllTimers());
    expect(fixed.readOnly).toBe(true);
  });
});
