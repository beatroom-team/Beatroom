import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Tabs } from "./Tabs";

function Demo() {
  const [value, setValue] = useState<"a" | "b" | "c">("a");
  return (
    <>
      <Tabs
        label="Letters"
        tabs={[
          { id: "a", label: "A" },
          { id: "b", label: "B" },
          { id: "c", label: "C" },
        ]}
        value={value}
        onChange={setValue}
        panelId="panel"
      />
      <div id="panel" role="tabpanel" aria-label={value} />
    </>
  );
}

const tab = (name: string) => screen.getByRole("tab", { name });

describe("Tabs", () => {
  it("is one Tab stop, on the selected tab", () => {
    render(<Demo />);
    expect(tab("A")).toHaveAttribute("tabindex", "0");
    expect(tab("B")).toHaveAttribute("tabindex", "-1");
    fireEvent.click(tab("B"));
    expect(tab("A")).toHaveAttribute("tabindex", "-1");
    expect(tab("B")).toHaveAttribute("aria-selected", "true");
  });

  it.each([
    ["ArrowRight", "B"],
    ["ArrowLeft", "C"],
    ["End", "C"],
    ["Home", "A"],
  ])("moves and selects with %s, wrapping around", (key, name) => {
    render(<Demo />);
    tab("A").focus();
    fireEvent.keyDown(tab("A"), { key });
    expect(tab(name)).toHaveFocus();
    expect(tab(name)).toHaveAttribute("aria-selected", "true");
  });
});
