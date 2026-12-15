import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FinishWorkDialog } from "./FinishWorkDialog";

function setup() {
  const onFinish = vi.fn();
  const onClose = vi.fn();
  render(
    <FinishWorkDialog
      open
      suggestion="Open Floor Session · 16 Dec 2026"
      onFinish={onFinish}
      onClose={onClose}
    />,
  );
  const input = screen.getByRole("textbox", { name: "Record name" });
  const submit = screen.getByRole("button", { name: "Finish work" });
  return { onFinish, onClose, input, submit };
}

describe("FinishWorkDialog", () => {
  it("suggests a name and says what finishing does", () => {
    const { input } = setup();
    expect(screen.getByRole("dialog", { name: "Finish work" })).toBeInTheDocument();
    expect(input).toHaveValue("Open Floor Session · 16 Dec 2026");
    expect(screen.getByText(/locks the grid and keys for everyone/)).toBeInTheDocument();
  });

  it("sends the cleaned-up name", () => {
    const { onFinish, input, submit } = setup();
    fireEvent.change(input, { target: { value: "  Night   Drive " } });
    fireEvent.click(submit);
    expect(onFinish).toHaveBeenCalledWith("Night Drive");
  });

  it("explains an empty or too long name instead of sending it", () => {
    const { onFinish, input, submit } = setup();
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(submit);
    expect(screen.getByText("Name the record")).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "a".repeat(61) } });
    fireEvent.click(submit);
    expect(screen.getByText("At most 60 characters")).toBeInTheDocument();
    expect(onFinish).not.toHaveBeenCalled();
  });

  it("lets you keep jamming", () => {
    const { onClose, onFinish } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Keep jamming" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onFinish).not.toHaveBeenCalled();
  });
});
