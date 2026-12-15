import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Knob } from "./Knob";

beforeEach(() => {
  // jsdom has no pointer capture.
  HTMLElement.prototype.setPointerCapture = () => {};
});

describe("Knob", () => {
  it("exposes slider semantics", () => {
    render(<Knob label="Reverb" value={0.3} onChange={() => {}} format={(v) => `${v * 100}%`} />);
    const knob = screen.getByRole("slider", { name: "Reverb" });
    expect(knob).toHaveAttribute("aria-valuenow", "0.3");
    expect(knob).toHaveAttribute("aria-valuetext", "30%");
  });

  it("changes value with the keyboard", () => {
    const onChange = vi.fn();
    render(<Knob label="Cutoff" value={0.5} step={0.1} onChange={onChange} />);
    const knob = screen.getByRole("slider", { name: "Cutoff" });

    fireEvent.keyDown(knob, { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith(0.6);
    fireEvent.keyDown(knob, { key: "Home" });
    expect(onChange).toHaveBeenLastCalledWith(0);
  });

  it("ignores input when disabled", () => {
    const onChange = vi.fn();
    render(<Knob label="Delay" value={0.5} onChange={onChange} disabled />);
    const knob = screen.getByRole("slider", { name: "Delay" });

    fireEvent.keyDown(knob, { key: "ArrowUp" });
    expect(onChange).not.toHaveBeenCalled();
    expect(knob).toHaveAttribute("tabindex", "-1");
  });

  it("changes value with horizontal drags and ignores vertical ones", () => {
    const onChange = vi.fn();
    render(<Knob label="Reverb" value={0.5} step={0.1} onChange={onChange} />);
    const knob = screen.getByRole("slider", { name: "Reverb" });

    fireEvent.pointerDown(knob, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(knob, { pointerId: 1, clientX: 100, clientY: 20 });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.pointerMove(knob, { pointerId: 1, clientX: 132, clientY: 20 });
    expect(onChange).toHaveBeenLastCalledWith(0.7);
    fireEvent.pointerMove(knob, { pointerId: 1, clientX: 68, clientY: 20 });
    expect(onChange).toHaveBeenLastCalledWith(0.3);

    fireEvent.pointerUp(knob, { pointerId: 1 });
    onChange.mockClear();
    fireEvent.pointerMove(knob, { pointerId: 1, clientX: 200 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("lets the page scroll vertically over the knob on touch", () => {
    render(<Knob label="Reverb" value={0.5} onChange={() => {}} />);
    const knob = screen.getByRole("slider", { name: "Reverb" });
    expect(knob).toHaveClass("touch-pan-y", "cursor-ew-resize");
    expect(knob).not.toHaveClass("touch-none");
  });
});
