import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Input } from "./Input";

describe("Input", () => {
  it("is named by its label and described by hint and error", () => {
    render(<Input label="Nickname" hint="Shown to others" error="Too long" />);
    const input = screen.getByRole("textbox", { name: "Nickname" });
    expect(input).toHaveAccessibleDescription("Shown to others Too long");
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  it("is valid without an error", () => {
    render(<Input label="Room code" />);
    expect(screen.getByRole("textbox", { name: "Room code" })).not.toHaveAttribute("aria-invalid");
  });
});
