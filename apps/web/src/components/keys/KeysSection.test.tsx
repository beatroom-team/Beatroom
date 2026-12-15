import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KeysSection } from "./KeysSection";
import { KEYS_OPEN_KEY } from "./keysOpen";

beforeEach(() => localStorage.clear());

const renderSection = (extra: Partial<Parameters<typeof KeysSection>[0]> = {}) =>
  render(
    <KeysSection
      label="Keys"
      notes={[]}
      colorFor={() => "#fff"}
      playheadStep={null}
      onToggle={vi.fn()}
      {...extra}
    />,
  );

describe("KeysSection", () => {
  it("folds the roll away and remembers that on this device", () => {
    const { unmount } = renderSection();
    const toggle = screen.getByRole("button", { name: "Keys" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("grid", { name: "Keys" })).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("grid", { name: "Keys" })).not.toBeInTheDocument();
    expect(localStorage.getItem(KEYS_OPEN_KEY)).toBe("false");

    unmount();
    renderSection();
    expect(screen.getByRole("button", { name: "Keys" })).toHaveAttribute("aria-expanded", "false");
  });

  it("shows the status and passes edits through to the roll", () => {
    const onToggle = vi.fn();
    renderSection({ status: "yours, frozen", onToggle });
    const section = screen.getByRole("region", { name: "Keys" });
    expect(within(section).getByText("· yours, frozen")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "C4, step 1" }));
    expect(onToggle).toHaveBeenCalledWith(0, 60);
  });
});
