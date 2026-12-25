import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Input } from "./input";

function Score() {
  const [value, setValue] = useState("");
  return (
    <Input
      aria-label="score"
      type="number"
      value={value}
      onChange={(e) => setValue(e.target.value)}
    />
  );
}

describe("Input", () => {
  // The wheel must not step a number either; the stylesheet sees to that (test/styles.test.tsx).
  it("takes every digit typed while the wheel turns over it", async () => {
    const user = userEvent.setup({ delay: null });
    render(<Score />);
    const field = screen.getByLabelText<HTMLInputElement>("score");
    await user.click(field);
    for (const digit of "87.654") {
      expect(fireEvent.wheel(field, { deltaY: 3 })).toBe(true); // cancelled would not scroll
      expect(field.readOnly).toBe(false);
      await user.keyboard(digit);
    }
    expect(field).toHaveValue(87.654);
    expect(field).toHaveFocus();
  });
});
