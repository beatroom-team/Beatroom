import { render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { useKeepFocus } from "./useKeepFocus";

function Demo({ step, button = true }: { step: string; button?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useKeepFocus(ref, step);
  return (
    <>
      <input aria-label="Outside" />
      <main ref={ref} tabIndex={-1}>
        {button && <button type="button">Ready</button>}
      </main>
    </>
  );
}

describe("useKeepFocus", () => {
  it("catches focus when the focused control goes away with its screen", () => {
    const { rerender } = render(<Demo step="lobby" />);
    screen.getByRole("button", { name: "Ready" }).focus();
    rerender(<Demo step="build" button={false} />);
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("leaves focus alone when it is still on something", () => {
    const { rerender } = render(<Demo step="lobby" />);
    screen.getByRole("textbox", { name: "Outside" }).focus();
    rerender(<Demo step="build" />);
    expect(screen.getByRole("textbox", { name: "Outside" })).toHaveFocus();
  });
});
