import type { Note } from "@beatroom/shared";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { PianoRoll } from "./PianoRoll";

const COLORS: Record<string, string> = { arda: "rgb(255, 93, 115)", emir: "rgb(34, 211, 238)" };
const colorFor = (userId: string) => COLORS[userId] ?? "gray";

/** Toggles locally as the room store does, with `arda` as the author. */
function Harness({
  readOnly = false,
  onPreview = () => {},
  initial = [{ step: 4, pitch: 60, by: "emir" }] as Note[],
}) {
  const [notes, setNotes] = useState(initial);
  return (
    <PianoRoll
      label="Keys"
      notes={notes}
      colorFor={colorFor}
      playheadStep={2}
      readOnly={readOnly}
      onPreview={onPreview}
      onToggle={(step, pitch) =>
        setNotes((current) =>
          current.some((n) => n.step === step && n.pitch === pitch)
            ? current.filter((n) => !(n.step === step && n.pitch === pitch))
            : [...current, { step, pitch, by: "arda" }],
        )
      }
    />
  );
}

const cell = (name: string) => screen.getByRole("button", { name });

describe("PianoRoll", () => {
  it("draws 14 pitch rows high to low with 16 steps each", () => {
    render(<Harness />);
    const grid = screen.getByRole("grid", { name: "Keys" });
    const headers = within(grid)
      .getAllByRole("rowheader")
      .map((h) => h.textContent);
    expect(headers[0]).toBe("B4");
    expect(headers.at(-1)).toBe("C3");
    expect(headers).toHaveLength(14);
    expect(within(grid).getAllByRole("button")).toHaveLength(14 * 16);
  });

  it("shows notes by author and the playhead", () => {
    render(<Harness />);
    expect(cell("C4, step 5")).toHaveAttribute("aria-pressed", "true");
    expect(cell("C4, step 6")).toHaveAttribute("aria-pressed", "false");
    expect(cell("C4, step 3")).toHaveAttribute("aria-current", "step");
  });

  it("toggles a note and previews only when turning it on", () => {
    const onPreview = vi.fn();
    render(<Harness onPreview={onPreview} />);
    fireEvent.click(cell("E4, step 1"));
    expect(cell("E4, step 1")).toHaveAttribute("aria-pressed", "true");
    expect(onPreview).toHaveBeenCalledWith(64);

    fireEvent.click(cell("E4, step 1"));
    expect(cell("E4, step 1")).toHaveAttribute("aria-pressed", "false");
    expect(onPreview).toHaveBeenCalledTimes(1);
  });

  it("moves with the arrow keys and toggles with Enter", () => {
    render(<Harness />);
    const first = cell("B4, step 1");
    expect(first).toHaveAttribute("tabindex", "0");
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(cell("A4, step 2"));
    expect(cell("A4, step 2")).toHaveAttribute("tabindex", "0");
    expect(first).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(cell("A4, step 16"));
  });

  it("is navigable but not editable when read-only", () => {
    const onPreview = vi.fn();
    render(<Harness readOnly onPreview={onPreview} />);
    expect(screen.getByRole("grid")).toHaveAttribute("aria-readonly", "true");
    fireEvent.click(cell("E4, step 1"));
    expect(cell("E4, step 1")).toHaveAttribute("aria-pressed", "false");
    expect(onPreview).not.toHaveBeenCalled();
  });

  it("names itself muted when the keys track is muted", () => {
    render(
      <PianoRoll
        label="Keys"
        notes={[]}
        colorFor={colorFor}
        playheadStep={null}
        onToggle={() => {}}
        muted
      />,
    );
    expect(screen.getByRole("grid", { name: "Keys (muted)" })).toBeInTheDocument();
  });
});
