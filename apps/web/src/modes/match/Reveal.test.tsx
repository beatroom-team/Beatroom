import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GridTrack } from "../../components/grid";
import { Reveal } from "./Reveal";

const beat = (author: string): GridTrack[] => [
  { id: "kick", pattern: Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? author : null)) },
];

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function renderReveal(onDone = vi.fn()) {
  const start = Date.now() + 1000;
  render(
    <Reveal
      sides={{
        A: { tracks: beat("ana"), players: ["Ana"] },
        B: { tracks: beat("ben"), players: ["Ben"] },
      }}
      bpm={120}
      startAt={start}
      now={Date.now}
      colorFor={() => "#fff"}
      onDone={onDone}
    />,
  );
  return onDone;
}

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe("Reveal", () => {
  it("counts in, then plays side A with loop progress and the playhead", () => {
    renderReveal();
    expect(screen.getByRole("heading", { name: "Side A plays in 1…" })).toBeInTheDocument();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();

    // 120 BPM: a loop is 4 s, a step 125 ms. 4.5 s after the start: loop 2, step 4.
    advance(1000 + 4500 + 10);
    expect(screen.getByRole("heading", { name: "Side A is playing" })).toBeInTheDocument();
    expect(screen.getByText("Loop 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Side A progress" })).toHaveAttribute(
      "aria-valuenow",
      "37",
    );
    expect(screen.getByRole("region", { name: "Side A" })).toHaveAttribute("aria-current", "true");
    // Side B stays hidden until its turn.
    expect(screen.getAllByRole("grid")).toHaveLength(1);
    expect(screen.getByText("Up next")).toBeInTheDocument();
  });

  it("announces each change once, not every second of the count-in (#61)", () => {
    renderReveal();
    expect(screen.getByRole("status")).toHaveTextContent("Side A plays next");
    advance(1010);
    expect(screen.getByRole("status")).toHaveTextContent("Side A is playing");
  });

  it("brings the side that starts playing into view when it is below the fold (#61)", () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.getAttribute("aria-label") ?? "");
    };
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const top = this.getAttribute("aria-label") === "Side B" ? 2000 : 0;
      return { top, bottom: top + 400, left: 0, right: 0 } as DOMRect;
    });
    renderReveal();
    advance(1010);
    expect(scrolled).toEqual([]);
    advance(8000);
    expect(scrolled).toEqual(["Side B"]);
    rect.mockRestore();
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("moves to side B, then finishes once", () => {
    const onDone = renderReveal();
    advance(1000 + 8000 + 10);
    expect(screen.getByRole("heading", { name: "Side B is playing" })).toBeInTheDocument();
    expect(screen.getByText("Loop 1 of 2")).toBeInTheDocument();
    expect(screen.getAllByRole("grid")).toHaveLength(2);

    advance(8000);
    expect(screen.getByRole("heading", { name: "Both beats played" })).toBeInTheDocument();
    advance(1000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("shows a side's keys read-only next to its beat once it plays", () => {
    const start = Date.now() + 1000;
    render(
      <Reveal
        sides={{
          A: { tracks: beat("ana"), notes: [{ step: 0, pitch: 64, by: "ana" }], players: ["Ana"] },
          B: { tracks: beat("ben"), players: ["Ben"] },
        }}
        bpm={120}
        startAt={start}
        now={Date.now}
        colorFor={() => "#fff"}
      />,
    );
    expect(screen.queryByRole("grid", { name: "Side A keys" })).not.toBeInTheDocument();
    advance(1000 + 10);
    const keys = screen.getByRole("grid", { name: "Side A keys" });
    expect(keys).toHaveAttribute("aria-readonly", "true");
    expect(screen.getByRole("button", { name: "E4, step 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Side B has no notes: no empty roll.
    advance(8000);
    expect(screen.queryByRole("grid", { name: "Side B keys" })).not.toBeInTheDocument();
  });
});
