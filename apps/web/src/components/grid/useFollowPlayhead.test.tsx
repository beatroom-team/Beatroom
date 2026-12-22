import { render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFollowPlayhead } from "./useFollowPlayhead";

const CELL = 50;

function Demo({ step, enabled = true }: { step: number | null; enabled?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useFollowPlayhead(ref, step, enabled);
  return (
    <div ref={ref} data-testid="scroller">
      {Array.from({ length: 32 }, (_, i) => (
        <i key={i} data-step={i} />
      ))}
    </div>
  );
}

/** jsdom has no layout: a 200 px wide scroller over 50 px cells. */
function layOut() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const step = (this as HTMLElement).dataset.step;
    if (step === undefined) return new DOMRect(0, 0, 200, 40);
    const scrolled = screen.getByTestId("scroller").scrollLeft;
    return new DOMRect(Number(step) * CELL - scrolled, 0, CELL, 40);
  });
}

afterEach(() => vi.restoreAllMocks());

describe("useFollowPlayhead", () => {
  it("turns the page only when the step leaves the view, and returns for the next loop", () => {
    // DOMRect is missing in some jsdom versions.
    vi.stubGlobal(
      "DOMRect",
      class {
        constructor(
          readonly left: number,
          readonly top: number,
          readonly width: number,
          readonly height: number,
        ) {}
        get right() {
          return this.left + this.width;
        }
      },
    );
    layOut();
    const { rerender } = render(<Demo step={3} />);
    const scroller = screen.getByTestId("scroller");
    expect(scroller.scrollLeft).toBe(0);
    rerender(<Demo step={4} />);
    expect(scroller.scrollLeft).toBe(4 * CELL - 8);
    rerender(<Demo step={0} />);
    expect(scroller.scrollLeft).toBe(0);
    vi.unstubAllGlobals();
  });

  it("does nothing when it is off", () => {
    layOut();
    render(<Demo step={20} enabled={false} />);
    expect(screen.getByTestId("scroller").scrollLeft).toBe(0);
  });
});
