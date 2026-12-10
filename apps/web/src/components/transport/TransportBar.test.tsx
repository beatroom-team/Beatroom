import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TransportBar, type TransportBarProps } from "./TransportBar";

function setup(props: Partial<TransportBarProps> = {}) {
  const handlers = { onPlay: vi.fn(), onStop: vi.fn(), onBpmChange: vi.fn() };
  const utils = render(<TransportBar status="stopped" bpm={120} {...handlers} {...props} />);
  return { ...handlers, ...utils };
}

const bpmField = () => screen.getByRole("spinbutton", { name: "BPM" });

describe("TransportBar", () => {
  it("plays when stopped and stops when playing", () => {
    const { onPlay, onStop, rerender } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onPlay).toHaveBeenCalledOnce();

    rerender(
      <TransportBar
        status="playing"
        bpm={120}
        onPlay={onPlay}
        onStop={onStop}
        onBpmChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Playing");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStop).toHaveBeenCalledOnce();
  });

  it("shows Stop while a start is scheduled", () => {
    setup({ status: "scheduled" });
    expect(screen.getByRole("status")).toHaveTextContent("Starting…");
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
  });

  describe("Space shortcut", () => {
    it("toggles play when focus is on the page", () => {
      const { onPlay } = setup();
      fireEvent.keyDown(document.body, { key: " " });
      expect(onPlay).toHaveBeenCalledOnce();
    });

    it("stops when playing", () => {
      const { onStop } = setup({ status: "playing" });
      fireEvent.keyDown(document.body, { key: " " });
      expect(onStop).toHaveBeenCalledOnce();
    });

    it("leaves Space alone on buttons and inputs", () => {
      const { onPlay } = setup();
      fireEvent.keyDown(screen.getByRole("button", { name: "Increase BPM" }), { key: " " });
      fireEvent.keyDown(bpmField(), { key: " " });
      expect(onPlay).not.toHaveBeenCalled();
    });

    it("ignores key repeat and modifiers", () => {
      const { onPlay } = setup();
      fireEvent.keyDown(document.body, { key: " ", repeat: true });
      fireEvent.keyDown(document.body, { key: " ", ctrlKey: true });
      expect(onPlay).not.toHaveBeenCalled();
    });

    it("can be turned off, and is off when read-only", () => {
      const off = setup({ spaceShortcut: false });
      fireEvent.keyDown(document.body, { key: " " });
      expect(off.onPlay).not.toHaveBeenCalled();
      off.unmount();

      const ro = setup({ readOnly: true });
      fireEvent.keyDown(document.body, { key: " " });
      expect(ro.onPlay).not.toHaveBeenCalled();
    });
  });

  describe("BPM", () => {
    it("commits a typed value on Enter, once", () => {
      const { onBpmChange } = setup();
      fireEvent.change(bpmField(), { target: { value: "95" } });
      expect(onBpmChange).not.toHaveBeenCalled();
      fireEvent.keyDown(bpmField(), { key: "Enter" });
      expect(onBpmChange).toHaveBeenCalledExactlyOnceWith(95);
    });

    it("commits on blur and clamps to 60–180", () => {
      const { onBpmChange } = setup();
      fireEvent.change(bpmField(), { target: { value: "400" } });
      fireEvent.blur(bpmField());
      expect(onBpmChange).toHaveBeenCalledWith(180);

      fireEvent.change(bpmField(), { target: { value: "12" } });
      fireEvent.blur(bpmField());
      expect(onBpmChange).toHaveBeenLastCalledWith(60);
    });

    it("reverts on Escape or an empty value", () => {
      const { onBpmChange } = setup();
      fireEvent.change(bpmField(), { target: { value: "150" } });
      fireEvent.keyDown(bpmField(), { key: "Escape" });
      expect(bpmField()).toHaveValue(120);

      fireEvent.change(bpmField(), { target: { value: "" } });
      fireEvent.blur(bpmField());
      expect(bpmField()).toHaveValue(120);
      expect(onBpmChange).not.toHaveBeenCalled();
    });

    it("steps with the − and + buttons, disabled at the limits", () => {
      const { onBpmChange, rerender } = setup();
      fireEvent.click(screen.getByRole("button", { name: "Increase BPM" }));
      expect(onBpmChange).toHaveBeenLastCalledWith(121);
      fireEvent.click(screen.getByRole("button", { name: "Decrease BPM" }));
      expect(onBpmChange).toHaveBeenLastCalledWith(119);

      rerender(
        <TransportBar
          status="stopped"
          bpm={180}
          onPlay={vi.fn()}
          onStop={vi.fn()}
          onBpmChange={onBpmChange}
        />,
      );
      expect(screen.getByRole("button", { name: "Increase BPM" })).toBeDisabled();
    });

    it("shows server BPM updates", () => {
      const { rerender } = setup();
      rerender(
        <TransportBar
          status="stopped"
          bpm={140}
          onPlay={vi.fn()}
          onStop={vi.fn()}
          onBpmChange={vi.fn()}
        />,
      );
      expect(bpmField()).toHaveValue(140);
    });
  });

  it("hides controls for spectators but shows status and BPM", () => {
    setup({ readOnly: true, status: "playing", bpm: 96 });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(screen.getByRole("toolbar", { name: "Transport" })).toHaveTextContent("96 BPM");
  });
});
