import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sleeve } from "./Sleeve";
import { designSleeve } from "./sleeveDesign";

const kick = Array<string | null>(16).fill(null);
kick[0] = "ana";
kick[4] = "ana";
const design = designSleeve({
  name: "Night Drive",
  tracks: [{ id: "kick", pattern: kick }],
  notes: [{ step: 2, pitch: 60, by: "ana" }],
  players: [{ id: "ana", nickname: "Ana", color: "#e0805f" }],
});

describe("Sleeve", () => {
  it("is one labelled image with the name, catalog and caption printed on it", () => {
    render(<Sleeve design={design} name="Night Drive" caption="Open Floor · 120 BPM" spinning />);
    const sleeve = screen.getByRole("img", {
      name: `Record sleeve for Night Drive, catalog ${design.catalog}`,
    });
    expect(sleeve).toHaveTextContent("Night Drive");
    expect(sleeve).toHaveTextContent(design.catalog);
    expect(sleeve).toHaveTextContent("OPEN FLOOR · 120 BPM");
  });

  it("prints every step and note of the beat in its author's color", () => {
    const { container } = render(
      <Sleeve design={design} name="Night Drive" caption="" spinning={false} />,
    );
    const marks = container.querySelectorAll('g[aria-hidden="true"] rect[fill="#e0805f"]');
    expect(marks).toHaveLength(3);
  });

  it("squeezes a long name onto one line", () => {
    const long = "A".repeat(60);
    render(<Sleeve design={design} name={long} caption="" spinning={false} />);
    const text = screen.getByText(long);
    expect(text).toHaveAttribute("textLength", "172");
  });
});
