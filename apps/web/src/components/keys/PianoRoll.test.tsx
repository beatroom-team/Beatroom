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
  it("draws 14 pitch rows high to low with 32 steps each", () => {
    render(<Harness />);
    const grid = screen.getByRole("grid", { name: "Keys" });
    const headers = within(grid)
      .getAllByRole("rowheader")
      .map((h) => h.textContent);
    expect(headers[0]).toBe("B4");
    expect(headers.at(-1)).toBe("C3");
    expect(headers).toHaveLength(14);
    expect(within(grid).getAllByRole("button")).toHaveLength(14 * 32);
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
    expect(document.activeElement).toBe(cell("A4, step 32"));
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

/** A mouse press, drag and release as the browser sends them (see Grid.test.tsx). */
let pressedName: string | null = null;
function press(name: string) {
  pressedName = name;
  fireEvent.pointerDown(cell(name), { pointerId: 1, button: 0, pointerType: "mouse" });
}
function slideTo(name: string) {
  fireEvent.pointerMove(cell(name), { pointerId: 1, buttons: 1, pointerType: "mouse" });
}
function release(name: string) {
  fireEvent.pointerUp(cell(name), { pointerId: 1, button: 0, pointerType: "mouse" });
  // A button is clicked only when the press and the release hit that same button.
  if (name === pressedName) fireEvent.click(cell(name), { detail: 1 });
  else fireEvent.click(screen.getByRole("grid"), { detail: 1 });
  pressedName = null;
}
const pressed = (name: string) => cell(name).getAttribute("aria-pressed");

describe("PianoRoll press and drag", () => {
  it("paints a run of notes along a pitch, previewing each new one", () => {
    const onPreview = vi.fn();
    render(<Harness onPreview={onPreview} initial={[]} />);
    press("E4, step 1");
    slideTo("E4, step 2");
    slideTo("E4, step 4");
    release("E4, step 4");
    for (const step of [1, 2, 3, 4]) expect(pressed(`E4, step ${step}`)).toBe("true");
    expect(pressed("E4, step 5")).toBe("false");
    expect(onPreview).toHaveBeenCalledTimes(4);
    expect(onPreview).toHaveBeenCalledWith(64);
  });

  it("paints a melody line across pitches", () => {
    render(<Harness initial={[]} />);
    // B4 is the top row, A4 the next one down, G4 the one below.
    press("G4, step 1");
    slideTo("A4, step 2");
    slideTo("B4, step 3");
    release("B4, step 3");
    expect(pressed("G4, step 1")).toBe("true");
    expect(pressed("A4, step 2")).toBe("true");
    expect(pressed("B4, step 3")).toBe("true");
  });

  it("erases when the press starts on a note, without previewing", () => {
    const onPreview = vi.fn();
    render(
      <Harness
        onPreview={onPreview}
        initial={[
          { step: 4, pitch: 60, by: "emir" },
          { step: 5, pitch: 60, by: "arda" },
        ]}
      />,
    );
    press("C4, step 5");
    slideTo("C4, step 7");
    release("C4, step 7");
    expect(pressed("C4, step 5")).toBe("false");
    expect(pressed("C4, step 6")).toBe("false");
    expect(pressed("C4, step 7")).toBe("false");
    expect(onPreview).not.toHaveBeenCalled();
  });

  it("toggles once for a plain click", () => {
    const onPreview = vi.fn();
    render(<Harness onPreview={onPreview} initial={[]} />);
    press("D4, step 2");
    release("D4, step 2");
    expect(pressed("D4, step 2")).toBe("true");
    expect(onPreview).toHaveBeenCalledOnce();
  });

  it("does not paint when read-only", () => {
    render(<Harness readOnly initial={[]} />);
    press("E4, step 1");
    slideTo("E4, step 3");
    release("E4, step 3");
    expect(pressed("E4, step 1")).toBe("false");
    expect(pressed("E4, step 2")).toBe("false");
  });

  it("never paints with a touch, so a swipe can scroll the roll (#151)", () => {
    const onPreview = vi.fn();
    render(<Harness onPreview={onPreview} initial={[]} />);
    const touch = { pointerId: 2, button: 0, pointerType: "touch" };
    fireEvent.pointerDown(cell("E4, step 1"), touch);
    fireEvent.pointerMove(cell("E4, step 3"), { ...touch, buttons: 1 });
    expect(pressed("E4, step 1")).toBe("false");
    expect(pressed("E4, step 2")).toBe("false");
    expect(onPreview).not.toHaveBeenCalled();

    fireEvent.pointerUp(cell("E4, step 1"), touch);
    fireEvent.click(cell("E4, step 1"), { detail: 1 });
    expect(pressed("E4, step 1")).toBe("true");
    expect(onPreview).toHaveBeenCalledOnce();
  });
});
