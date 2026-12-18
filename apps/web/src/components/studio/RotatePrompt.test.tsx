import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RotatePrompt } from "./RotatePrompt";

describe("RotatePrompt", () => {
  it("asks to turn the phone, shown only on an upright phone by the phone-portrait variant", () => {
    render(<RotatePrompt />);
    const prompt = screen.getByRole("dialog", { name: "Turn your phone sideways" });
    // Hidden by default; CSS shows it in the phone-portrait media query (index.css).
    expect(prompt).toHaveClass("hidden", "phone-portrait:flex");
  });

  it("goes away for good with Stay upright, for phones with rotation locked", () => {
    render(<RotatePrompt />);
    fireEvent.click(screen.getByRole("button", { name: "Stay upright" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
