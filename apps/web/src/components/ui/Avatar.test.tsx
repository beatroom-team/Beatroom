import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar, initials } from "./Avatar";
import { generatedCells } from "./avatarArt";

describe("initials", () => {
  it("takes the first letter of the first two words", () => {
    expect(initials("dj kat")).toBe("DK");
    expect(initials("  big   beat  boss ")).toBe("BB");
  });

  it("takes two letters of a single word", () => {
    expect(initials("arda")).toBe("AR");
    expect(initials("x")).toBe("X");
  });

  it("falls back to ? for empty names", () => {
    expect(initials("   ")).toBe("?");
  });
});

describe("Avatar", () => {
  it("is named by nickname and status", () => {
    render(<Avatar nickname="Arda" color="#ff5d73" status="offline" />);
    expect(screen.getByRole("img", { name: "Arda (offline)" })).toBeInTheDocument();
  });

  it("accepts a custom accessible name", () => {
    render(<Avatar nickname="Arda" color="#ff5d73" label="Arda (you)" />);
    expect(screen.getByRole("img", { name: "Arda (you)" })).toBeInTheDocument();
  });
});

describe("Avatar profile pictures (#176)", () => {
  it("draws a preset glyph instead of initials", () => {
    const { container } = render(
      <Avatar nickname="Arda" color="#7fb7a4" avatar={{ kind: "preset", id: "vinyl" }} />,
    );
    expect(screen.getByRole("img", { name: "Arda" })).toBeInTheDocument();
    expect(container.querySelector("svg")).not.toBeNull();
    expect(screen.queryByText("AR")).not.toBeInTheDocument();
  });

  it("draws one square per lit cell of a generated picture", () => {
    const { container } = render(
      <Avatar nickname="Arda" color="#7fb7a4" avatar={{ kind: "generated", seed: 42 }} />,
    );
    const lit = generatedCells(42).flat().filter(Boolean).length;
    // One background rect plus the lit cells.
    expect(container.querySelectorAll("svg rect")).toHaveLength(lit + 1);
  });

  it("keeps initials for the initials choice and for guests", () => {
    render(<Avatar nickname="Arda" color="#7fb7a4" avatar={{ kind: "initials" }} />);
    render(<Avatar nickname="Dj Kat" color="#7fb7a4" />);
    expect(screen.getByText("AR")).toBeInTheDocument();
    expect(screen.getByText("DK")).toBeInTheDocument();
  });
});
